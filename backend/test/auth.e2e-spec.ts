import { bearer, createCtx, Ctx, DSA1_PHONE, P, uniquePhone } from './helpers';

describe('auth', () => {
  let c: Ctx;
  beforeAll(async () => { c = await createCtx(); });
  afterAll(() => c.app.close());

  it('rejects invalid phone numbers', async () => {
    await c.http().post(`${P}/auth/otp/request`).send({ phone: '12345' }).expect(400);
    await c.http().post(`${P}/auth/otp/request`).send({}).expect(400);
  });

  it('customer: request OTP -> wrong code -> right code creates the account and returns tokens', async () => {
    const phone = uniquePhone();
    await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '000000' }).expect(401);
    const ok = await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '123456', name: 'Asha' }).expect(200);
    expect(ok.body.access_token).toBeDefined();
    expect(ok.body.refresh_token).toBeDefined();
    expect(ok.body.user).toMatchObject({ role: 'customer', name: 'Asha', phone });
    expect(ok.body.user.password_hash).toBeUndefined();
    const me = await c.http().get(`${P}/users/me`).set(bearer(ok.body.access_token)).expect(200);
    expect(me.body.phone).toBe(phone);
  });

  it('an OTP can only be used once', async () => {
    const phone = uniquePhone();
    await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '123456' }).expect(200);
    await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '123456' }).expect(401);
  });

  it('verify without a prior request fails', async () => {
    await c.http().post(`${P}/auth/otp/verify`).send({ phone: uniquePhone(), code: '123456' }).expect(401);
  });

  it('locks the OTP after too many wrong attempts', async () => {
    const phone = uniquePhone();
    await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    for (let i = 0; i < 5; i++) await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '111111' }).expect(401);
    const r = await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '123456' }).expect(401);
    expect(r.body.message).toMatch(/too many/i);
  });

  it('limits OTP requests per phone', async () => {
    const phone = uniquePhone();
    for (let i = 0; i < 5; i++) await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(429);
  });

  it('seeded DSA can log in with OTP; unknown DSA numbers cannot', async () => {
    await c.http().post(`${P}/auth/otp/request`).send({ phone: DSA1_PHONE, role: 'dsa' }).expect(200);
    const ok = await c.http().post(`${P}/auth/otp/verify`).send({ phone: DSA1_PHONE, role: 'dsa', code: '123456' }).expect(200);
    expect(ok.body.user.role).toBe('dsa');
    // an unknown staff number gets the same answer as a good one, and no code is made, so staff numbers cannot be listed
    const stranger = uniquePhone();
    const same = await c.http().post(`${P}/auth/otp/request`).send({ phone: stranger, role: 'dsa' }).expect(200);
    expect(same.body.sent).toBe(true);
    expect(await c.prisma.otpCode.count({ where: { phone: stranger } })).toBe(0);
    await c.http().post(`${P}/auth/otp/verify`).send({ phone: stranger, role: 'dsa', code: '123456' }).expect(401);
  });

  it('pending / suspended partners cannot log in', async () => {
    const phone = uniquePhone();
    await c.prisma.user.create({ data: { role: 'tip', name: 'Pending TIP', phone, partner_status: 'pending' } });
    await c.http().post(`${P}/auth/otp/request`).send({ phone, role: 'tip' }).expect(200);   // same answer, no code made
    expect(await c.prisma.otpCode.count({ where: { phone } })).toBe(0);
    await c.http().post(`${P}/auth/otp/verify`).send({ phone, role: 'tip', code: '123456' }).expect(401);
    await c.prisma.user.update({ where: { role_phone: { role: 'tip', phone } }, data: { partner_status: 'suspended' } });
    await c.http().post(`${P}/auth/otp/request`).send({ phone, role: 'tip' }).expect(200);
    expect(await c.prisma.otpCode.count({ where: { phone } })).toBe(0);
  });

  it('admin password login works; wrong password and wrong role fail', async () => {
    const ok = await c.http().post(`${P}/auth/login`).send({ phone: '9999999999', password: 'Admin@12345', role: 'admin' }).expect(200);
    expect(ok.body.user.role).toBe('admin');
    await c.http().post(`${P}/auth/login`).send({ phone: '9999999999', password: 'wrong-pass', role: 'admin' }).expect(401);
    await c.http().post(`${P}/auth/login`).send({ phone: '9999999999', password: 'Admin@12345', role: 'tip' }).expect(401);
    await c.http().post(`${P}/auth/login`).send({ phone: '9999999999', password: 'Admin@12345', role: 'customer' }).expect(401);   // no customer account with that number
  });

  it('refresh issues new tokens; an access token cannot be used to refresh', async () => {
    const login = await c.http().post(`${P}/auth/login`).send({ phone: '9999999999', password: 'Admin@12345', role: 'admin' }).expect(200);
    const r = await c.http().post(`${P}/auth/refresh`).send({ refresh_token: login.body.refresh_token }).expect(200);
    expect(r.body.access_token).toBeDefined();
    await c.http().post(`${P}/auth/refresh`).send({ refresh_token: login.body.access_token }).expect(401);
    await c.http().post(`${P}/auth/refresh`).send({ refresh_token: 'garbage' }).expect(401);
  });

  it('a refresh token cannot be used as an access token', async () => {
    const login = await c.http().post(`${P}/auth/login`).send({ phone: '9999999999', password: 'Admin@12345', role: 'admin' }).expect(200);
    await c.http().get(`${P}/users/me`).set(bearer(login.body.refresh_token)).expect(401);
  });

  it('a disabled account loses access on refresh', async () => {
    const phone = uniquePhone();
    await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    const v = await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '123456' }).expect(200);
    await c.prisma.user.update({ where: { role_phone: { role: 'customer', phone } }, data: { is_active: false } });
    await c.http().post(`${P}/auth/refresh`).send({ refresh_token: v.body.refresh_token }).expect(401);
  });

  it('a customer or partner can use password login only when a password was set on that account', async () => {
    const bcrypt = require('bcryptjs');
    const { makeCustomer } = require('./helpers');
    const cust = await makeCustomer(c);
    await c.http().post(`${P}/auth/login`).send({ phone: cust.phone, password: 'Demo-Pass-12345' }).expect(401);          // no password set yet
    await c.prisma.user.update({ where: { id: cust.user.id }, data: { password_hash: await bcrypt.hash('Demo-Pass-12345', 10) } });
    const ok = await c.http().post(`${P}/auth/login`).send({ phone: cust.phone, password: 'Demo-Pass-12345' }).expect(200);   // role resolved from the phone number
    expect(ok.body.user.role).toBe('customer');
    expect(ok.body.user.password_hash).toBeUndefined();
    await c.http().post(`${P}/auth/login`).send({ phone: cust.phone, password: 'wrong-password-1' }).expect(401);
  });

  it('five wrong passwords lock that number for a while, even for the right password', async () => {
    const bcrypt = require('bcryptjs');
    const phone = uniquePhone();
    await c.prisma.user.create({ data: { role: 'customer', name: 'Locked', phone, password_hash: await bcrypt.hash('Right-Pass-12345', 10) } });
    for (let i = 0; i < 5; i++) await c.http().post(`${P}/auth/login`).send({ phone, password: 'wrong-password-1', role: 'customer' }).expect(401);
    await c.http().post(`${P}/auth/login`).send({ phone, password: 'Right-Pass-12345', role: 'customer' }).expect(429);
  });

  it('a number that is already a pending TIP cannot create a customer account (one number, one role)', async () => {
    const phone = uniquePhone();
    await c.prisma.user.create({ data: { role: 'tip', name: 'Pending TIP', phone, partner_status: 'pending' } });
    await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '123456' }).expect(401);        // no role: picks the TIP, which is waiting for approval
    await c.http().post(`${P}/auth/otp/request`).send({ phone, role: 'customer' }).expect(200);
    const v = await c.http().post(`${P}/auth/otp/verify`).send({ phone, role: 'customer', code: '123456', name: 'Same Person' }).expect(401);
    expect(v.body.message).toMatch(/registered as a TIP/);
    expect(await c.prisma.user.count({ where: { phone, role: 'customer' } })).toBe(0);
  });

  it('a number with a customer account AND a pending TIP logs in as the customer (no approval message)', async () => {
    const phone = uniquePhone();
    await c.prisma.user.create({ data: { role: 'tip', name: 'Pending TIP', phone, partner_status: 'pending' } });
    await c.prisma.user.create({ data: { role: 'customer', name: 'Same Person', phone } });
    await c.http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    const v = await c.http().post(`${P}/auth/otp/verify`).send({ phone, code: '123456' }).expect(200);   // no role: the phone-only login screen
    expect(v.body.user.role).toBe('customer');
  });
});
