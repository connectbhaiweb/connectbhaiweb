import { leadTextWhere } from '../common/utils/fulltext';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/decorators';
import { pageArgs, paged } from '../common/pagination';
import { JobsService } from '../common/jobs/jobs.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { leadScope } from '../common/utils/scope';
import { LeadsService } from '../leads/leads.service';
import { NotificationsService } from '../notifications/notifications.service';
import { dateIST, productName } from '../notifications/whatsapp-campaigns';
import { ChargesService } from '../payments/charges.service';
import { SettingsService } from '../settings/settings.service';
import { BookingQuery, CompleteBookingDto, CreateBookingDto, UpdateBookingDto } from './bookings.dto';

/** What the background job needs after an installation is marked complete (ids and numbers only: it is stored in the job table). */
interface InstallationDone { lead_id: number; tip_user_id: number; connection_id?: string | null; commission: { dsa_user_id: number; amount: number } | null; charge: { total_amount: number } | null }

const BOOKING_VIEW = { lead: { select: { id: true, ref_code: true, customer_name: true, customer_phone: true, customer_user_id: true, brought_by_user_id: true, telephone_no: true, order_no: true, address: true, pincode: true, status: true, care_plan: true, plan: { select: { id: true, plan_code: true, name: true, price: true, speed_mbps: true, install_charge: true, category: { select: { id: true, name: true, type: true, logo_url: true } } } } } }, tip: { select: { id: true, name: true, partner_code: true, phone: true } } } satisfies Prisma.BookingInclude;

@Injectable()
export class BookingsService {
  constructor(
    private prisma: PrismaService, private leads: LeadsService, private charges: ChargesService,
    private settings: SettingsService, private notify: NotificationsService, private jobs: JobsService,
  ) {
    this.jobs.register('booking_created', (p: { lead_id: number; actor: number; when: string }) => this.afterBookingCreated(p));
    this.jobs.register('installation_completed', (p: InstallationDone) => this.afterInstallationCompleted(p));
  }

  private async getForUser(id: number, u: AuthUser) {
    const b = await this.prisma.booking.findFirst({ where: { id, lead: leadScope(u) }, include: { lead: true } });
    if (!b) throw new NotFoundException('Booking not found');
    return b;
  }
  /**
   * Admin always; the assigned TIP; and, for the booking itself (reschedule / cancel), the lead's DSA.
   * Installing (start / complete) is the assigned TIP's job, or admin's.
   */
  private assertCanManage(b: { tip_user_id: bigint | null; lead: { brought_by_user_id: bigint | null } }, u: AuthUser, as: 'install' | 'booking' = 'install') {
    if (u.role === 'admin') return;
    if (u.role === 'tip' && b.tip_user_id != null && Number(b.tip_user_id) === u.id) return;
    if (as === 'booking' && u.role === 'dsa' && b.lead.brought_by_user_id != null && Number(b.lead.brought_by_user_id) === u.id) return;
    throw new ForbiddenException(as === 'install' ? 'Only the assigned TIP or admin can do the installation' : "Only the lead's DSA, the assigned TIP or admin can manage this booking");
  }

  async create(d: CreateBookingDto, u: AuthUser) {
    const when = new Date(d.scheduled_at);
    if (when.getTime() < Date.now() - 60_000) throw new BadRequestException('scheduled_at must be in the future');
    const lead = await this.leads.getScoped(d.lead_id, u);
    if (!lead.brought_by_user_id && !lead.tip_user_id) throw new BadRequestException('Assign a DSA to this lead first');
    if (u.role === 'tip' && Number(lead.tip_user_id) !== u.id) throw new ForbiddenException('This lead is not assigned to you');
    if (!['new', 'contacted', 'followup'].includes(lead.status)) throw new BadRequestException(`A ${lead.status} lead cannot be booked`);
    return this.prisma.$transaction(async (tx) => {
      // the DSA books first: the TIP is assigned to the booked lead afterwards (a lead that already has a TIP keeps it)
      const b = await tx.booking.create({ data: { lead_id: lead.id, tip_user_id: lead.tip_user_id ?? null, scheduled_at: when, notes: d.notes } });
      await tx.lead.update({ where: { id: lead.id }, data: { status: 'scheduled', followup_at: null } });
      await this.leads.log(tx, lead.id, u.id, 'status_changed', { from: lead.status, to: 'scheduled', note: `installation on ${when.toISOString()}` });
      return b;
    }).then(async (b) => {
      await this.jobs.enqueue('booking_created', { lead_id: Number(lead.id), actor: u.id, when: when.toISOString() });
      return b;
    });
  }

  /** Background job after a booking is created: the customer's "installation in progress" message and the TIP's "new job" message. */
  private async afterBookingCreated(p: { lead_id: number; actor: number; when: string }) {
    const lead = await this.prisma.lead.findUnique({ where: { id: p.lead_id } });
    if (!lead?.tip_user_id) return;
    await this.tellInstallationStarted({ id: lead.id, plan_id: lead.plan_id, customer_user_id: lead.customer_user_id, customer_phone: lead.customer_phone, customer_name: lead.customer_name, ref_code: lead.ref_code }, lead.tip_user_id, p.actor);
    const [tip, plan] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: lead.tip_user_id } }),
      lead.plan_id ? this.prisma.plan.findUnique({ where: { id: lead.plan_id }, include: { category: { select: { name: true } } } }) : null,
    ]);
    await this.notify.send({ user_id: tip?.id, phone: tip?.phone, template: 'tip_job_assigned', payload: { name: tip?.name, ref_code: lead.ref_code, customer: lead.customer_name, customer_phone: lead.customer_phone, product: productName(plan), address: lead.address, when: dateIST(new Date(p.when)) } });
  }

  /** Background job after an installation is marked complete: customer, DSA and TIP messages. */
  private async afterInstallationCompleted(p: InstallationDone) {
    const [lead, tip] = await Promise.all([
      this.prisma.lead.findUnique({ where: { id: p.lead_id } }),
      this.prisma.user.findUnique({ where: { id: p.tip_user_id } }),
    ]);
    if (!lead || !tip) return;
    const plan = lead.plan_id ? await this.prisma.plan.findUnique({ where: { id: lead.plan_id }, include: { category: { select: { name: true } } } }) : null;
    const product = productName(plan);
    const cycle = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date());
    await this.notify.send({ user_id: lead.customer_user_id, phone: lead.customer_phone, template: 'installed', payload: { ref_code: lead.ref_code, name: lead.customer_name, product, plan: plan?.name ?? product, connection_id: p.connection_id || lead.ref_code, date: dateIST() } });
    if (p.commission) {
      const dsa = await this.prisma.user.findUnique({ where: { id: p.commission.dsa_user_id } });
      await this.notify.send({ user_id: dsa?.id, phone: dsa?.phone, template: 'dsa_payout_eligible', payload: { name: dsa?.name, customer: lead.customer_name, ref_code: lead.ref_code, amount: p.commission.amount, cycle } });
    }
    await this.notify.send({ user_id: tip.id, phone: tip.phone, template: 'tip_job_completed', payload: { name: tip.name, ref_code: lead.ref_code, amount: await this.settings.getNumber('tip_job_earning'), cycle } });
    if (p.charge) await this.notify.send({ user_id: tip.id, phone: tip.phone, template: 'install_fee_due', payload: { ref_code: lead.ref_code, name: tip.name, what: `install fee for ${lead.ref_code}`, amount: p.charge.total_amount, due: dateIST(new Date(Date.now() + 7 * 86_400_000)) } });
  }

  /** WhatsApp "installation in progress" to the customer, once per lead: when the lead is approved and booked (or, if that was missed, when the TIP starts). */
  private async tellInstallationStarted(lead: { id: bigint | number; plan_id: bigint | number | null; customer_user_id: bigint | number | null; customer_phone: string; customer_name: string; ref_code: string }, tipId: bigint | number, actor: number) {
    const already = await this.prisma.leadEvent.findFirst({ where: { lead_id: lead.id, event_type: 'install_started' } });
    if (already) return false;
    const [tip, plan] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: tipId } }),
      lead.plan_id ? this.prisma.plan.findUnique({ where: { id: lead.plan_id }, include: { category: { select: { name: true } } } }) : null,
    ]);
    await this.leads.log(this.prisma, lead.id, actor, 'install_started');
    await this.notify.send({ user_id: lead.customer_user_id, phone: lead.customer_phone, template: 'installation_in_progress', payload: { name: lead.customer_name, technician: tip.name, product: productName(plan), ref_code: lead.ref_code } });
    return true;
  }

  /** One booking, in the same shape as a list row (what the Install dialog needs). */
  async one(id: number, u: AuthUser) {
    const b = await this.prisma.booking.findFirst({ where: { id, lead: leadScope(u) }, include: BOOKING_VIEW });
    if (!b) throw new NotFoundException('Booking not found');
    return b;
  }

  async list(q: BookingQuery, u: AuthUser) {
    const where: Prisma.BookingWhereInput = { status: q.status as any, lead_id: q.lead_id, lead: q.q?.trim() ? { AND: [leadScope(u), await leadTextWhere(this.prisma, q.q)] } : leadScope(u) };
    if (q.device) {
      const dev = q.device === 'offline' ? { care_device: { is: { online: false } } } : q.device === 'weak' ? { care_device: { is: { rx_power_dbm: { lt: -25 } } } } : { OR: [{ care_device: { is: null } }] };
      where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), q.device === 'unlinked' ? { OR: [{ router_serial: null }, { lead: { care_device: { is: null } } }] } : { lead: dev }];
    }
    if (q.scheduled_from || q.scheduled_to) where.scheduled_at = { ...(q.scheduled_from ? { gte: new Date(q.scheduled_from) } : {}), ...(q.scheduled_to ? { lt: new Date(q.scheduled_to) } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({ where, orderBy: q.scheduled_from || q.scheduled_to ? [{ scheduled_at: 'asc' }, { id: 'desc' }] : { id: 'desc' }, include: BOOKING_VIEW, ...pageArgs(q) }),
      this.prisma.booking.count({ where }),
    ]);
    return paged(items, total, q);
  }

  async update(id: number, d: UpdateBookingDto, u: AuthUser) {
    const b = await this.getForUser(id, u);
    this.assertCanManage(b, u, 'booking');
    if (b.status !== 'scheduled') throw new BadRequestException(`Booking is ${b.status}`);
    if (d.status === 'cancelled') {
      return this.prisma.$transaction(async (tx) => {
        const x = await tx.booking.update({ where: { id }, data: { status: 'cancelled', notes: d.notes ?? b.notes } });
        await tx.lead.update({ where: { id: b.lead_id }, data: { status: 'followup', followup_at: new Date(Date.now() + 86_400_000) } });
        await this.leads.log(tx, b.lead_id, u.id, 'status_changed', { from: 'scheduled', to: 'followup', note: 'booking cancelled' });
        return x;
      }).then(async (x) => {
        const plan = b.lead.plan_id ? await this.prisma.plan.findUnique({ where: { id: b.lead.plan_id }, include: { category: { select: { name: true } } } }) : null;
        await this.notify.send({ user_id: b.lead.customer_user_id, phone: b.lead.customer_phone, template: 'lead_followup', payload: { name: b.lead.customer_name, product: productName(plan), ref_code: b.lead.ref_code } });   // the lead is back in follow-up
        return x;
      });
    }
    if (!d.scheduled_at) throw new BadRequestException('Provide scheduled_at or status=cancelled');
    const when = new Date(d.scheduled_at);
    if (when.getTime() < Date.now() - 60_000) throw new BadRequestException('scheduled_at must be in the future');
    const x = await this.prisma.booking.update({ where: { id }, data: { scheduled_at: when, notes: d.notes ?? b.notes } });
    await this.leads.log(this.prisma, b.lead_id, u.id, 'rescheduled', { note: when.toISOString() });
    return x;
  }

  /**
   * Installation done. ONE transaction: booking completed, lead installed, DSA payout created (if a DSA brought it),
   * TIP install fee (+GST) charged (internal TIP is exempt), Care Plan device created if already bought.
   */
  async complete(id: number, d: CompleteBookingDto, u: AuthUser) {
    const b = await this.getForUser(id, u);
    this.assertCanManage(b, u);
    if (b.status !== 'scheduled') throw new ConflictException(`Booking is already ${b.status}`);
    if (!b.tip_user_id) throw new BadRequestException('Assign a TIP to this booked lead before the installation');
    const lead = b.lead;
    const payout = await this.settings.getNumber('dsa_payout_per_lead');
    const installFee = await this.settings.getNumber('tip_install_fee');
    const tip = await this.prisma.user.findUniqueOrThrow({ where: { id: b.tip_user_id } });

    const out = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const flipped = await tx.booking.updateMany({ where: { id, status: 'scheduled' }, data: { status: 'completed', completed_at: now, connection_id: d.connection_id.trim(), router_serial: d.router_serial?.trim().toUpperCase() || undefined, router_mac: d.router_mac, notes: d.notes ?? b.notes } });
      if (flipped.count === 0) throw new ConflictException('Booking is already completed or cancelled');
      const booking = await tx.booking.findUniqueOrThrow({ where: { id } });
      await tx.lead.update({ where: { id: lead.id }, data: { status: 'installed', installed_at: now, followup_at: null } });
      await this.leads.log(tx, lead.id, u.id, 'installed', { from: 'scheduled', to: 'installed' });

      let commission = null;
      if (lead.brought_by_user_id && payout > 0) {
        commission = await tx.commission.create({ data: { dsa_user_id: lead.brought_by_user_id, lead_id: lead.id, booking_id: id, amount: payout } });
      }
      let charge = null;
      if (!tip.is_internal && installFee > 0) {
        charge = await this.charges.create(tx, { kind: 'tip_install_fee', payer: tip, base: installFee, lead_id: lead.id, description: `Install fee for ${lead.ref_code}` });
      }
      if (lead.care_plan) {
        await tx.carePlanDevice.upsert({
          where: { lead_id: lead.id }, update: { is_active: true },
          create: { lead_id: lead.id, tip_user_id: tip.id, serial_number: d.router_serial || null, mac_address: d.router_mac },
        });
      }
      return { booking, commission, charge };
    });

    await this.jobs.enqueue('installation_completed', {
      lead_id: Number(lead.id), tip_user_id: Number(tip.id), connection_id: d.connection_id ?? null,
      commission: out.commission ? { dsa_user_id: Number(out.commission.dsa_user_id), amount: Number(out.commission.amount) } : null,
      charge: out.charge ? { total_amount: Number(out.charge.total_amount) } : null,
    });
    return out;
  }

  /** TIP taps "start" on site. Sends the message only if it was not already sent when the booking was approved. */
  async start(id: number, u: AuthUser) {
    const b = await this.getForUser(id, u);
    this.assertCanManage(b, u);
    if (b.status !== 'scheduled') throw new BadRequestException(`Booking is ${b.status}`);
    if (!b.tip_user_id) throw new BadRequestException('Assign a TIP to this booked lead before the installation');
    const notified = await this.tellInstallationStarted(b.lead, b.tip_user_id, u.id);
    return { started: true, notified };
  }
}
