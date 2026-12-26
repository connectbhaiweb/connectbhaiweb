/**
 * Four accounts with fake test data for the Google Play reviewer (customer, DSA, TIP, admin).
 *
 * Live server: see "Live mode" at the end of this comment. It is separate and never creates an admin.
 *
 * NEVER run the staging mode below on the live database: an admin login shows every customer, partner and payment of the system, and these
 * accounts have a shared password. Run it on a STAGING database that holds only fake data:
 *
 *   REVIEW_SEED_CONFIRM=staging REVIEW_PASSWORD='<14+ characters>' npm run db:seed:review
 *
 * It refuses APP_ENV=production, needs the confirmation word and a long password, and can be run again (nothing is duplicated).
 * Mobile numbers 9000000101 to 9000000104 are fake. Every account signs in with the mobile number and REVIEW_PASSWORD
 * (password login), because a reviewer cannot receive a WhatsApp code. The password is never printed or stored in a file.
 *
 * Live mode (REVIEW_SEED_CONFIRM=live): customer, DSA and TIP only, all named "Play Review ...". No admin, no PIN codes (so no
 * real lead is ever auto-assigned to them), and no WhatsApp: the reminders the jobs would send are recorded as already handled.
 * Needs REVIEW_PHONE_CUSTOMER, REVIEW_PHONE_DSA, REVIEW_PHONE_TIP (numbers Connect Bhai controls, not used by any account) and
 * REVIEW_PASSWORD_CUSTOMER, REVIEW_PASSWORD_DSA, REVIEW_PASSWORD_TIP (14+ characters, all different). Running it again only sets
 * the passwords and adds what is missing. After the review, REVIEW_SEED_CONFIRM=live-cleanup removes the accounts and their data.
 */
import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const PIN = '452010';

/* ---- Live mode ---- */
const NAME = 'Play Review';
const MARK = 'Play Review test data';
const DSA_CODE = 'PLAYREVIEW-DSA';
const TIP_CODE = 'PLAYREVIEW-TIP';
const REFS = { booked: 'CB-PLAYREV001', done: 'CB-PLAYREV002', fresh: 'CB-PLAYREV003', contacted: 'CB-PLAYREV004' };
const SERIAL = 'PLAYREVIEWONT001';
type Tx = Prisma.TransactionClient;
const TX = { timeout: 60_000, maxWait: 10_000 };

/** The review accounts already in the database. Partners are known by their code, the customer by the first review request (a customer can rename themself). */
async function findReview(tx: Tx) {
  const dsa = await tx.user.findUnique({ where: { partner_code: DSA_CODE } });
  const tip = await tx.user.findUnique({ where: { partner_code: TIP_CODE } });
  for (const u of [dsa, tip]) if (u && !u.name.startsWith(NAME)) throw new Error(`Partner code ${u.partner_code} belongs to an account that is not a ${NAME} one. Nothing was changed.`);
  const first = await tx.lead.findUnique({ where: { ref_code: REFS.booked }, include: { customer: true } });
  if (first && first.notes !== MARK) throw new Error(`${REFS.booked} is not a ${NAME} request. Nothing was changed.`);
  return { customer: first?.customer ?? null, dsa, tip };
}

async function seedLive() {
  const roles = ['customer', 'dsa', 'tip'] as const;
  const phone = {} as Record<(typeof roles)[number], string>;
  const hash = {} as Record<(typeof roles)[number], string>;
  const passwords: string[] = [];
  for (const r of roles) {
    phone[r] = (process.env[`REVIEW_PHONE_${r.toUpperCase()}`] || '').trim();
    if (!/^[6-9]\d{9}$/.test(phone[r])) throw new Error(`Set REVIEW_PHONE_${r.toUpperCase()} to a 10-digit mobile number you control.`);
    const password = process.env[`REVIEW_PASSWORD_${r.toUpperCase()}`] || '';
    if (password.length < 14 || Buffer.byteLength(password) > 72) throw new Error(`Set REVIEW_PASSWORD_${r.toUpperCase()} to 14 to 72 characters.`);
    passwords.push(password);
  }
  if (new Set(Object.values(phone)).size !== 3) throw new Error('The three REVIEW_PHONE numbers must be different.');
  if (new Set(passwords).size !== 3) throw new Error('The three passwords must be different.');
  for (const [i, r] of roles.entries()) hash[r] = await bcrypt.hash(passwords[i], 10);

  await prisma.$transaction(async (tx) => {
    // every check comes before the first change
    const old = await findReview(tx);
    for (const r of roles) if (old[r] && old[r]!.phone !== phone[r]) throw new Error(`The ${NAME} ${r} account already exists with another number. Use that number, or run the cleanup first. Nothing was changed.`);
    const ours = roles.flatMap((r) => (old[r] ? [old[r]!.id] : []));
    const numbers = Object.values(phone);
    const taken = await tx.user.findFirst({ where: { phone: { in: numbers }, id: { notIn: ours } }, select: { role: true, phone: true } });
    if (taken) throw new Error(`${taken.phone} already belongs to a ${taken.role} account that is not a ${NAME} one. Nothing was changed.`);
    const used = await tx.lead.findFirst({ where: { customer_phone: { in: numbers }, NOT: { OR: [{ ref_code: { in: Object.values(REFS) } }, { customer_user_id: { in: ours } }] } }, select: { ref_code: true } });
    if (used) throw new Error(`One of the numbers is on a real request (${used.ref_code}). Nothing was changed.`);
    const plan = (await tx.plan.findFirst({ where: { plan_code: 'BSNL-01', is_active: true } })) || (await tx.plan.findFirst({ where: { is_active: true }, orderBy: { id: 'asc' } }));
    if (!plan) throw new Error('No active plan found.');
    const area = await tx.area.findFirst({ where: { pincode: PIN } });

    const user = (role: (typeof roles)[number], name: string, extra: Record<string, unknown> = {}) =>
      tx.user.upsert({
        where: { role_phone: { role, phone: phone[role] } },
        update: { password_hash: hash[role], is_active: true, name, ...extra },
        create: { role, phone: phone[role], name, password_hash: hash[role], address: MARK, pincode: PIN, ...extra },
      });
    const approved = { partner_status: 'approved', approved_at: new Date() };
    const customer = await user('customer', `${NAME} Customer`);
    const dsa = await user('dsa', `${NAME} DSA`, { partner_code: DSA_CODE, ...approved });
    const tip = await user('tip', `${NAME} TIP`, { partner_code: TIP_CODE, business_name: `${NAME} TIP`, ...approved });

    const lead = (ref_code: string, status: 'new' | 'contacted' | 'scheduled' | 'installed', extra: Record<string, unknown> = {}) => {
      const people = { brought_by_user_id: dsa.id, customer_user_id: customer.id, ...('telephone_no' in extra ? { tip_user_id: tip.id } : {}) };
      return tx.lead.upsert({
        where: { ref_code },
        update: people,
        create: { ref_code, source: 'website', customer_name: `${NAME} Customer`, customer_phone: phone.customer, address: MARK, notes: MARK, pincode: PIN, area_id: area?.id, plan_id: plan.id, status, ...people, ...extra },
      });
    };
    const now = Date.now();
    const booked = await lead(REFS.booked, 'scheduled', { telephone_no: '07310000001', order_no: 'PLAYREV-001' });
    const done = await lead(REFS.done, 'installed', { telephone_no: '07310000002', order_no: 'PLAYREV-002', installed_at: new Date(), care_plan: true, care_plan_at: new Date() });
    const fresh = await lead(REFS.fresh, 'new');
    const contacted = await lead(REFS.contacted, 'contacted');

    if (booked.status === 'scheduled' && !(await tx.booking.findFirst({ where: { lead_id: booked.id } }))) await tx.booking.create({ data: { lead_id: booked.id, tip_user_id: tip.id, scheduled_at: new Date(now + 7 * 86_400_000), status: 'scheduled', notes: MARK } });
    const doneBooking = (await tx.booking.findFirst({ where: { lead_id: done.id } })) ||
      (await tx.booking.create({ data: { lead_id: done.id, tip_user_id: tip.id, scheduled_at: new Date(now - 86_400_000), status: 'completed', completed_at: new Date(), connection_id: 'PLAYREVIEW-001', router_serial: SERIAL, notes: MARK } }));
    await tx.commission.upsert({ where: { lead_id: done.id }, update: {}, create: { dsa_user_id: dsa.id, lead_id: done.id, booking_id: doneBooking.id, amount: 200, status: 'pending', notes: `${MARK}: do not pay` } });
    await tx.carePlanDevice.upsert({ where: { lead_id: done.id }, update: {}, create: { lead_id: done.id, tip_user_id: tip.id, serial_number: SERIAL } });
    const charge = (await tx.charge.findFirst({ where: { payer_user_id: customer.id, description: MARK } })) ||
      (await tx.charge.create({ data: { kind: 'customer_payment', payer_user_id: customer.id, lead_id: booked.id, description: MARK, base_amount: 8.48, gst_percent: 18, cgst_amount: 0.76, sgst_amount: 0.76, total_amount: 10, status: 'pending' } }));
    await tx.ticket.upsert({ where: { ticket_code: 'TKT-PLAYREV001' }, update: {}, create: { ticket_code: 'TKT-PLAYREV001', lead_id: booked.id, raised_by: customer.id, assigned_to: tip.id, category: 'other', subject: `${NAME} sample ticket`, description: MARK } });

    // The reminder jobs send a message once per record and look here first. These rows are only that log (messages go out from
    // background_jobs), marked failed because nothing was sent.
    if (!(await tx.leadEvent.findFirst({ where: { lead_id: done.id, event_type: 'feedback_requested' } }))) await tx.leadEvent.create({ data: { lead_id: done.id, event_type: 'feedback_requested', note: MARK } });
    const handled = async (user_id: bigint, template: string, key: string, value: string | number) => {
      if (await tx.notification.findFirst({ where: { user_id, template, payload: { path: `$.${key}`, equals: value } } })) return;
      await tx.notification.create({ data: { user_id, channel: 'in_app', template, payload: { [key]: value }, status: 'failed', error: `${MARK}: not sent` } });
    };
    await handled(customer.id, 'payment_due', 'charge_id', Number(charge.id));
    for (const l of [fresh, contacted]) await handled(dsa.id, 'dsa_lead_reminder', 'ref_code', l.ref_code);
    await handled(tip.id, 'tip_job_reminder', 'ref_code', booked.ref_code);
  }, TX);
  console.log(`${NAME} accounts ready: customer, DSA and TIP (password login). No admin was created and no PIN codes were given.`);
}

async function cleanLive() {
  const removed = await prisma.$transaction(async (tx) => {
    const { customer, dsa, tip } = await findReview(tx);
    const people = [customer, dsa, tip].filter((u) => u !== null);
    const ids = people.map((u) => u.id);
    const mine = customer ? [customer.id] : [];
    // review requests: the four above, any the review customer made, and any the review DSA added for nobody else's account
    const leads = (await tx.lead.findMany({
      where: { OR: [{ ref_code: { in: Object.values(REFS) } }, { customer_user_id: { in: mine } }, { brought_by_user_id: dsa?.id ?? 0, source: 'dsa', customer_user_id: null }] }, select: { id: true },
    })).map((l) => l.id);
    const real = await tx.lead.findMany({ where: { id: { notIn: leads }, OR: [{ brought_by_user_id: { in: ids } }, { tip_user_id: { in: ids } }, { bookings: { some: { tip_user_id: { in: ids } } } }] }, select: { ref_code: true } });
    if (real.length) throw new Error(`Real requests are assigned to a ${NAME} account: ${real.map((l) => l.ref_code).join(', ')}. Give them to another partner first. Nothing was changed.`);
    const paid = await tx.charge.count({ where: { status: { in: ['paid', 'refunded'] }, OR: [{ payer_user_id: { in: ids } }, { lead_id: { in: leads } }] } });
    if (paid) throw new Error(`${paid} payment(s) of the ${NAME} accounts are paid and may have invoices. Disable the accounts instead of deleting them, or settle those payments first. Nothing was changed.`);

    const tickets = (await tx.ticket.findMany({ where: { OR: [{ raised_by: { in: ids } }, { lead_id: { in: leads } }] }, select: { id: true } })).map((t) => t.id);
    const threads = [{ thread_type: 'ticket' as const, thread_id: { in: tickets } }, { thread_type: 'lead' as const, thread_id: { in: leads } }, { thread_type: 'support' as const, thread_id: { in: ids } }];
    await tx.chatMessage.deleteMany({ where: { OR: [...threads, { sender_user_id: { in: ids } }] } });
    await tx.chatRead.deleteMany({ where: { OR: [...threads, { user_id: { in: ids } }] } });
    await tx.ticket.deleteMany({ where: { id: { in: tickets } } });
    await tx.ticket.updateMany({ where: { assigned_to: { in: ids } }, data: { assigned_to: null } });
    await tx.chargeLead.deleteMany({ where: { lead_id: { in: leads } } });
    await tx.charge.deleteMany({ where: { OR: [{ payer_user_id: { in: ids } }, { lead_id: { in: leads } }] } });
    await tx.commission.deleteMany({ where: { OR: [{ lead_id: { in: leads } }, { dsa_user_id: { in: ids } }] } });   // before bookings: a payout points at its booking
    await tx.booking.deleteMany({ where: { lead_id: { in: leads } } });
    await tx.carePlanDevice.deleteMany({ where: { OR: [{ lead_id: { in: leads } }, { tip_user_id: { in: ids } }] } });
    await tx.deviceAction.deleteMany({ where: { requested_by: { in: ids } } });
    await tx.lead.deleteMany({ where: { id: { in: leads } } });
    await tx.leadEvent.updateMany({ where: { actor_user_id: { in: ids } }, data: { actor_user_id: null } });
    await tx.dsaPincodeMapping.deleteMany({ where: { dsa_user_id: { in: ids } } });
    await tx.tipPincodeMapping.deleteMany({ where: { tip_user_id: { in: ids } } });
    await tx.notification.deleteMany({ where: { user_id: { in: ids } } });
    await tx.otpCode.deleteMany({ where: { phone: { in: people.map((u) => u.phone) } } });
    await tx.user.deleteMany({ where: { id: { in: ids } } });
    return { accounts: ids.length, requests: leads.length };
  }, TX);
  console.log(`${NAME} data removed: ${removed.accounts} accounts, ${removed.requests} requests.`);
}

async function main() {
  if (process.env.REVIEW_SEED_CONFIRM === 'live') return seedLive();
  if (process.env.REVIEW_SEED_CONFIRM === 'live-cleanup') return cleanLive();
  if (process.env.APP_ENV === 'production') throw new Error('Refusing to run on APP_ENV=production. Use a staging database with fake data.');
  if (process.env.REVIEW_SEED_CONFIRM !== 'staging') throw new Error('Set REVIEW_SEED_CONFIRM=staging to confirm this is a staging database with fake data.');
  const password = process.env.REVIEW_PASSWORD || '';
  if (password.length < 14) throw new Error('Set REVIEW_PASSWORD to 14 or more characters.');
  const hash = await bcrypt.hash(password, 10);

  const plan = (await prisma.plan.findFirst({ where: { plan_code: 'BSNL-01', is_active: true } })) || (await prisma.plan.findFirst({ where: { is_active: true }, orderBy: { id: 'asc' } }));
  if (!plan) throw new Error('No plan found: run npm run db:seed first.');
  const area = await prisma.area.findFirst({ where: { pincode: PIN } });

  const user = (role: 'customer' | 'dsa' | 'tip' | 'admin', phone: string, name: string, extra: Record<string, unknown> = {}) =>
    prisma.user.upsert({
      where: { role_phone: { role, phone } },
      update: { password_hash: hash, is_active: true, ...extra },
      create: { role, phone, name, password_hash: hash, address: 'Review address, Indore', pincode: PIN, ...extra },
    });
  const customer = await user('customer', '9000000101', 'Review Customer');
  const dsa = await user('dsa', '9000000102', 'Review Agent', { partner_code: 'MP09DSAREV', partner_status: 'approved', approved_at: new Date() });
  const tip = await user('tip', '9000000103', 'Review Installer', { partner_code: 'MP09TIPREV', business_name: 'Review Installations', partner_status: 'approved', approved_at: new Date() });
  await user('admin', '9000000104', 'Review Admin');
  await prisma.dsaPincodeMapping.createMany({ data: [{ pincode: PIN, dsa_user_id: dsa.id }], skipDuplicates: true });
  await prisma.tipPincodeMapping.createMany({ data: [{ pincode: PIN, tip_user_id: tip.id }], skipDuplicates: true });

  const lead = (ref_code: string, name: string, phone: string, status: 'new' | 'contacted' | 'scheduled' | 'installed', extra: Record<string, unknown> = {}) =>
    prisma.lead.upsert({
      where: { ref_code },
      update: {},
      create: { ref_code, source: 'dsa', customer_name: name, customer_phone: phone, address: 'Review address, Indore', pincode: PIN, area_id: area?.id, plan_id: plan.id, brought_by_user_id: dsa.id, status, ...extra },
    });
  const booked = await lead('CB-REV001', 'Review Customer', customer.phone, 'scheduled', { customer_user_id: customer.id, tip_user_id: tip.id, telephone_no: '07312000001', order_no: 'ORD-REV-001', source: 'website' });
  const done = await lead('CB-REV002', 'Review Customer', customer.phone, 'installed', { customer_user_id: customer.id, tip_user_id: tip.id, telephone_no: '07312000002', order_no: 'ORD-REV-002', installed_at: new Date(), care_plan: true, care_plan_at: new Date(), source: 'website' });
  await lead('CB-REV003', 'Sample Prospect One', '9000000191', 'new');
  await lead('CB-REV004', 'Sample Prospect Two', '9000000192', 'contacted');

  if (!(await prisma.booking.findFirst({ where: { lead_id: booked.id } }))) await prisma.booking.create({ data: { lead_id: booked.id, tip_user_id: tip.id, scheduled_at: new Date(Date.now() + 86_400_000), status: 'scheduled' } });
  let doneBooking = await prisma.booking.findFirst({ where: { lead_id: done.id } });
  if (!doneBooking) doneBooking = await prisma.booking.create({ data: { lead_id: done.id, tip_user_id: tip.id, scheduled_at: new Date(Date.now() - 86_400_000), status: 'completed', completed_at: new Date(), connection_id: 'REVIEW-FTTH-001', router_serial: 'REVIEWONT001' } });
  await prisma.commission.upsert({ where: { lead_id: done.id }, update: {}, create: { dsa_user_id: dsa.id, lead_id: done.id, booking_id: doneBooking.id, amount: 200, status: 'pending' } });
  await prisma.carePlanDevice.upsert({ where: { lead_id: done.id }, update: {}, create: { lead_id: done.id, tip_user_id: tip.id, serial_number: 'REVIEWONT001' } });

  const desc = 'Review test payment';
  if (!(await prisma.charge.findFirst({ where: { payer_user_id: customer.id, description: desc } })))
    await prisma.charge.create({ data: { kind: 'customer_payment', payer_user_id: customer.id, lead_id: booked.id, description: desc, base_amount: 8.48, gst_percent: 18, cgst_amount: 0.76, sgst_amount: 0.76, total_amount: 10, status: 'pending' } });
  await prisma.ticket.upsert({ where: { ticket_code: 'TKT-REV001' }, update: {}, create: { ticket_code: 'TKT-REV001', lead_id: booked.id, raised_by: customer.id, assigned_to: tip.id, category: 'other', subject: 'Review sample ticket', description: 'A sample ticket for the store review.' } });

  console.log('review accounts ready: customer 9000000101, DSA 9000000102, TIP 9000000103, admin 9000000104 (password login with REVIEW_PASSWORD)');
}
main().catch((e) => { console.error(e.message || e); process.exit(1); }).finally(() => prisma.$disconnect());
