/* My account, Delete account, document upload. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { normPhone } from '../src/lib/forms';
import { apiUser, fakeApi, loggedIn, reply } from '../test-utils/fakeApi';

const dialogs = readFileSync(join(__dirname, '..', 'src', 'features', 'account', 'dialogs.tsx'), 'utf8');

describe('delete account', () => {
  test('a wrong or expired code keeps the account and the login', async () => {
    const s = await loggedIn('customer', (c) => (c.method === 'DELETE' ? reply(400, { message: 'Invalid or expired code' }) : {}));
    await expect(s.API.deleteMyAccount('000000')).rejects.toThrow('Invalid or expired code');
    expect(s.API.me()).not.toBeNull();
    expect(s.saved()).toEqual({ access_token: 'a', refresh_token: 'r' });
  });

  test('the account number sent is the account that is logged in, not typed text', async () => {
    const s = await loggedIn('dsa', () => ({}));
    await s.API.deleteMyAccount('123456');
    expect(s.calls[0]).toMatchObject({ method: 'DELETE', path: '/users/me', body: { phone: '9000000042', code: '123456' } });
  });

  test('a customer, a DSA and a TIP can each delete; they end logged out', async () => {
    for (const role of ['customer', 'dsa', 'tip']) {
      const s = await loggedIn(role, () => ({}));
      await s.API.deleteMyAccount('123456');
      expect(s.API.me()).toBeNull();
      expect(s.saved()).toBeNull();
    }
  });

  test('a refused code request (admin or internal TIP) shows the server message', async () => {
    const s = await loggedIn('admin', () => reply(403, { message: 'This account cannot be deleted' }));
    await expect(s.API.sendDeleteCode()).rejects.toThrow('This account cannot be deleted');
  });

  test('a session that ended while the dialog was open asks to log in again, not a crash message', async () => {
    const s = fakeApi(() => ({}));
    await expect(s.API.deleteMyAccount('123456')).rejects.toThrow('Please log in again.');
    expect(s.calls).toHaveLength(0);
  });

  test('the dialog is not offered to admin, and the number is checked before a code is sent', () => {
    expect(dialogs).toContain("user.role !== 'admin'");
    expect(dialogs.indexOf('check({ phone: phoneError() })')).toBeLessThan(dialogs.indexOf('API.sendDeleteCode()'));
  });

  test.each(['9000000042', '+91 90000 00042', '09000000042', '91-9000000042'])('the confirm number %s matches the account', (typed) => {
    expect(normPhone(typed)).toBe('9000000042');
  });

  test.each(['9000000043', '', '90000'])('the confirm number "%s" does not match', (typed) => {
    expect(normPhone(typed)).not.toBe('9000000042');
  });
});

describe('My account', () => {
  test('saving the name and email sends only what is filled', async () => {
    const s = await loggedIn('customer', (c) => (c.method === 'PATCH' ? apiUser('customer', { name: 'Meera', email: 'm@x.in' }) : {}));
    await s.API.setMyProfile({ name: ' Meera ', email: 'm@x.in' });
    expect(s.calls[0].body).toEqual({ name: 'Meera', email: 'm@x.in' });
    expect(s.API.me()).toMatchObject({ full_name: 'Meera', email: 'm@x.in' });
  });

  test('a refused save keeps the old name', async () => {
    const s = await loggedIn('customer', (c) => (c.method === 'PATCH' ? reply(400, { message: 'email must be an email' }) : {}));
    await expect(s.API.setMyProfile({ name: 'Meera', email: 'bad' })).rejects.toThrow('email must be an email');
    expect(s.API.me()).toMatchObject({ full_name: 'Asha' });
  });

  test('password changes are not offered: the app says to use the OTP', async () => {
    const s = await loggedIn('dsa', () => ({}));
    await expect(s.API.changePassword()).rejects.toThrow('sign in with a WhatsApp OTP');
    await expect(s.API.adminResetPassword()).rejects.toThrow('no password to reset');
  });
});

describe('document upload', () => {
  const sign = { allowed_formats: 'jpg,jpeg,png,pdf', max_bytes: 5 * 1048576, upload_url: 'http://files', api_key: 'k', timestamp: 1, signature: 's', folder: 'f', type: 'private' };
  const uploaded = { public_id: 'p', version: 1, signature: 's', format: 'jpg', resource_type: 'image', bytes: 10 };
  const ok = (async () => ({ ok: true, json: async () => uploaded })) as unknown as typeof fetch;

  test('an applicant who is not logged in signs without a token; a logged-in user with one', async () => {
    const guest = fakeApi(() => sign, { upload: ok });
    await guest.API.uploadFile({ uri: 'u', name: 'a.jpg', size: 10, type: 'image/jpeg' }, 'aadhaar');
    expect(guest.calls[0]).toMatchObject({ path: '/uploads/sign', body: { purpose: 'aadhaar' } });
    expect(guest.calls[0].auth).toBeUndefined();
    const user = await loggedIn('dsa', () => sign, { upload: ok });
    await user.API.uploadFile({ uri: 'u', name: 'a.jpg', size: 10, type: 'image/jpeg' }, 'pan');
    expect(user.calls[0].auth).toBe('Bearer a');
  });

  test('the extension check ignores case and the size limit allows exactly the maximum', async () => {
    const s = fakeApi(() => sign, { upload: ok });
    await expect(s.API.uploadFile({ uri: 'u', name: 'SCAN.JPG', size: 5 * 1048576, type: 'image/jpeg' }, 'aadhaar')).resolves.toMatchObject({ public_id: 'p' });
    await expect(s.API.uploadFile({ uri: 'u', name: 'scan.jpg', size: 5 * 1048576 + 1, type: 'image/jpeg' }, 'aadhaar')).rejects.toThrow('scan.jpg is too large (maximum 5 MB).');
  });

  test('a file with no extension is refused', async () => {
    const s = fakeApi(() => sign, { upload: ok });
    await expect(s.API.uploadFile({ uri: 'u', name: 'scan', size: 1, type: 'image/jpeg' }, 'aadhaar')).rejects.toThrow('Allowed file types: JPG, JPEG, PNG, PDF.');
  });

  test('a refused file shows nothing sent to the file server', async () => {
    let sent = 0;
    const s = fakeApi(() => sign, { upload: (async () => void sent++) as unknown as typeof fetch });
    await expect(s.API.uploadFile({ uri: 'u', name: 'a.exe', size: 1, type: 'x' }, 'aadhaar')).rejects.toThrow('Allowed file types');
    expect(sent).toBe(0);
  });

  test('the file server being unreachable gives a clear message', async () => {
    const s = fakeApi(() => sign, {
      upload: (async () => {
        throw new Error('Network request failed');
      }) as unknown as typeof fetch,
    });
    await expect(s.API.uploadFile({ uri: 'u', name: 'a.jpg', size: 1, type: 'image/jpeg' }, 'aadhaar')).rejects.toThrow('Could not reach the file server. Check your internet and try again.');
  });

  test('a file server refusal shows its reason, or a default', async () => {
    const refuse = (body: unknown) => ((async () => ({ ok: false, json: async () => body })) as unknown as typeof fetch);
    await expect(fakeApi(() => sign, { upload: refuse({ error: { message: 'Invalid image file' } }) }).API.uploadFile({ uri: 'u', name: 'a.jpg', size: 1, type: 'image/jpeg' }, 'aadhaar')).rejects.toThrow('Invalid image file');
    await expect(fakeApi(() => sign, { upload: refuse({}) }).API.uploadFile({ uri: 'u', name: 'a.jpg', size: 1, type: 'image/jpeg' }, 'aadhaar')).rejects.toThrow('Upload failed. Please try again.');
  });

  test('the app sends the signed fields and never an API secret', async () => {
    let form: FormData | undefined;
    const s = fakeApi(() => sign, {
      upload: (async (_u: string, init: RequestInit) => {
        form = init.body as FormData;
        return { ok: true, json: async () => uploaded };
      }) as unknown as typeof fetch,
    });
    await s.API.uploadFile({ uri: 'u', name: 'a.jpg', size: 1, type: 'image/jpeg' }, 'aadhaar');
    const keys = [...(form as FormData).keys()];
    expect(keys).toEqual(expect.arrayContaining(['file', 'api_key', 'timestamp', 'signature', 'folder', 'type', 'allowed_formats']));
    expect(keys).not.toContain('api_secret');
  });

  test('the server refusing to sign shows its message', async () => {
    const s = fakeApi(() => reply(429, {}), { upload: ok });
    await expect(s.API.uploadFile({ uri: 'u', name: 'a.jpg', size: 1, type: 'image/jpeg' }, 'aadhaar')).rejects.toThrow('Too many attempts. Please wait a minute and try again.');
  });
});
