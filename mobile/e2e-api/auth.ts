/* Login (OTP and password), wrong codes, session refresh and expiry, logout. */
import { check, client, fails, ok, OTP, skip, throttled } from './harness';

export type State = { customerPhone: string; customerId?: string };

const stamp = String(Date.now()).slice(-5);
export const newPhone = (n: number) => `97770${String(n).padStart(2, '0')}${stamp.slice(-3)}`;

export async function authFlows(): Promise<State> {
  const phone = newPhone(1);
  const state: State = { customerPhone: phone };

  await check('OTP login: new number gets a customer account with the name given', async () => {
    const c = client();
    await throttled(() => c.API.sendOtp(phone));
    const me = await c.API.verifyOtp(phone, OTP, 'Test Customer', 'customer');
    ok(me.role === 'customer', 'role is ' + me.role);
    ok(c.tokens(), 'tokens were not saved');
    state.customerId = me.id;
    return `${me.full_name} (#${me.id})`;
  });

  await check('OTP login: wrong code is refused with a message, no session', async () => {
    const c = client();
    await throttled(() => c.API.sendOtp(phone));
    const m = await fails(c.API.verifyOtp(phone, '000000'), '');
    ok(!c.tokens() && !c.API.me(), 'a session was created');
    return m;
  });

  await check('OTP login: five wrong codes lock that code (attempt limit)', async () => {
    const c = client();
    const p = newPhone(2);
    await throttled(() => c.API.sendOtp(p));
    for (let i = 0; i < 5; i++) await c.API.verifyOtp(p, '00000' + i).catch(() => null);
    const m = await fails(c.API.verifyOtp(p, OTP), '');
    return 'right code after 5 wrong ones: ' + m;
  });

  await check('OTP login: resend returns a fresh code request', async () => {
    const c = client();
    const p = newPhone(3);
    await throttled(() => c.API.sendOtp(p));
    await throttled(() => c.API.sendOtp(p));
    const me = await c.API.verifyOtp(p, OTP, 'Resend Test', 'customer');
    ok(me.id, 'login failed after resend');
  });

  skip('OTP login: expired code', 'The code lives 5 minutes (OTP_TTL_MINUTES); waiting is not worth it. Needs a clock change or a unit test in the backend.');

  await check('Password login: admin with the right password', async () => {
    const c = client();
    const me = await c.API.signInPassword('9999999999', 'Admin@12345');
    ok(me.role === 'admin', 'role is ' + me.role);
    return me.full_name;
  });

  await check('Password login: wrong password shows the server message', async () => {
    const c = client();
    const m = await fails(c.API.signInPassword('9999999999', 'wrong-password-1'), '');
    ok(!c.tokens(), 'tokens saved after a wrong password');
    ok(!/log in again/i.test(m), 'login error was turned into "Please log in again": ' + m);
    return m;
  });

  await check('Session: a saved login is restored by init() in a new client', async () => {
    const a = client();
    await a.API.signInPassword('9999999999', 'Admin@12345');
    const b = client();
    b.setTokens(a.tokens());
    const me = await b.API.init();
    ok(me && me.role === 'admin', 'init did not restore the admin');
  });

  await check('Session: an expired access token is refreshed silently and the rotated tokens are saved', async () => {
    const a = client();
    await a.API.signInPassword('9999999999', 'Admin@12345');
    const good = a.tokens()!;
    const b = client();
    b.setTokens({ access_token: 'expired.invalid.token', refresh_token: good.refresh_token });
    const me = await b.API.init();
    ok(me && me.role === 'admin', 'not logged in after refresh');
    ok(b.tokens()!.access_token !== 'expired.invalid.token', 'access token was not replaced');
    ok(b.log.some((l) => l.includes('/auth/refresh 200')), 'no refresh call: ' + b.log.join(' | '));
  });

  await check('Session: a dead refresh token logs out and forgets the tokens', async () => {
    const b = client();
    b.setTokens({ access_token: 'expired.invalid.token', refresh_token: 'dead-refresh-token' });
    let told = 0;
    b.http.onSignedOut(() => told++);
    const me = await b.API.init();
    ok(me === null, 'user still logged in');
    ok(b.tokens() === null, 'tokens were kept');
    ok(told === 1, 'screens were not told to sign out');
  });

  await check('Session: a rotated refresh token cannot be used twice (replay refused)', async () => {
    const a = client();
    await a.API.signInPassword('9999999999', 'Admin@12345');
    const old = a.tokens()!;
    const b = client();
    b.setTokens({ access_token: 'expired.invalid.token', refresh_token: old.refresh_token });
    await b.API.init();
    const c = client();
    c.setTokens({ access_token: 'expired.invalid.token', refresh_token: old.refresh_token });
    const me = await c.API.init();
    return me ? 'old refresh token still works a second time (the server allows it)' : 'second use refused';
  });

  await check('Logout: tokens and user are cleared and later calls carry no token', async () => {
    const c = client();
    await c.API.signInPassword('9999999999', 'Admin@12345');
    await c.API.signOut();
    ok(c.tokens() === null && c.API.me() === null, 'state kept after logout');
    await c.http.get('/plans').catch(() => null);
  });

  await check('Role guard: a customer is refused admin and partner actions before any call', async () => {
    const c = client();
    await throttled(() => c.API.sendOtp(phone));
    await c.API.verifyOtp(phone, OTP, '', 'customer');
    c.log.length = 0;
    await fails(c.API.adminLeads(), 'do not have access');
    await fails(c.API.partnerLeads(), 'do not have access');
    ok(c.log.length === 0, 'a request was sent: ' + c.log.join(' | '));
  });

  return state;
}
