/* Hindi / English: every plain English text the app shows has a Hindi entry (website lists or the app-only list),
   and the saved language is read and written under the website's key. The scan reads the source: JSX text and the
   string props the screens translate. Brand and technical words that stay in English on the website are listed. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { APP_HINDI } from '../src/i18n/appHindi';
import { EXACT, PATTERNS } from '../src/i18n/generated/hi';
import { compile, translate } from '../src/i18n/translate';

const dict = compile({ ...APP_HINDI, ...EXACT }, PATTERNS);
const root = join(__dirname, '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === 'generated' || n === 'content' ? [] : files(p)) : /\.tsx$/.test(n) ? [p] : [];
  });

/* words that are the same in Hindi on the website, or code that only looks like text to the scan */
const SAME_IN_HINDI = new Set(['WhatsApp', 'SSID', 'ACS', 'Genie', 'Mbps', 'Promise', 'www.connectbhai.com']);
const looksLikeCode = (s: string) => /[=()[\]]|Promise|Record</.test(s);

const PROPS = /\b(?:label|title|placeholder|hint|subtitle|eyebrow|text|message|cta|heading|empty)=(?:"([^"{}]+)"|'([^'{}]+)')/g;
const JSX_TEXT = />\s*([A-Z][A-Za-z][^<>{}\n]{2,})\s*</g;
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function shown(source: string) {
  const found = new Set<string>();
  for (const m of source.matchAll(PROPS)) found.add(decode((m[1] || m[2]).trim()));
  for (const m of source.matchAll(JSX_TEXT)) found.add(decode(m[1].trim()));
  return [...found].filter((s) => /[A-Za-z]{3}/.test(s) && !SAME_IN_HINDI.has(s) && !looksLikeCode(s));
}

test('no app text is missing its Hindi', () => {
  const missing: string[] = [];
  for (const f of files(root)) {
    for (const s of shown(readFileSync(f, 'utf8'))) {
      let miss = false;
      translate(dict, s, () => (miss = true));
      if (miss) missing.push(`${f.replace(root, 'src')}: ${s}`);
    }
  }
  expect(missing).toEqual([]);
});

test('the scan itself finds texts (so an empty result means covered, not unread)', () => {
  const all = files(root).flatMap((f) => shown(readFileSync(f, 'utf8')));
  expect(all.length).toBeGreaterThan(300);
});

test('texts built from a variable still match a Hindi pattern', () => {
  for (const text of ['Log in as customer to open this page', 'Log in as administrator to open this page']) {
    let miss = false;
    translate(dict, text, () => (miss = true));
    expect(miss).toBe(false);
  }
});

test('every app-only Hindi entry has a value', () => {
  expect(Object.entries(APP_HINDI).filter(([, hi]) => !hi.trim())).toEqual([]);
});

test('the language is saved under the website key and only "hi" switches it', () => {
  const src = readFileSync(join(root, 'i18n', 'LanguageProvider.tsx'), 'utf8');
  expect(src).toContain("const KEY = 'cb-lang'");
  expect(src).toMatch(/saved === 'hi'/);
  expect(src).toMatch(/AsyncStorage\.setItem\(KEY, next\)/);
  expect(src).toMatch(/\.catch\(\(\) => \{\}\)/); // storage failure never breaks the switch
});

test('Hindi is applied to translated text only: names, numbers and codes stay as they are', () => {
  expect(translate(dict, 'Asha Verma')).toBeDefined();
  expect(translate(dict, '9000000042')).toBe('9000000042');
  expect(translate(dict, '₹590')).toBe('₹590');
  expect(translate(dict, '')).toBe('');
});
