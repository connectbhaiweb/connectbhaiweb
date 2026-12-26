/* Login (OTP and password), logout, saved session and the messages people see when something goes wrong. */
import { errMsg } from '../src/lib/forms';
import { apiUser, fakeApi, reply } from '../test-utils/fakeApi';

const session = (role = 'customer') => ({ access_token: 'a', refresh_token: 'r', user: apiUser(role) });

describe('password login', () => {
  test('a wrong password shows the server message and saves nothing', async () => {
    const s = fakeApi(() => reply(401, { message: 'Invalid phone or password' }));
    await expect(s.API.signInPassword('9000000042', 'bad')).rejects.toThrow('Invalid phone or password');
    expect(s.saved()).toBeNull();
    expect(s.API.me()).toBeNull();
  });

  test('a 401 on the login call is not turned into "Please log in again."', async () => {
    const s = fakeApi(() => reply(401, {}));
    await expect(s.API.signInPassword('9000000042', 'x')).rejects.toThrow('Something went wrong. Please try again.');
  });

  test('a throttled login says to wait a minute', async () => {
    await expect(fakeApi(() => reply(429, { message: 'ThrottlerException' })).API.signInPassword('9000000042', 'x')).rejects.toThrow('Too many attempts. Please wait a minute and try again.');
  });

  test('every role logs in with its own role name', async () => {
    for (const role of ['customer', 'dsa', 'tip', 'admin']) {
      const s = fakeApi(() => session(role));
      expect((await s.API.signInPassword('9000000042', 'x')).role).toBe(role);
    }
  });

  test('a network failure at login says the server cannot be reached', async () => {
    const s = fakeApi(() => {
      throw new Error('Network request failed');
    });
    await expect(s.API.signInPassword('9000000042', 'x')).rejects.toThrow('Cannot reach the server. Check your internet connection and try again.');
  });
});

describe('OTP login', () => {
  test('a wrong code shows the server message and does not log in', async () => {
    const s = fakeApi((c) => (c.path.endsWith('verify') ? reply(400, { message: 'Invalid or expired OTP' }) : {}));
    await expect(s.API.verifyOtp('9000000042', '000000')).rejects.toThrow('Invalid or expired OTP');
    expect(s.API.me()).toBeNull();
    expect(s.saved()).toBeNull();
  });

  test('requesting and verifying a code never sends a token', async () => {
    const s = fakeApi((c) => (c.path.endsWith('verify') ? session() : {}));
    s.put({ access_token: 'old', refresh_token: 'old' });
    await s.http.loadTokens();
    await s.API.sendOtp('9000000042');
    await s.API.verifyOtp('9000000042', '123456');
    expect(s.calls.map((c) => c.auth)).toEqual([undefined, undefined]);
  });

  test('without a name or role the body leaves them out', async () => {
    const s = fakeApi(() => session());
    await s.API.verifyOtp('9000000042', '123456');
    expect(s.calls[0].body).toEqual({ phone: '9000000042', code: '123456' });
  });

  test('a code that cannot be sent shows the server message', async () => {
    const s = fakeApi(() => reply(400, { message: 'WhatsApp is not available' }));
    await expect(s.API.sendOtp('9000000042')).rejects.toThrow('WhatsApp is not available');
  });

  test('a first login can set a name and an email', async () => {
    const s = fakeApi((c) => (c.method === 'PATCH' ? apiUser('customer', { name: 'Meera', email: 'm@x.in' }) : session()));
    await s.API.verifyOtp('9000000042', '123456');
    await s.API.setMyName(' Meera ');
    await s.API.setMyProfile({ name: ' Meera ', email: '' });
    expect(s.calls[1]).toMatchObject({ method: 'PATCH', path: '/users/me', body: { name: 'Meera' } });
    expect(s.calls[2].body).toEqual({ name: 'Meera' });
    expect(s.API.me()).toMatchObject({ full_name: 'Meera' });
  });
});

describe('logout and saved session', () => {
  test('logging out forgets the tokens and the user', async () => {
    const s = fakeApi(() => session());
    await s.API.signInPassword('9000000042', 'x');
    await s.API.signOut();
    expect(s.saved()).toBeNull();
    expect(s.API.me()).toBeNull();
    expect(s.http.hasTokens()).toBe(false);
  });

  test('after logout no request carries the old token', async () => {
    const s = fakeApi(() => session());
    await s.API.signInPassword('9000000042', 'x');
    await s.API.signOut();
    s.calls.length = 0;
    await s.http.get('/plans');
    expect(s.calls[0].auth).toBeUndefined();
  });

  test('a saved login is restored on the next start', async () => {
    const s = fakeApi(() => apiUser('dsa'));
    s.put({ access_token: 'a', refresh_token: 'r' });
    expect(await s.API.init()).toMatchObject({ role: 'dsa', id: '7' });
    expect(s.calls[0]).toMatchObject({ path: '/users/me', auth: 'Bearer a' });
  });

  test('with nothing saved the app starts logged out and asks nothing', async () => {
    const s = fakeApi(() => ({}));
    expect(await s.API.init()).toBeNull();
    expect(s.calls).toHaveLength(0);
  });

  test('a refused saved login is forgotten', async () => {
    const s = fakeApi(() => reply(401, {}));
    s.put({ access_token: 'old', refresh_token: 'old' });
    expect(await s.API.init()).toBeNull();
    expect(s.saved()).toBeNull();
  });

  test('a saved login survives a server that is down when the app starts', async () => {
    const s = fakeApi(() => reply(503, { message: 'unavailable' }));
    s.put({ access_token: 'a', refresh_token: 'r' });
    expect(await s.API.init()).toBeNull();
    expect(s.saved()).toEqual({ access_token: 'a', refresh_token: 'r' });
  });

  test('an expired access token while the server restarts keeps the login', async () => {
    // the access token is rejected (401) and the refresh call hits a server error: the login must stay
    const s = fakeApi((c) => (c.path === '/auth/refresh' ? reply(502, {}) : reply(401, {})));
    s.put({ access_token: 'old', refresh_token: 'r' });
    await s.API.init();
    expect(s.saved()).toEqual({ access_token: 'old', refresh_token: 'r' });
  });
});

describe('expired session while using the app', () => {
  test('the screens are told to sign out and later calls carry no token', async () => {
    let expired = false;
    const s = fakeApi((c) => (c.path === '/auth/login' ? session() : expired ? reply(401, {}) : {}));
    let told = 0;
    s.http.onSignedOut(() => told++);
    await s.API.signInPassword('9000000042', 'x');
    expired = true;
    await expect(s.http.get('/charges')).rejects.toThrow('Please log in again.');
    expect(told).toBe(1);
    expect(s.API.me()).toBeNull();
  });

  test('a rotated refresh token is saved and used for the next refresh', async () => {
    let n = 0;
    const s = fakeApi((c) => {
      if (c.path === '/auth/refresh') return { access_token: 'a' + ++n, refresh_token: 'r' + n };
      return c.auth === 'Bearer a1' ? { ok: 1 } : reply(401, {});
    });
    s.put({ access_token: 'a0', refresh_token: 'r0' });
    await s.http.loadTokens();
    await s.http.get('/x');
    expect(s.calls.find((c) => c.path === '/auth/refresh')!.body).toEqual({ refresh_token: 'r0' });
    expect(s.saved()).toEqual({ access_token: 'a1', refresh_token: 'r1' });
  });
});

describe('a 401 that is not an expired session', () => {
  // the server answers a wrong delete-account code with 401 "Incorrect OTP" (found on the live API, e2e-api/run.ts)
  const wrongCode = (message: string) =>
    fakeApi((c) => {
      if (c.path === '/auth/login') return session();
      if (c.path === '/auth/refresh') return { access_token: 'a2', refresh_token: 'r2' };
      return reply(401, { message });
    });

  test('a wrong delete code shows the server message, not "Please log in again.", and keeps the login', async () => {
    const s = wrongCode('Incorrect OTP');
    await s.API.signInPassword('9000000042', 'x');
    await expect(s.API.deleteMyAccount('000000')).rejects.toThrow('Incorrect OTP');
    expect(s.API.me()).not.toBeNull();
    expect(s.saved()).not.toBeNull();
  });

  test('a plain "Unauthorized" after a successful refresh still says to log in again', async () => {
    const s = wrongCode('Unauthorized');
    await s.API.signInPassword('9000000042', 'x');
    await expect(s.http.get('/charges')).rejects.toThrow('Please log in again.');
  });
});

describe('error messages on screen', () => {
  test.each([
    ['Network request failed', 'Cannot reach the server. Check your internet connection and try again.'],
    ['Failed to fetch', 'Cannot reach the server. Check your internet connection and try again.'],
    ['Too many requests', 'Too many attempts. Please wait a minute and try again.'],
    ['For security purposes, you can only request this after 20 seconds', 'Too many attempts. Please wait a minute and try again.'],
    ['Token has expired or is invalid', 'That OTP is incorrect or has expired. Request a new one.'],
    ['OTP expired', 'That OTP is incorrect or has expired. Request a new one.'],
    ['Phone already used', 'Phone already used'],
  ])('%s', (message, shown) => {
    expect(errMsg(new Error(message))).toBe(shown);
  });

  test('an empty error still gives a sentence', () => {
    expect(errMsg(undefined)).toBe('Something went wrong. Please try again.');
    expect(errMsg(new Error(''))).toBe('Something went wrong. Please try again.');
  });
});
