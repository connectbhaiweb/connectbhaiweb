/* Payments: Razorpay retry after a cancel, failed verify, mock mode, offline payment and who may do what. */
import { apiUser, fakeApi, loggedIn, reply } from '../test-utils/fakeApi';

const charge = (status: string, over: Record<string, unknown> = {}) => ({ id: 4, status, total_amount: '590.00', base_amount: '500', description: 'Fee', ...over });
const order = (n: number, mock = false) => ({ mock, key_id: 'rzp_test_x', order_id: 'order_' + n, amount: 59000, currency: 'INR' });

describe('Razorpay retry', () => {
  test('after a cancelled window the retry asks the server again and opens the NEW order', async () => {
    // the server replaces a stale order on every /pay (CLAUDE.md, Plan payment); the app must never reuse the old one
    let issued = 0;
    const opened: string[] = [];
    let attempt = 0;
    const s = await loggedIn('customer', (c) => (c.path === '/charges/4/pay' ? order(++issued) : charge('paid')), {
      checkout: async (o) => {
        opened.push(o.order_id);
        if (++attempt === 1) throw new Error('Payment was cancelled.');
        return { razorpay_payment_id: 'pay_2', razorpay_signature: 'sig' };
      },
    });
    await expect(s.API.payCharge('4')).rejects.toThrow('Payment was cancelled.');
    expect((await s.API.payCharge('4')).status).toBe('paid');
    expect(opened).toEqual(['order_1', 'order_2']);
    expect(s.calls.filter((c) => c.path === '/charges/4/pay')).toHaveLength(2);
    expect(s.calls.filter((c) => c.path === '/charges/4/verify')).toHaveLength(1);
  });

  test('a retry for money Razorpay already holds shows the server answer and opens no window', async () => {
    // the server settles the charge and answers 400 "Charge is already paid" instead of an order
    let opened = false;
    const s = await loggedIn('customer', () => reply(400, { message: 'Charge is already paid' }), {
      checkout: async () => {
        opened = true;
        return { razorpay_payment_id: 'p', razorpay_signature: 's' };
      },
    });
    await expect(s.API.payCharge('4')).rejects.toThrow('Charge is already paid');
    expect(opened).toBe(false);
    expect(s.calls.map((c) => c.path)).toEqual(['/charges/4/pay']);
  });

  test('a gateway that does not answer on retry shows the server message and can be retried', async () => {
    let down = true;
    const s = await loggedIn('customer', (c) => (c.path !== '/charges/4/pay' ? charge('paid') : down ? reply(503, { message: 'Payment gateway did not answer. Please try again.' }) : order(2)));
    await expect(s.API.payCharge('4')).rejects.toThrow('Payment gateway did not answer. Please try again.');
    down = false;
    expect((await s.API.payCharge('4')).status).toBe('paid');
  });

  test('a signature the server refuses is shown and the charge stays unpaid', async () => {
    const s = await loggedIn('customer', (c) => (c.path === '/charges/4/pay' ? order(1) : c.path.endsWith('/verify') ? reply(400, { message: 'Payment verification failed' }) : charge('pending')));
    await expect(s.API.payCharge('4')).rejects.toThrow('Payment verification failed');
  });

  test('a window that returns no payment id is a failed payment, nothing is verified', async () => {
    const s = await loggedIn('customer', () => order(1), { checkout: async () => ({}) as any });
    await expect(s.API.payCharge('4')).rejects.toThrow('Payment failed. Please try again.');
    expect(s.calls.map((c) => c.path)).toEqual(['/charges/4/pay']);
  });

  test('the server refusing to start the payment shows its message and opens nothing', async () => {
    let opened = false;
    const s = await loggedIn('customer', () => reply(400, { message: 'This plan has no price to pay' }), {
      checkout: async () => {
        opened = true;
        return { razorpay_payment_id: 'p', razorpay_signature: 's' };
      },
    });
    await expect(s.API.payCharge('4')).rejects.toThrow('This plan has no price to pay');
    expect(opened).toBe(false);
  });

  test('the window is pre-filled with the payer so it never asks for contact details', async () => {
    let seen: any;
    const s = await loggedIn('customer', (c) => (c.path === '/charges/4/pay' ? order(1) : charge('paid')), {
      checkout: async (o) => {
        seen = o;
        return { razorpay_payment_id: 'p', razorpay_signature: 's' };
      },
    });
    await s.API.payCharge('4');
    expect(seen.prefill).toEqual({ name: 'Asha', contact: '+919000000042' });
    expect(seen.currency).toBe('INR');
  });
});

describe('mock mode', () => {
  test('the Razorpay window never opens when the server says mock', async () => {
    let opened = false;
    const s = await loggedIn('customer', (c) => (c.path === '/charges/4/pay' ? order(1, true) : charge('paid')), {
      checkout: async () => {
        opened = true;
        return { razorpay_payment_id: 'p', razorpay_signature: 's' };
      },
    });
    await s.API.payCharge('4');
    expect(opened).toBe(false);
    expect(s.calls.map((c) => c.path)).toEqual(['/charges/4/pay', '/charges/4/mock-pay', '/charges/4']);
  });

  test('mock-pay is never called for a real order', async () => {
    const s = await loggedIn('customer', (c) => (c.path === '/charges/4/pay' ? order(1, false) : charge('paid')));
    await s.API.payCharge('4');
    expect(s.calls.map((c) => c.path)).not.toContain('/charges/4/mock-pay');
  });

  test('a mock payment that the server refuses shows the message', async () => {
    const s = await loggedIn('customer', (c) => (c.path === '/charges/4/pay' ? order(1, true) : reply(400, { message: 'Mock payments are off' })));
    await expect(s.API.payCharge('4')).rejects.toThrow('Mock payments are off');
  });
});

describe('plan payment by the customer', () => {
  test('only a customer starts it, and a 0 plan error comes from the server', async () => {
    const dsa = await loggedIn('dsa', () => ({}));
    await expect(dsa.API.customerPay({ lead_id: '5' })).rejects.toThrow('You do not have access to this action.');
    expect(dsa.calls).toHaveLength(0);
    const free = await loggedIn('customer', () => reply(400, { message: 'A plan with no price cannot be paid' }));
    await expect(free.API.customerPay({ lead_id: '5' })).rejects.toThrow('A plan with no price cannot be paid');
  });

  test('the app never sends an amount or description for the plan payment', async () => {
    const s = await loggedIn('customer', () => charge('pending'));
    await s.API.customerPay({ lead_id: '5', amount: 1, description: 'x' } as any);
    expect(s.calls[0].body).toEqual({ lead_id: 5 });
  });

  test('an open payment the server reuses comes back as the same charge', async () => {
    const s = await loggedIn('customer', () => charge('pending'));
    const a = await s.API.customerPay({ lead_id: '5' });
    const b = await s.API.customerPay({ lead_id: '5' });
    expect(a.id).toBe(b.id);
  });
});

describe('offline payment', () => {
  test.each(['customer', 'dsa'])('a %s cannot mark a payment received and nothing is sent', async (role) => {
    const s = await loggedIn(role, () => ({}));
    await expect(s.API.markLeadPaid('5', 'cash')).rejects.toThrow('Only admin or the installing TIP can mark a payment.');
    expect(s.calls).toHaveLength(0);
  });

  test.each(['tip', 'admin'])('a %s marks it received, the reference is optional and trimmed', async (role) => {
    const s = await loggedIn(role, () => ({}));
    await s.API.markLeadPaid('5');
    await s.API.markLeadPaid('5', '   ');
    await s.API.markLeadPaid('5', ' UPI-77 ');
    expect(s.calls.map((c) => c.body)).toEqual([{}, {}, { reference: 'UPI-77' }]);
  });

  test('logged out, nothing is sent', async () => {
    const s = fakeApi(() => ({}));
    await expect(s.API.markLeadPaid('5')).rejects.toThrow('Only admin or the installing TIP can mark a payment.');
    expect(s.calls).toHaveLength(0);
  });

  test('admin charge actions: cancel, waive, offline need a reference, anything else is refused', async () => {
    const s = await loggedIn('admin', () => charge('paid'));
    await s.API.adminSetCharge('4', 'cancelled');
    await s.API.adminSetCharge('4', 'paid_offline', ' ref-1 ');
    await expect(s.API.adminSetCharge('4', 'refund')).rejects.toThrow('Unknown action.');
    await expect(s.API.adminSetCharge('4', 'paid_offline', '  ')).rejects.toThrow('Enter the payment reference.');
    expect(s.calls.map((c) => [c.path, c.body])).toEqual([['/charges/4/cancel', {}], ['/charges/4/offline', { reference: 'ref-1' }]]);
  });

  test('a TIP cannot waive or cancel charges', async () => {
    const s = await loggedIn('tip', () => ({}));
    await expect(s.API.adminSetCharge('4', 'waived')).rejects.toThrow('You do not have access to this action.');
    expect(s.calls).toHaveLength(0);
  });

  test('creating a charge needs a payer', async () => {
    const s = await loggedIn('admin', () => charge('pending'));
    await expect(s.API.adminCreateCharge({ payer_type: 'customer', kind: 'platform_fee', description: 'x', base: 1 })).rejects.toThrow('Choose who pays.');
    expect(s.calls).toHaveLength(0);
  });
});

describe('Care plan fee', () => {
  test('a TIP adds the fee for one lead and pays it', async () => {
    const s = await loggedIn('tip', (c) => (c.path === '/charges/care-plan' ? charge('pending') : c.path === '/charges/4/pay' ? order(1, true) : charge('paid')));
    const paid = await s.API.carePlanCharge('5');
    expect(paid.status).toBe('paid');
    expect(s.calls[0]).toMatchObject({ path: '/charges/care-plan', body: { lead_ids: [5] } });
  });

  test('a customer cannot add a Care plan fee', async () => {
    const s = await loggedIn('customer', () => ({}));
    await expect(s.API.carePlanCharge('5')).rejects.toThrow('You do not have access to this action.');
  });
});

describe('registration payment before login', () => {
  test('a public charge is paid with the token only, and the receipt call has no login', async () => {
    const s = fakeApi((c) => {
      if (c.path === '/partners/register') return { user: apiUser('tip'), charge: charge('pending'), payment_token: 'tok' };
      if (c.path === '/charges/4/pay') return order(1, true);
      return charge('paid');
    });
    const done = await s.API.applyPartner({ type: 'tip', name: 'T', phone: '9000000099', address: 'a', pincode: '452010', city_id: '1', aadhaar: '1', pan: 'P', bank_name: 'b', bank_account: '1', bank_ifsc: 'I' });
    await s.API.payPublicCharge(done.charge!.id);
    expect(s.calls.slice(1).map((c) => [c.path, c.auth])).toEqual([['/charges/4/pay', undefined], ['/charges/4/mock-pay', undefined]]);
    expect(s.calls[1].body).toEqual({ payment_token: 'tok' });
  });

  test('a registration failure shows the server message', async () => {
    const s = fakeApi(() => reply(400, { message: ['aadhaar must be 12 digits', 'pan is invalid'] }));
    await expect(s.API.applyPartner({ type: 'dsa', name: 'D', phone: '9000000098', address: 'a', pincode: '452010', city_id: '1', aadhaar: '1', pan: 'P', bank_name: 'b', bank_account: '1', bank_ifsc: 'I' })).rejects.toThrow('aadhaar must be 12 digits · pan is invalid');
  });
});
