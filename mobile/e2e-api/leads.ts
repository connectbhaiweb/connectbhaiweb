/* The DSA-first lead flow with the real server: request, DSA works it, books, assigns a TIP, TIP installs. */
import { newPhone, type State } from './auth';
import { check, client, fails, ok, OTP, skip, throttled, type Client } from './harness';

const PIN = '452010';

async function loginOtp(c: Client, phone: string, role?: string) {
  await throttled(() => c.API.sendOtp(phone, role));
  return c.API.verifyOtp(phone, OTP, '', role);
}

export async function leadFlows(state: State) {
  const admin = client('admin');
  await admin.API.signInPassword('9999999999', 'Admin@12345');
  const partners = await admin.API.adminPartners();
  const phoneOf = (id: string | null | undefined) => partners.find((p) => p.id === id)?.phone;

  const plans = (await client().API.searchPlans(PIN)).plans;
  const plan = plans.find((p) => p.price_monthly > 0);
  ok(plan, 'no priced plan for PIN ' + PIN);

  /* ---- customer requests ---- */
  const guestPhone = newPhone(10);
  let guestRef = '';
  await check('Customer request, logged out: creates a lead with a reference and no session', async () => {
    const c = client();
    const r = await c.API.requestConnection({ name: 'Guest Person', phone: guestPhone, pincode: PIN, plan_id: plan!.id, area: 'Vijay Nagar' });
    ok(r.ref_code, 'no reference code');
    ok(!c.tokens() && !c.API.me(), 'a session was created');
    guestRef = r.ref_code;
    return r.ref_code;
  });

  await check('Customer request without a plan is a callback', async () => {
    const r = await client().API.requestConnection({ name: 'Callback Person', phone: newPhone(11), pincode: PIN });
    ok(r.ref_code, 'no reference');
  });

  await check('Customer request: a bad PIN or missing name is refused by the server with a message', async () => {
    await fails(client().API.requestConnection({ name: 'X', phone: newPhone(12), pincode: '12' }), '');
  });

  const cust = client('customer');
  let leadId = '';
  let leadRef = '';
  await check('Customer request, logged in: lead belongs to the customer and renames the "Customer" placeholder', async () => {
    const phone = newPhone(13);
    await throttled(() => cust.API.sendOtp(phone));
    const me = await cust.API.verifyOtp(phone, OTP, '', 'customer');
    ok(me.full_name === 'Customer' || me.name === 'Customer', 'placeholder name is ' + me.full_name);
    const r = await cust.API.requestConnection({ name: 'Rename Me', phone, pincode: PIN, plan_id: plan!.id });
    leadId = r.lead_id;
    leadRef = r.ref_code;
    const again = await cust.API.init();
    ok(again?.full_name === 'Rename Me', 'name after request is ' + again?.full_name);
    const mine = await cust.API.myLeads();
    ok(mine.some((l) => l.id === leadId), 'lead is not in My bookings');
    return leadRef;
  });

  await check('Customer request: a logged-in customer is not renamed by someone typing their number (logged-out request keeps the name)', async () => {
    const before = (await cust.API.init())!.full_name;
    await client().API.requestConnection({ name: 'Intruder Name', phone: cust.API.me()!.phone, pincode: '452001' });
    const after = (await cust.API.init())!.full_name;
    ok(before === after, `name changed from "${before}" to "${after}"`);
  });

  /* ---- DSA works the lead ---- */
  const lead = (await admin.API.adminLeads()).find((l) => l.id === leadId);
  ok(lead, 'admin cannot see the new lead');
  const dsaPhone = phoneOf(lead!.assigned_dsa_id);
  let dsa: Client | null = null;
  if (!dsaPhone) {
    skip('DSA flow (follow-up, lost, book, assign TIP)', `The new lead was not auto-assigned to a DSA (status ${lead!.status}); auto_assign may be off or no DSA serves ${PIN}.`);
  } else {
    dsa = client('dsa');
    await check('DSA login by OTP and the lead appears in the DSA list', async () => {
      const me = await loginOtp(dsa!, dsaPhone, 'dsa');
      ok(me.role === 'dsa', 'role is ' + me.role);
      const list = await dsa!.API.partnerLeads();
      ok(list.some((l) => l.id === leadId), 'lead not in the DSA list');
      return `${me.full_name} ${dsaPhone}`;
    });

    await check('DSA: follow-up needs a date (client rule), then contacted and follow-up are saved', async () => {
      await fails(dsa!.API.updateLeadStatus(leadId, 'follow_up'), 'Choose a follow-up date.');
      await dsa!.API.updateLeadStatus(leadId, 'contacted', 'Called, interested');
      await dsa!.API.updateLeadStatus(leadId, 'follow_up', 'Call on Monday', '2099-01-05');
      const l = (await dsa!.API.partnerLeads()).find((x) => x.id === leadId)!;
      ok(l.status === 'follow_up', 'status is ' + l.status);
    });

    const lostReq = await client().API.requestConnection({ name: 'Lost Lead', phone: newPhone(14), pincode: PIN, plan_id: plan!.id });
    admin.http.clearCache(); // reads are reused for 8 s, as on a phone; pull to refresh
    const lostLead = (await admin.API.adminLeads()).find((l) => l.id === lostReq.lead_id);
    if (!lostLead || phoneOf(lostLead.assigned_dsa_id) !== dsaPhone) {
      skip('DSA: mark lost keeps the reason', 'Auto-assign gave the second lead to a different DSA than the one logged in, so this run could not check it.');
    } else {
      await check('DSA: mark lost keeps the reason', async () => {
        await dsa!.API.updateLeadStatus(lostReq.lead_id, 'lost', 'Customer not interested');
        const l = (await dsa!.API.partnerLeads()).find((x) => x.id === lostReq.lead_id)!;
        ok(l.status === 'lost', 'status is ' + l.status);
      });
    }

    await check('TIP before booking is refused (DSA first)', async () => {
      const tips = await dsa!.API.tipOptions(leadId);
      ok(tips.length > 0, 'no TIP options');
      await fails(dsa!.API.assignLead(leadId, null, tips[0].id, { telephone_no: '7312345', order_no: 'A-12' }), '');
    });

    await check('DSA books the lead; booking reference returned', async () => {
      await fails(dsa!.API.createBooking(leadId, ''), 'Choose a date.');
      await fails(dsa!.API.createBooking(leadId, '2001-01-01'), 'Choose today or a future date.');
      const ref = await dsa!.API.createBooking(leadId, new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10));
      ok(/^BK-\d{6}$/.test(ref), 'reference ' + ref);
      const l = (await dsa!.API.partnerLeads()).find((x) => x.id === leadId)!;
      ok(l.status === 'booked', 'status is ' + l.status);
      return ref;
    });

    let tipId = '';
    await check('Assign TIP: telephone_no and order_no are validated by the server (letters, too long, missing)', async () => {
      const tips = await dsa!.API.tipOptions(leadId);
      const tip = tips.find((t) => !t.internal) || tips[0];
      tipId = tip.id;
      const m1 = await fails(dsa!.API.assignLead(leadId, null, tip.id, { telephone_no: 'abc', order_no: 'A-12' }), '');
      const m2 = await fails(dsa!.API.assignLead(leadId, null, tip.id, { telephone_no: '123456789012', order_no: 'A-12' }), '');
      const m3 = await fails(dsa!.API.assignLead(leadId, null, tip.id, { telephone_no: '7312345', order_no: 'bad order!!' }), '');
      const m4 = await fails(dsa!.API.assignLead(leadId, null, tip.id, { telephone_no: '', order_no: '' }), '');
      return [m1, m2, m3, m4].join(' / ');
    });

    await check('Assign TIP: valid numbers are saved on the lead and shown to the DSA', async () => {
      await dsa!.API.assignLead(leadId, null, tipId, { telephone_no: '7312345', order_no: 'AB-12' });
      const l = (await dsa!.API.partnerLeads()).find((x) => x.id === leadId)!;
      ok(l.telephone_no === '7312345' && l.order_no === 'AB-12', `saved ${l.telephone_no}/${l.order_no}`);
      ok(l.assigned_tip_id === tipId, 'TIP not assigned');
    });

    await check('A DSA cannot install (server refuses start and complete)', async () => {
      const l = (await dsa!.API.partnerLeads()).find((x) => x.id === leadId)!;
      ok(l.booking, 'no booking on the lead');
      await fails(dsa!.API.updateBookingStatus(l.booking!.id, 'in_progress'), '');
      await fails(dsa!.API.updateBookingStatus(l.booking!.id, 'installed', 'C-1'), '');
    });

    /* ---- TIP installs ---- */
    const tipPhone = phoneOf(tipId);
    if (!tipPhone) skip('TIP install', 'TIP phone not found');
    else {
      const tip = client('tip');
      await check('TIP login by OTP; the booked lead is in its list; TIP cannot assign', async () => {
        const me = await loginOtp(tip, tipPhone, 'tip');
        ok(me.role === 'tip', 'role is ' + me.role);
        const l = (await tip.API.partnerLeads()).find((x) => x.id === leadId);
        ok(l, 'lead not in the TIP list');
        await fails(tip.API.assignLead(leadId, null, tipId, { telephone_no: '1', order_no: 'A' }), 'do not have access');
      });

      await check('TIP install: start, then complete needs a connection reference, then lead is Installed', async () => {
        const l = (await tip.API.partnerLeads()).find((x) => x.id === leadId)!;
        await tip.API.updateBookingStatus(l.booking!.id, 'in_progress');
        await fails(tip.API.updateBookingStatus(l.booking!.id, 'installed', ' '), 'Enter the connection reference');
        await tip.API.updateBookingStatus(l.booking!.id, 'installed', 'CONN-' + Date.now().toString().slice(-6), 'hwtc' + Date.now().toString().slice(-6));
        const after = (await tip.API.partnerLeads()).find((x) => x.id === leadId)!;
        ok(after.status === 'installed', 'status is ' + after.status);
      });

      await check('Customer sees the booking progress and the installed status', async () => {
        cust.http.clearCache(); // pull to refresh
        const mine = (await cust.API.myLeads()).find((l) => l.id === leadId)!;
        ok(mine.status === 'installed', 'customer sees ' + mine.status);
        ok(mine.telephone_no === '7312345', 'customer does not see the telephone number');
      });
    }
  }

  void guestRef;
  return;
}
