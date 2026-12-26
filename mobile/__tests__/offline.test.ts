/* Offline screen and session start. The screens are React components (no component renderer is installed), so these
   tests read the source for the rules that matter and run the data layer for the behaviour. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createHttp } from '../src/lib/api/http';
import { apiUser, fakeApi, reply } from '../test-utils/fakeApi';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', 'src', ...p), 'utf8');
const session = read('lib', 'session.tsx');

test('only a definite "no network" shows the offline screen (unknown reachability does not)', () => {
  expect(session).toContain('state.isConnected === false');
  expect(session).not.toMatch(/isInternetReachable\s*===?\s*false/);
  expect(session).not.toMatch(/setOffline\(!state\.isConnected\)/);
});

test('Try again re-checks the network and restarts only when a network is back', () => {
  const retry = session.slice(session.indexOf('const retry'), session.indexOf('const signOut'));
  expect(retry).toContain('NetInfo.refresh()');
  expect(retry).toMatch(/if \(state\.isConnected !== false\)/);
  expect(retry).toContain('http.clearCache()');
  expect(retry).toContain('await start()');
});

test('the app is always marked ready, even when the start fails', () => {
  const start = session.slice(session.indexOf('const start'), session.indexOf('useEffect(() => {'));
  expect(start).toMatch(/finally\s*\{[\s\S]*setReady\(true\)/);
});

test('the layout puts the offline cover over the app and the screen text is translated', () => {
  expect(read('app', '_layout.tsx')).toMatch(/offline \? \(/);
  const chrome = read('ui', 'chrome.tsx');
  expect(chrome).toContain('You are offline');
  expect(chrome).toContain('Check your internet connection and try again.');
});

test('offline at start keeps the saved login, and Try again after reconnecting signs the person back in', async () => {
  let online = false;
  const s = fakeApi(() => {
    if (!online) throw new Error('Network request failed');
    return apiUser('tip');
  });
  s.put({ access_token: 'a', refresh_token: 'r' });
  expect(await s.API.init()).toBeNull();
  expect(s.saved()).not.toBeNull();
  online = true;
  s.http.clearCache();
  expect(await s.API.init()).toMatchObject({ role: 'tip' });
});

test('a server that is up but returns an error at start does not log the person out', async () => {
  for (const status of [500, 502, 503, 504]) {
    const s = fakeApi(() => reply(status, { message: 'Bad gateway' }));
    s.put({ access_token: 'a', refresh_token: 'r' });
    await s.API.init();
    expect(s.saved()).toEqual({ access_token: 'a', refresh_token: 'r' });
  }
});

test('a failed read is not remembered: the next try asks the server again', async () => {
  let down = true;
  const s = fakeApi(() => {
    if (down) throw new Error('offline');
    return { ok: 1 };
  });
  await expect(s.http.get('/cities')).rejects.toThrow('Cannot reach the server. Check your internet connection and try again.');
  down = false;
  await expect(s.http.get('/cities')).resolves.toEqual({ ok: 1 });
});

test('a request that times out is cancelled and reports the network message', async () => {
  jest.useFakeTimers();
  try {
    const http = createHttp({
      baseUrl: 'http://api',
      store: { load: async () => null, save: async () => {} },
      fetcher: ((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch,
    });
    const pending = http.get('/cities').catch((e: Error) => e.message);
    await jest.advanceTimersByTimeAsync(30001);
    expect(await pending).toBe('Cannot reach the server. Check your internet connection and try again.');
  } finally {
    jest.useRealTimers();
  }
});
