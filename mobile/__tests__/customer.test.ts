import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { leadChip, leadProduct, rxInfo, STEP_OF, steps, fWhen, fmtPhone, planPrice, planTitle } from '../src/features/customer/format';
import { ROLES } from '../src/features/dashboard/nav';

const web = readFileSync(join(__dirname, '..', '..', 'frontend', 'src', 'components', 'customer', 'format.js'), 'utf8');

test('the customer tabs are the website tabs, in order', () => {
  expect(ROLES.customer.items.map((i) => i.tab)).toEqual(['bookings', 'support', 'devices', 'payments', 'chat']);
});

test('the tracker has 5 steps with the SIM and OTT wording, and every status has a step', () => {
  expect(steps('broadband').map((s) => s[1])).toEqual(['Requested', 'Assigned', 'Contacted', 'Booked', 'Installed']);
  expect(steps('sim')[3][1]).toBe('KYC & delivery');
  expect(steps('ott')[4][1]).toBe('Activated');
  expect(Object.keys(STEP_OF).sort()).toEqual(['assigned', 'booked', 'contacted', 'follow_up', 'installed', 'new']);
});

test('status chips use the website words', () => {
  for (const words of ['Request received', 'Agent assigned', 'Agent in touch', 'Follow-up planned', 'Installation in progress', 'Activation in progress']) expect(web).toContain(words);
  expect(leadChip('installed', 'broadband')).toEqual(['Installed', 'green']);
  expect(leadChip('booked', 'sim')).toEqual(['Activation in progress', 'blue']);
  expect(leadChip('lost', 'broadband')[1]).toBe('red');
});

test('signal quality: -25 dBm or better is good', () => {
  expect(rxInfo(-24)?.[0]).toBe('Good');
  expect(rxInfo(-26)?.[0]).toBe('Weak');
  expect(rxInfo(-30)?.[0]).toBe('Bad');
  expect(rxInfo(null)).toBeNull();
});

test('plan, phone and date helpers', () => {
  expect(planTitle(null)).toBe('No plan chosen yet');
  expect(planPrice(null)).toBe('We will call you with plans');
  expect(fmtPhone('9876543210')).toBe('+91 98765 43210');
  expect(fWhen('')).toBe('');
  expect(leadProduct({ plan: null })).toBe('broadband');
});
