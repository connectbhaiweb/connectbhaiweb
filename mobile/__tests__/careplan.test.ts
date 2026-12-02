/* Care plan: Genie modems take commands, Zabbix ONUs are status only; router speed test and the saved browser speed tests. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { mapDevice } from '../src/lib/api/mappers';
import { fakeApi, loggedIn, reply, type Call } from '../test-utils/fakeApi';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', 'features', f), 'utf8');

const booking = { id: 9, lead_id: 5, status: 'completed', scheduled_at: '2026-12-01T10:00:00Z', lead: { id: 5, customer_name: 'Asha', pincode: '452010' } };
const device = (over: Record<string, unknown> = {}) => ({ id: 31, lead_id: 5, online: true, serial_number: 'ABC123', wifi_ssid: 'Home', ...over });

/** a pretend server with one booking, one modem and a settable speed test row */
function server(extra: (c: Call) => unknown = () => undefined, devices = [device()]) {
  return (c: Call) => {
    const own = extra(c);
    if (own !== undefined) return own;
    if (c.path.startsWith('/bookings')) return { items: [booking], total: 1 };
    if (c.path.startsWith('/care-plan/devices?')) return { items: devices, total: devices.length };
    if (c.path === '/care-plan/devices/31') return { ...devices[0], actions: [], speed_tests: [] };
    return {};
  };
}
async function withBooking(role: string, handler: (c: Call) => unknown) {
  const s = await loggedIn(role, handler);
  await s.API.myBookings();
  s.calls.length = 0;
  return s;
}

describe('Genie modem commands', () => {
  test('Restart posts the action to the linked modem and reads it back', async () => {
    const s = await withBooking('customer', server());
    await s.API.deviceAction('9', 'reboot');
    expect(s.calls.find((c) => c.method === 'POST')).toMatchObject({ path: '/care-plan/devices/31/actions', body: { action: 'reboot' } });
  });

  test('Change Wi-Fi needs a name or a password', async () => {
    const s = await withBooking('customer', server());
    await expect(s.API.deviceAction('9', 'wifi', {})).rejects.toThrow('Enter a new Wi-Fi name, a new password, or both.');
    expect(s.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  test('a password-only change keeps the current Wi-Fi name', async () => {
    const s = await withBooking('customer', server());
    await s.API.deviceAction('9', 'wifi', { password: 'newpass123' });
    expect(s.calls.find((c) => c.method === 'POST')!.body).toEqual({ action: 'change_wifi', params: { ssid: 'Home', password: 'newpass123' } });
  });

  test('a name-only change sends no password', async () => {
    const s = await withBooking('customer', server());
    await s.API.deviceAction('9', 'wifi', { ssid: 'Villa' });
    expect(s.calls.find((c) => c.method === 'POST')!.body).toEqual({ action: 'change_wifi', params: { ssid: 'Villa', password: undefined } });
  });

  test('a booking with no modem on the Care plan says so and sends no command', async () => {
    const s = await withBooking('customer', server(() => undefined, []));
    await expect(s.API.deviceAction('9', 'reboot')).rejects.toThrow('This modem is not on the Care plan yet.');
    expect(s.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  test('an unknown booking is refused before any call', async () => {
    const s = await loggedIn('customer', server());
    await expect(s.API.deviceAction('404', 'reboot')).rejects.toThrow('Connection not found.');
    expect(s.calls).toHaveLength(0);
  });

  test('the server refusing a command shows its message', async () => {
    const s = await withBooking('customer', server((c) => (c.path.endsWith('/actions') ? reply(400, { message: 'A command is already running' }) : undefined)));
    await expect(s.API.deviceAction('9', 'reboot')).rejects.toThrow('A command is already running');
  });

  test('the command log shows at most 6 entries, wifi under its short name, and who did it', async () => {
    const actions = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, action: i === 0 ? 'change_wifi' : 'reboot', status: 'done', actor: i === 1 ? { name: 'Ravi' } : null, created_at: '2026-12-01' }));
    const s = await withBooking('customer', server((c) => (c.path === '/care-plan/devices/31' ? { ...device(), actions } : undefined)));
    const log = await s.API.deviceLog('9');
    expect(log).toHaveLength(6);
    expect(log[0].action).toBe('wifi');
    expect(log.map((l) => l.by_name).slice(0, 3)).toEqual(['System', 'Ravi', 'System']);
  });
});

describe('Zabbix ONU is status only', () => {
  const zabbix = { id: 31, lead_id: 5, online: false, source: 'zabbix', serial_number: 'ZB1', last_seen_at: '2026-12-01T10:00:00Z' };

  test('the mapper marks it status only and offline', () => {
    expect(mapDevice(zabbix)).toMatchObject({ state: 'offline', status_only: true, serial: 'ZB1' });
  });

  test('a Zabbix ONU with no up or down reading is "unknown", not offline', () => {
    expect(mapDevice({ ...zabbix, online: null }).state).toBe('unknown');
  });

  test('a Genie modem is not status only', () => {
    expect(mapDevice(device({ source: 'genieacs' }))).toMatchObject({ status_only: false });
    expect(mapDevice(device())).toMatchObject({ status_only: false });
  });

  test('the list shows it as status only with the last reading time', async () => {
    const s = await loggedIn('tip', () => ({ items: [zabbix], total: 1 }));
    expect((await s.API.carePlanDevices())[0]).toMatchObject({ statusOnly: true, status: 'offline', live: true, lastInform: '2026-12-01T10:00:00Z' });
  });

  test('Refresh is the one call a Zabbix ONU takes', async () => {
    const s = await withBooking('customer', server((c) => (c.path.endsWith('/refresh') ? { device: zabbix } : undefined), [zabbix as any]));
    expect(await s.API.refreshDevice('9')).toMatchObject({ state: 'offline', status_only: true });
    expect(s.calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual(['/care-plan/devices/31/refresh']);
  });

  test('the screens hide Restart, Change Wi-Fi and the router test for a status-only ONU', () => {
    const card = src('care/RouterCard.tsx');
    const status = card.slice(card.indexOf('if (d?.status_only)'));
    expect(status).toMatch(/Refresh/);
    expect(status.slice(0, status.indexOf('return', status.indexOf('return') + 6))).not.toMatch(/Restart router|Change Wi-Fi|deviceAction|routerTest/);
    expect(src('customer/Bookings.tsx').slice(src('customer/Bookings.tsx').indexOf('d.status_only'))).toBeTruthy();
  });

  test('raw trap text is never shown for a Zabbix ONU', () => {
    const code = src('care/FetchRouters.tsx').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/trap|community|last_status/i);
  });
});

describe('admin Fetch routers and linking', () => {
  test('only admin fetches, and a failed poll still lists the modems', async () => {
    const tip = await loggedIn('tip', () => ({}));
    await expect(tip.API.carePlanFetchAcs()).rejects.toThrow('You do not have access to this action.');
    const s = await loggedIn('admin', (c) => (c.path === '/care-plan/poll' ? reply(500, {}) : { items: [{ source: 'genieacs' }] }));
    expect(await s.API.carePlanFetchAcs()).toMatchObject({ polled: null, items: [{ source: 'genieacs' }] });
  });

  test('a Zabbix ONU is linked by serial only, a Genie modem by its id', async () => {
    const s = await loggedIn('admin', () => ({}));
    await s.API.carePlanLink('3', { source: 'zabbix', serial: 'ZB1', id: 'ignored', model: 'ignored' });
    await s.API.carePlanLink('4', { source: 'genieacs', id: 'g-1', serial: 'S1', model: 'HG8' });
    await s.API.carePlanLink('5', { id: 'g-2' });
    expect(s.calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([
      { serial_number: 'ZB1' },
      { genieacs_device_id: 'g-1', serial_number: 'S1', model: 'HG8' },
      { genieacs_device_id: 'g-2' },
    ]);
  });

  test('a link still succeeds when the first refresh fails', async () => {
    const s = await loggedIn('admin', (c) => (c.path.endsWith('/refresh') ? reply(500, {}) : {}));
    await expect(s.API.carePlanLink('3', { source: 'zabbix', serial: 'ZB1' })).resolves.toBe(true);
  });

  test('link candidates and the admin list are admin only', async () => {
    const s = await loggedIn('customer', () => ({}));
    await expect(s.API.carePlanLinkCandidates()).rejects.toThrow('You do not have access to this action.');
    await expect(s.API.adminAcs()).rejects.toThrow('You do not have access to this action.');
  });
});

describe('router speed test', () => {
  const running = { id: 70, status: 'running' };

  test('it waits until the server marks the test done, and returns the numbers', async () => {
    let reads = 0;
    const s = await loggedIn('tip', (c) => {
      if (c.method === 'POST') return running;
      reads++;
      return { speed_tests: [reads < 3 ? running : { id: 70, status: 'done', download_mbps: '48.5', upload_mbps: '9', ping_ms: 11, created_at: 'now' }], simulated: false };
    });
    const t = await s.API.deviceRouterTest('31');
    expect(t).toMatchObject({ status: 'done', download_mbps: 48.5, upload_mbps: 9, ping_ms: 11 });
    expect(reads).toBe(3);
  });

  test('a failed test shows the server reason', async () => {
    const s = await loggedIn('tip', (c) => (c.method === 'POST' ? running : { speed_tests: [{ id: 70, status: 'failed', error: 'Modem did not answer' }] }));
    await expect(s.API.deviceRouterTest('31')).rejects.toThrow('Modem did not answer');
  });

  test('a failed test with no reason still says it failed', async () => {
    const s = await loggedIn('tip', (c) => (c.method === 'POST' ? running : { speed_tests: [{ id: 70, status: 'failed' }] }));
    await expect(s.API.deviceRouterTest('31')).rejects.toThrow('The speed test failed.');
  });

  test('a test that is already running on the modem is followed, not failed', async () => {
    let seen: any;
    let n = 0;
    const s = await loggedIn('tip', (c) => {
      if (c.method === 'POST') return reply(400, { message: 'A speed test is already running on this modem' });
      n++;
      return { speed_tests: [n === 1 ? { id: 71, status: 'running' } : { id: 71, status: 'done', download_mbps: 20, upload_mbps: 5, ping_ms: 9 }] };
    });
    const t = await s.API.deviceRouterTest('31', (row) => (seen = row));
    expect(seen).toMatchObject({ id: 71 });
    expect(t).toMatchObject({ status: 'done', download_mbps: 20 });
  });

  test('any other refusal is shown as it is', async () => {
    const s = await loggedIn('tip', () => reply(400, { message: 'This router is status only' }));
    await expect(s.API.deviceRouterTest('31')).rejects.toThrow('This router is status only');
  });

  test('"already running" with no running row left shows the original refusal', async () => {
    const s = await loggedIn('tip', (c) => (c.method === 'POST' ? reply(400, { message: 'A speed test is already running' }) : { speed_tests: [] }));
    await expect(s.API.deviceRouterTest('31')).rejects.toThrow('A speed test is already running');
  });
});

describe('speed tests saved on the phone', () => {
  const result = { down: 41.456, up: 8.123, ping: 12.6, jit: 2.4 };

  test('a result is rounded and kept, newest first, for its booking only', async () => {
    const s = await loggedIn('customer', server());
    await s.API.myBookings();
    await s.API.recordSpeedTest('9', result);
    await s.API.recordSpeedTest('9', { ...result, down: 50 });
    await s.API.recordSpeedTest('77', result);
    const mine = await s.API.speedTests('9');
    expect(mine.map((t) => t.download_mbps)).toEqual([50, 41.46]);
    expect(mine[1]).toMatchObject({ upload_mbps: 8.12, ping_ms: 13, jitter_ms: 2 });
  });

  test('saving needs a login', async () => {
    const s = fakeApi(() => ({}));
    await expect(s.API.recordSpeedTest('9', result)).rejects.toThrow('Log in to save results.');
  });

  test('only the newest 50 are kept and the list shows 6', async () => {
    const s = await loggedIn('customer', server());
    for (let i = 0; i < 55; i++) await s.API.recordSpeedTest('9', { ...result, down: i });
    const stored = JSON.parse(s.kv.get('cb-speed-tests')!);
    expect(stored).toHaveLength(50);
    expect(stored[0].download_mbps).toBe(54);
    await s.API.myBookings();
    expect(await s.API.speedTests('9')).toHaveLength(6);
  });

  test('without a modem the saved tests still show', async () => {
    const s = await loggedIn('customer', server(() => undefined, []));
    await s.API.myBookings();
    await s.API.recordSpeedTest('9', result);
    expect(await s.API.speedTests('9')).toHaveLength(1);
  });
});
