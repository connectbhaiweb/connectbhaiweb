import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROLES } from '../src/features/dashboard/nav';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', 'features', 'tip', f), 'utf8');

test('the TIP tabs are the website tabs without Plans', () => {
  expect(ROLES.tip.items.map((i) => i.tab)).toEqual(['home', 'careplan', 'leads', 'payments', 'tickets', 'chat']);
});

test('the plan upload card and the Plans tab are not in the app', () => {
  const all = ['Home.tsx', 'Leads.tsx', 'Payments.tsx', 'Tickets.tsx', 'TipDashboard.tsx'].map(src).join('\n');
  expect(all).not.toMatch(/plan-import|Upload plan sheet|tipPlans|plan-template/);
  expect(src('TipDashboard.tsx')).not.toMatch(/tab === 'plans'/);
});

test('a TIP only installs: no assigning a DSA or a TIP from its lead list', () => {
  const s = src('Leads.tsx');
  expect(s).not.toMatch(/openAssign|Assign TIP|Assign DSA/);
  expect(s).toMatch(/openInstall/);
  expect(s).toMatch(/status === 'booked' && l\.booking/);
});

test('Mark paid asks for an optional reference and calls the offline payment API', () => {
  const s = src('MarkPaid.tsx');
  expect(s).toContain('Reference (optional)');
  expect(s).toContain('markLeadPaid');
});

test('an inactive TIP sees the activation card with the registration fee on every tab but Payments and Chat', () => {
  const s = src('TipDashboard.tsx');
  expect(s.indexOf("tab === 'payments'")).toBeLessThan(s.indexOf("p.status !== 'active'"));
  expect(s.indexOf("tab === 'chat'")).toBeLessThan(s.indexOf("p.status !== 'active'"));
  expect(src('Payments.tsx')).toContain("c.kind === 'registration_fee'");
});
