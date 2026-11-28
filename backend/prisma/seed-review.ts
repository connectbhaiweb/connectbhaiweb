/**
 * Four accounts with fake test data for the Google Play reviewer (customer, DSA, TIP, admin).
 *
 * NEVER run this on the live database: an admin login shows every customer, partner and payment of the system, and these
 * accounts have a shared password. Run it on a STAGING database that holds only fake data:
 *
 *   REVIEW_SEED_CONFIRM=staging REVIEW_PASSWORD='<14+ characters>' npm run db:seed:review
 *
 * It refuses APP_ENV=production, needs the confirmation word and a long password, and can be run again (nothing is duplicated).
 * Mobile numbers 9000000101 to 9000000104 are fake. Every account signs in with the mobile number and REVIEW_PASSWORD
 * (password login), because a reviewer cannot receive a WhatsApp code. The password is never printed or stored in a file.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const PIN = '452010';

async function main() {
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
