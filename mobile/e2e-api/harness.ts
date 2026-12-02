/* Live API check: the app's own data layer (src/lib/api) against a running local backend.
   Run:  node ../backend/node_modules/ts-node/dist/bin.js -T -O '{"module":"commonjs","moduleResolution":"node"}' e2e-api/run.ts
   Needs the backend on API_URL (default http://localhost:4000/api/v1) with OTP_DEV_CODE=123456 and the seeded data.
   Every account it creates uses a phone from the 97770xxxxx range and is deleted or left as a throwaway. */
import { createHttp, type Tokens } from '../src/lib/api/http';
import { createRest } from '../src/lib/api/rest';

export const API_URL = process.env.API_URL || 'http://localhost:4000/api/v1';
export const OTP = '123456';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The server throttles OTP calls per minute. Run a call; on "Too many attempts" wait out the minute once and retry. */
export async function throttled<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!/too many attempts/i.test((e as Error).message)) throw e;
    console.log('  (server throttle: waiting 65 s)');
    await wait(65000);
    return fn();
  }
}

export function client(label = 'client') {
  let saved: Tokens | null = null;
  const log: string[] = [];
  const http = createHttp({
    baseUrl: API_URL,
    store: { load: async () => saved, save: async (t) => void (saved = t) },
    fetcher: (async (url: string, init: RequestInit) => {
      const r = await fetch(url, init);
      log.push(`${init.method} ${String(url).replace(API_URL, '')} ${r.status}`);
      return r;
    }) as typeof fetch,
  });
  const kv = new Map<string, string>();
  const API = createRest({
    http,
    checkout: async () => {
      throw new Error('Razorpay window is not available in this script');
    },
    storage: { getItem: async (k) => kv.get(k) ?? null, setItem: async (k, v) => void kv.set(k, v) },
    filePart: (f) => 'file:' + f.name,
    wait: async () => {},
  });
  return { API, http, label, log, tokens: () => saved, setTokens: (t: Tokens | null) => (saved = t), kv };
}
export type Client = ReturnType<typeof client>;

export type Row = { flow: string; result: 'PASS' | 'FAIL' | 'NOT TESTED'; note: string };
export const rows: Row[] = [];

/** Runs one check. A thrown error is a FAIL with its message; `skip` marks it NOT TESTED with the reason. */
export async function check(flow: string, fn: () => Promise<string | void>) {
  try {
    const note = (await throttled(fn)) || ''; // a throttled run is repeated once after the server's minute
    rows.push({ flow, result: 'PASS', note });
    console.log(`PASS  ${flow}${note ? '  | ' + note : ''}`);
  } catch (e) {
    const note = (e as Error).message;
    rows.push({ flow, result: 'FAIL', note });
    console.log(`FAIL  ${flow}  | ${note}`);
  }
}
export function skip(flow: string, reason: string) {
  rows.push({ flow, result: 'NOT TESTED', note: reason });
  console.log(`SKIP  ${flow}  | ${reason}`);
}
export const ok = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};
/** the call must fail, and the message must contain `text` */
export async function fails(p: Promise<unknown>, text: string) {
  try {
    await p;
  } catch (e) {
    const m = (e as Error).message;
    if (!m.toLowerCase().includes(text.toLowerCase())) throw new Error(`failed with "${m}", expected "${text}"`);
    return m;
  }
  throw new Error(`expected a failure containing "${text}", but it succeeded`);
}
