import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROLES } from '../src/features/dashboard/nav';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', 'features', 'dsa', f), 'utf8');

test('the DSA tabs are the website tabs, in order', () => {
  expect(ROLES.dsa.items.map((i) => i.tab)).toEqual(['home', 'careplan', 'leads', 'installs', 'customers', 'commission', 'tickets', 'chat']);
});

test('a DSA never installs, never activates SIM / OTT and never pays', () => {
  const all = src('Leads.tsx') + src('Lists.tsx') + src('Home.tsx') + src('DsaDashboard.tsx');
  expect(all).not.toMatch(/openInstall|activate-sim|dsaActivateSim|payCharge|customerPay|openPay/);
  expect(src('Leads.tsx')).toMatch(/status === 'booked'/); // Assign / Change TIP only for a booked lead
  expect(src('Leads.tsx')).not.toMatch(/Reassign DSA|Assign DSA/);
});

test('Add lead asks for name, mobile, PIN and consent like the website', () => {
  const s = src('Leads.tsx');
  for (const text of ["Enter the customer's name.", 'Enter a valid 10-digit mobile number.', 'Enter a valid 6-digit PIN code.', 'Customer consent is required.']) expect(s).toContain(text);
});
