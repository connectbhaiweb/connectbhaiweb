import { ServiceUnavailableException } from '@nestjs/common';
import { hmacSha256 } from '../common/utils/crypto';
import { RazorpayService } from './razorpay.service';

const svc = (env: Record<string, string>) => new RazorpayService({ get: (k: string) => env[k] } as any);

describe('RazorpayService', () => {
  it('mock mode creates a local order in paise', async () => {
    const o = await svc({ APP_ENV: 'development' }).createOrder(1180, 'r1');
    expect(o).toMatchObject({ amount: 118000, currency: 'INR', mock: true });
    expect(o.id).toMatch(/^order_mock_/);
  });
  it('refuses mock payments in production', async () => {
    await expect(svc({ APP_ENV: 'production' }).createOrder(10, 'r')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  describe('orderState (a saved order, before it is replaced)', () => {
    const realFetch = global.fetch;
    afterEach(() => { global.fetch = realFetch; });
    const live = () => svc({ APP_ENV: 'test', RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'sek' });
    const reply = (status: number, body: unknown) => ({ status, ok: status < 300, json: async () => body });
    const answers = (...replies: unknown[]) => { const f = jest.fn(); replies.forEach((r) => f.mockResolvedValueOnce(r)); global.fetch = f as any; return f; };

    it('returns the captured payment of a paid order', async () => {
      const f = answers(reply(200, { status: 'paid' }), reply(200, { items: [{ id: 'pay_bad', status: 'failed' }, { id: 'pay_ok', status: 'captured' }] }));
      await expect(live().orderState('order_1')).resolves.toEqual({ paid: true, payment_id: 'pay_ok' });
      expect(f.mock.calls.map((x) => x[0])).toEqual(['https://api.razorpay.com/v1/orders/order_1', 'https://api.razorpay.com/v1/orders/order_1/payments']);
    });
    it('an open or unknown order is unpaid', async () => {
      for (const r of [reply(200, { status: 'created' }), reply(200, { status: 'attempted' }), reply(400, {}), reply(404, {})]) {
        answers(r);
        await expect(live().orderState('order_1')).resolves.toEqual({ paid: false });
      }
    });
    it('throws when Razorpay gives no usable answer', async () => {
      for (const status of [401, 429, 500]) {
        answers(reply(status, {}));
        await expect(live().orderState('order_1')).rejects.toBeInstanceOf(ServiceUnavailableException);
      }
      global.fetch = jest.fn().mockRejectedValue(new Error('down')) as any;
      await expect(live().orderState('order_1')).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
  it('verifies the checkout signature (order|payment, HMAC with key secret)', () => {
    const s = svc({ APP_ENV: 'test', RAZORPAY_KEY_SECRET: 'sek' });
    const sig = hmacSha256('sek', 'order_1|pay_1');
    expect(s.verifyPayment('order_1', 'pay_1', sig)).toBe(true);
    expect(s.verifyPayment('order_1', 'pay_2', sig)).toBe(false);
    expect(s.verifyPayment('order_1', 'pay_1', 'bad')).toBe(false);
  });
  it('a key id without its secret never verifies a payment (no public mock secret)', () => {
    const s = svc({ APP_ENV: 'production', RAZORPAY_KEY_ID: 'rzp_live_x' });
    expect(() => s.verifyPayment('order_1', 'pay_1', hmacSha256('mock-secret', 'order_1|pay_1'))).toThrow(ServiceUnavailableException);
  });
  it('verifies webhook signatures over the raw body and rejects when no secret is set', () => {
    const s = svc({ RAZORPAY_WEBHOOK_SECRET: 'wh' });
    const body = Buffer.from('{"event":"payment.captured"}');
    expect(s.verifyWebhook(body, hmacSha256('wh', body))).toBe(true);
    expect(s.verifyWebhook(body, 'nope')).toBe(false);
    expect(svc({}).verifyWebhook(body, hmacSha256('wh', body))).toBe(false);
  });
});
