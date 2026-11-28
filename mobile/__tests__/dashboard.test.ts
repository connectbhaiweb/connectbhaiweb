import { activeTab, badgeText, FEES, ROLES } from '../src/features/dashboard/nav';

/* The dashboard tabs must match the website's nav.js (same ids, same order), because the server and the web links use them. */
test('admin has the 17 tabs of the website, in order', () => {
  expect(ROLES.admin.items.map((i) => i.tab)).toEqual([
    'overview', 'careplan', 'leads', 'customers', 'partners', 'team', 'providers', 'plans', 'locations', 'cities', 'billing', 'commissions', 'payments', 'chat', 'messages', 'reports', 'settings',
  ]);
});

test('a TIP pays Connect Bhai, a DSA pays nothing, and a TIP has no Plans tab', () => {
  expect(FEES.tip).toEqual(['payments', 'Payments to Connect Bhai']);
  expect(FEES.dsa).toBeUndefined();
  expect(ROLES.tip.items.some((i) => i.tab === 'plans')).toBe(false);
});

test('installs and customers of a TIP open under Leads', () => {
  expect(activeTab('tip', 'bookings')).toBe('leads');
  expect(activeTab('tip', 'customers')).toBe('leads');
  expect(activeTab('admin')).toBe('overview');
  expect(activeTab('customer', 'support')).toBe('support');
});

test('badge wording', () => {
  expect(badgeText('new', 3)).toBe('3 new');
  expect(badgeText('pending', 2)).toBe('2 pending');
  expect(badgeText('due', 1)).toBe('1 due');
  expect(badgeText('plain', 7)).toBe('7');
});
