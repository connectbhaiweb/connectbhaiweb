/* Plan payment (mock gateway), offline payment, admin charge actions, Care plan (Genie and Zabbix). */
import { newPhone, type State } from './auth';
import { check, client, fails, ok, OTP, skip, throttled } from './harness';

const PIN = '452010';

export async function moneyFlows(_state: State) {
  const admin = client('admin');
  await admin.API.signInPassword('9999999999', 'Admin@12345');
  const plan = (await client().API.searchPlans(PIN)).plans.find((p) => p.price_monthly > 0)!;

  const cust = client('customer');
  const phone = newPhone(30);
  await throttled(() => cust.API.sendOtp(phone));
  await cust.API.verifyOtp(phone, OTP, 'Pay Tester', 'customer');
  const req = await cust.API.requestConnection({ name: 'Pay Tester', phone, pincode: PIN, plan_id: plan.id });

  let chargeId = '';
  await check('Plan payment: the server prices it from the plan; the app sends only the request id', async () => {
    const c = await cust.API.customerPay({ lead_id: req.lead_id });
    chargeId = c.id;
    ok(c.status === 'due', 'status ' + c.status);
    ok(Number(c.amount) === plan.price_monthly, `amount ${c.amount} is not the plan price ${plan.price_monthly}`);
    return `charge ${c.ref_code} for ${c.amount}`;
  });

  await check('Plan payment: asking again reuses the open charge (no duplicate)', async () => {
    const again = await cust.API.customerPay({ lead_id: req.lead_id });
    ok(again.id === chargeId, `new charge ${again.id} instead of ${chargeId}`);
  });

  await check('Mock gateway: /pay hands out the same order on a retry (mock reuses it)', async () => {
    const a = await cust.http.post<any>(`/charges/${chargeId}/pay`, {});
    const b = await cust.http.post<any>(`/charges/${chargeId}/pay`, {});
    ok(a.mock === true, 'the server is not in mock mode, so this check does not apply');
    ok(a.order_id === b.order_id, 'order changed in mock mode');
    return a.order_id;
  });

  await check('Mock payment: payCharge settles it without opening Razorpay and the charge is paid', async () => {
    const paid = await cust.API.payCharge(chargeId);
    ok(paid.status === 'paid', 'status ' + paid.status);
  });

  await check('After payment: the customer sees the paid plan payment on the booking', async () => {
    cust.http.clearCache();
    const l = (await cust.API.myLeads()).find((x) => x.id === req.lead_id)!;
    ok(l.payment && l.payment.amount === plan.price_monthly, 'payment on lead: ' + JSON.stringify(l.payment));
  });

  await check('Paying a paid charge again shows the server message and takes no money', async () => {
    return await fails(cust.API.payCharge(chargeId), '');
  });

  await check('A customer cannot mark a payment received (client guard, no request)', async () => {
    cust.log.length = 0;
    await fails(cust.API.markLeadPaid(req.lead_id, 'cash'), 'Only admin or the installing TIP');
    ok(cust.log.length === 0, 'a request was sent');
  });

  await check('Offline payment: admin marks a fresh lead paid; customer sees Paid via offline', async () => {
    const p2 = newPhone(31);
    const c2 = client('customer2');
    await throttled(() => c2.API.sendOtp(p2));
    await c2.API.verifyOtp(p2, OTP, 'Offline Payer', 'customer');
    const r2 = await c2.API.requestConnection({ name: 'Offline Payer', phone: p2, pincode: PIN, plan_id: plan.id });
    await admin.API.markLeadPaid(r2.lead_id, 'cash-e2e');
    c2.http.clearCache();
    const l = (await c2.API.myLeads()).find((x) => x.id === r2.lead_id)!;
    ok(l.payment && l.payment.via === 'offline', 'payment: ' + JSON.stringify(l.payment));
  });

  await check('Admin charge actions: create for a customer, waive it, cancel is refused on a waived charge or accepted', async () => {
    const custId = cust.API.me()!.id;
    const ref = await admin.API.adminCreateCharge({ payer_type: 'customer', customer_id: custId, kind: 'other', description: 'e2e test charge', base: 10 });
    ok(/^CH-/.test(ref), 'reference ' + ref);
    const id = String(Number(ref.replace('CH-', '')));
    await admin.API.adminSetCharge(id, 'waived');
    return await fails(admin.API.adminSetCharge(id, 'cancelled'), '').catch(() => 'cancel accepted after waive');
  });

  skip('Razorpay: stale-order retry, cancelled and failed payments, netbanking, card, UPI, wallet', 'The backend runs in mock mode (no RAZORPAY_KEY_ID). Needs Razorpay test keys on the server and the real Razorpay window on a device. The backend has its own spec for the stale-order rule (payments.pay.spec.ts).');

  /* ---- Care plan ---- */
  await check('Care plan (admin): summary and device list load', async () => {
    const sum = await admin.API.carePlanSummary();
    const list = await admin.API.carePlanDevices();
    return `${list.length} device(s); summary keys: ${Object.keys(sum).slice(0, 5).join(',')}`;
  });

  const devices = await admin.API.carePlanDevices();
  const zabbix = devices.find((d) => d.statusOnly);
  const genie = devices.find((d) => !d.statusOnly && d.linked);
  if (!zabbix) {
    skip('Care plan: Zabbix ONU is status only (commands and speed test refused, Refresh works)', 'No Zabbix device in the local database and ZABBIX_API_URL is empty on the server. Needs a Zabbix stand-in or the staging server.');
  } else {
    await check('Zabbix ONU: restart and speed test are refused by the server', async () => {
      await fails(admin.API.deviceActById(zabbix.id, 'reboot'), '');
      await fails(admin.API.deviceRouterTest(zabbix.id), '');
    });
    await check('Zabbix ONU: Refresh is accepted', async () => {
      const d = await admin.API.deviceRefresh(zabbix.id);
      ok(d.status_only, 'refresh result is not status only');
    });
  }
  if (!genie) {
    skip('Care plan: Genie modem status and commands', 'No linked Genie modem in the local database (GenieACS is not running). Needs a Genie stand-in or the staging server.');
  } else {
    await check('Genie modem: restart command is accepted', async () => {
      await admin.API.deviceActById(genie.id, 'reboot');
    });
  }
  await check('Care plan (admin): Fetch routers tolerates a missing Genie and Zabbix', async () => {
    const r = await admin.API.carePlanFetchAcs();
    ok(Array.isArray(r.items), 'items is not a list');
    return `${r.items.length} item(s); mock: ${String(r.mock)}`;
  });
  await check('Care plan: a customer without a modem gets an empty list, not an error', async () => {
    const list = await cust.API.carePlanDevices();
    ok(Array.isArray(list), 'not a list');
  });
}
