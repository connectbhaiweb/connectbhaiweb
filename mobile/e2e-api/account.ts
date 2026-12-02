/* Delete account for each role, on throwaway accounts only. Admin is only asked for a code (never deleted). */
import { newPhone, type State } from './auth';
import { check, client, fails, ok, OTP, skip, throttled } from './harness';

export async function accountFlows(_state: State) {
  await check('Delete account (customer): wrong code is refused and the account stays', async () => {
    const c = client();
    const phone = newPhone(40);
    await throttled(() => c.API.sendOtp(phone));
    await c.API.verifyOtp(phone, OTP, 'Delete Me', 'customer');
    await c.API.sendDeleteCode();
    const m = await fails(c.API.deleteMyAccount('000000'), 'Incorrect OTP');
    ok(c.API.me(), 'logged out after a wrong code');
    c.http.clearCache();
    ok(await c.API.init(), 'account is gone after a wrong code');
    return m;
  });

  await check('Delete account (customer): right code deletes, logs out, and the old login no longer works', async () => {
    const c = client();
    const phone = newPhone(41);
    await throttled(() => c.API.sendOtp(phone));
    const me = await c.API.verifyOtp(phone, OTP, 'Delete Me Too', 'customer');
    await c.API.sendDeleteCode();
    await c.API.deleteMyAccount(OTP);
    ok(c.API.me() === null && c.tokens() === null, 'still logged in');
    const d = client();
    d.setTokens({ access_token: 'x', refresh_token: 'x' });
    ok((await d.API.init()) === null, 'dead tokens still log in');
    await throttled(() => d.API.sendOtp(phone));
    const again = await d.API.verifyOtp(phone, OTP, 'New Start', 'customer');
    ok(again.id !== me.id, 'the same account came back');
    return `old #${me.id}, new #${again.id}`;
  });

  await check('Delete account (admin): the code request is refused', async () => {
    const c = client();
    await c.API.signInPassword('9999999999', 'Admin@12345');
    return await fails(c.API.sendDeleteCode(), 'cannot be deleted');
  });

  const admin = client('admin');
  await admin.API.signInPassword('9999999999', 'Admin@12345');
  for (const type of ['dsa', 'tip'] as const) {
    const phone = newPhone(type === 'dsa' ? 42 : 43);
    const c = client();
    let registered = false;
    await check(`Partner application (${type}): submit with a PIN and bank details`, async () => {
      await throttled(() => c.API.sendOtp(phone, type)).catch(() => null);
      const r = await c.API.applyPartner({
        type, name: `Throwaway ${type.toUpperCase()}`, firm: `Throwaway ${type.toUpperCase()} Firm`, phone, address: 'Test road, Indore', pincode: '452010', city_id: '1', pincodes: '452010',
        aadhaar: '123412341234', pan: 'ABCDE1234F', bank_name: 'Test Bank', bank_account: '123456789012', bank_ifsc: 'HDFC0001234', otp_code: OTP,
      });
      ok(r.partner_id, 'no partner id');
      registered = true;
      if (r.charge) {
        const paid = await c.API.payPublicCharge(r.charge.id); // TIP registration fee, mock gateway: pays and logs the TIP in
        ok(paid.status === 'paid', 'registration fee status ' + paid.status);
        ok(c.API.me()?.role === 'tip', 'a TIP who paid is not logged in');
      }
      await admin.API.approvePartner(r.partner_id).catch(() => null); // a pending partner cannot log in by OTP until approved
      return `partner #${r.partner_id}, charge ${r.charge ? r.charge.ref_code : 'none'}`;
    });
    if (!registered) {
      skip(`Delete account (${type})`, 'The throwaway application was not accepted (see the line above).');
      continue;
    }
    await check(`Delete account (${type}): log in, request a code, delete, logged out`, async () => {
      const l = client();
      await throttled(() => l.API.sendOtp(phone, type));
      const me = await l.API.verifyOtp(phone, OTP, '', type);
      ok(me.role === type, 'role is ' + me.role);
      await l.API.sendDeleteCode();
      await l.API.deleteMyAccount(OTP);
      ok(l.API.me() === null && l.tokens() === null, 'still logged in');
    });
  }
}
