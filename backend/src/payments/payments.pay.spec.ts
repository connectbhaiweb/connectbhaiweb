import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { PaymentsController } from './payments.controller';

const admin = { id: 1, role: 'admin' } as any;

const make = ({ order = 'order_old' as string | null, mock = false, state = { paid: false } as any, saved = 1, after = {} as object } = {}) => {
  const row = { id: 10, status: 'pending', total_amount: 234.82, payer_user_id: 44, razorpay_order_id: order };
  const findUnique = jest.fn().mockResolvedValueOnce(row).mockResolvedValue({ ...row, ...after });
  const updateMany = jest.fn().mockResolvedValue({ count: saved });
  const rzp = {
    isMock: mock,
    orderState: jest.fn().mockResolvedValue(state),
    createOrder: jest.fn().mockResolvedValue({ id: 'order_new', amount: 23482, currency: 'INR', key_id: 'rzp_test_x', mock }),
  };
  const settle = jest.fn().mockResolvedValue({});
  const cfg = { get: () => 'rzp_test_x' };
  const c = new PaymentsController({ charge: { findUnique, updateMany } } as any, { settle } as any, rzp as any, {} as any, cfg as any, {} as any, {} as any, {} as any);
  return { pay: () => c.pay(10, {} as any, admin), rzp, settle, updateMany };
};

describe('POST /charges/:id/pay', () => {
  it('replaces a saved order that is not paid with a new one', async () => {
    const { pay, rzp, updateMany, settle } = make();
    await expect(pay()).resolves.toMatchObject({ order_id: 'order_new', amount: 23482 });
    expect(rzp.orderState).toHaveBeenCalledWith('order_old');
    expect(updateMany).toHaveBeenCalledWith({ where: { id: 10, status: 'pending', razorpay_order_id: 'order_old' }, data: { razorpay_order_id: 'order_new', pay_mode: 'razorpay' } });
    expect(settle).not.toHaveBeenCalled();
  });
  it('settles a charge whose saved order is already paid, and creates no order', async () => {
    const { pay, rzp, settle } = make({ state: { paid: true, payment_id: 'pay_1' } });
    await expect(pay()).rejects.toThrow('Charge is already paid');
    expect(settle).toHaveBeenCalledWith(10, { status: 'paid', pay_mode: 'razorpay', razorpay_payment_id: 'pay_1' });
    expect(rzp.createOrder).not.toHaveBeenCalled();
  });
  it('keeps the saved order when Razorpay cannot be asked about it', async () => {
    const { pay, rzp, updateMany } = make();
    rzp.orderState.mockRejectedValue(new ServiceUnavailableException('Payment gateway did not answer. Please try again.'));
    await expect(pay()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(rzp.createOrder).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
  it('mock mode reuses the saved order', async () => {
    const { pay, rzp } = make({ mock: true });
    await expect(pay()).resolves.toMatchObject({ order_id: 'order_old' });
    expect(rzp.createOrder).not.toHaveBeenCalled();
  });
  it('the first payment creates an order without asking about an old one', async () => {
    const { pay, rzp } = make({ order: null });
    await expect(pay()).resolves.toMatchObject({ order_id: 'order_new' });
    expect(rzp.orderState).not.toHaveBeenCalled();
  });
  it('a second tap at the same moment gets the order the first one saved', async () => {
    const { pay } = make({ saved: 0, after: { razorpay_order_id: 'order_first' } });
    await expect(pay()).resolves.toMatchObject({ order_id: 'order_first' });
  });
  it('a charge settled while the order was being created is not offered for payment', async () => {
    const { pay } = make({ saved: 0, after: { status: 'paid' } });
    await expect(pay()).rejects.toBeInstanceOf(BadRequestException);
  });
});
