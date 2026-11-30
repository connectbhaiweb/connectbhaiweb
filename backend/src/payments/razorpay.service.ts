import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { hmacSha256, safeEqualHex } from '../common/utils/crypto';

export interface GatewayOrder { id: string; amount: number; currency: string; key_id: string; mock: boolean }

/**
 * Razorpay gateway. With no RAZORPAY_KEY_ID it runs in MOCK mode (non-production only):
 * orders are local and signatures are computed with the same HMAC scheme, so the full flow is testable.
 */
@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);
  constructor(private cfg: ConfigService) {}

  private get keyId() { return this.cfg.get<string>('RAZORPAY_KEY_ID') || ''; }
  private get keySecret() { return this.cfg.get<string>('RAZORPAY_KEY_SECRET') || ''; }
  get isMock() { return !this.keyId; }

  private assertUsable() {
    if (this.isMock && this.cfg.get('APP_ENV') === 'production') throw new ServiceUnavailableException('Online payments are not configured');
  }
  /** The signing secret. The public 'mock-secret' is only for mock mode (no key id): a key id without its secret must never verify anything. */
  private get secret() {
    if (this.keySecret) return this.keySecret;
    if (this.keyId) throw new ServiceUnavailableException('Online payments are not configured');
    return 'mock-secret';
  }

  private get basicAuth() { return 'Basic ' + Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64'); }

  async createOrder(amountRupees: number, receipt: string): Promise<GatewayOrder> {
    this.assertUsable();
    const amount = Math.round(amountRupees * 100);
    if (this.isMock) return { id: `order_mock_${randomBytes(8).toString('hex')}`, amount, currency: 'INR', key_id: 'mock', mock: true };
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: this.basicAuth },
      body: JSON.stringify({ amount, currency: 'INR', receipt: receipt.slice(0, 40) }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => { throw new ServiceUnavailableException('Payment gateway did not answer. Please try again.'); });
    if (!r.ok) { this.logger.error(`Razorpay order failed: ${r.status}`); throw new ServiceUnavailableException('Payment gateway error'); }
    const o: any = await r.json();
    return { id: o.id, amount: o.amount, currency: o.currency, key_id: this.keyId, mock: false };
  }

  /**
   * Whether Razorpay already holds the money for a saved order. An order Razorpay does not know (400 / 404) counts as unpaid.
   * Any other failure throws, so an order is never replaced without an answer about it.
   */
  async orderState(orderId: string): Promise<{ paid: boolean; payment_id?: string }> {
    const path = `orders/${encodeURIComponent(orderId)}`;
    const order = await this.read(path);
    if (order?.status !== 'paid') return { paid: false };
    const payments = await this.read(`${path}/payments`);
    return { paid: true, payment_id: payments?.items?.find((p: any) => p.status === 'captured')?.id };
  }
  private async read(path: string): Promise<any> {
    const r = await fetch(`https://api.razorpay.com/v1/${path}`, {
      headers: { authorization: this.basicAuth },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => { throw new ServiceUnavailableException('Payment gateway did not answer. Please try again.'); });
    if (r.status === 400 || r.status === 404) return null;
    if (!r.ok) { this.logger.error(`Razorpay order check failed: ${r.status}`); throw new ServiceUnavailableException('Payment gateway error'); }
    return r.json();
  }

  /** Checkout signature = HMAC_SHA256(order_id|payment_id, key_secret). */
  verifyPayment(orderId: string, paymentId: string, signature: string) {
    this.assertUsable();
    return safeEqualHex(hmacSha256(this.secret, `${orderId}|${paymentId}`), signature);
  }
  /** Webhook signature = HMAC_SHA256(raw_body, webhook_secret). */
  verifyWebhook(rawBody: Buffer | string, signature: string) {
    const s = this.cfg.get<string>('RAZORPAY_WEBHOOK_SECRET');
    if (!s || !signature) return false;
    return safeEqualHex(hmacSha256(s, rawBody), signature);
  }
  signForTests(orderId: string, paymentId: string) { return hmacSha256(this.secret, `${orderId}|${paymentId}`); }
}
