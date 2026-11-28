/* Display helpers for the Customer dashboard (frontend/src/components/customer/format.js). */
import { inr, productOf } from '../../lib/api/base';
import type { Plan } from '../../lib/api/types';

const D = (d: string | Date) => (d instanceof Date ? d : new Date(d));
export const fDay = (d: string | Date) => D(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const fDate = (d?: string | null) => (d ? `${fDay(d)}, ${D(d).getFullYear()}` : '—');
const fTime = (d: string | Date) => D(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase().replace(/\s+/g, ' ');
export const fDayTime = (d?: string | null) => (d ? `${fDay(d)}, ${fTime(d)}` : '');

/** "tomorrow" / "today" / "25 Oct" for a YYYY-MM-DD date. */
export function fWhen(iso?: string | null) {
  if (!iso) return '';
  const day = new Date(iso.slice(0, 10) + 'T00:00:00');
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - t.getTime()) / 864e5);
  return diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : fDay(day);
}

export const planTitle = (p: Plan | null) => (p ? [p.provider && p.provider.name, p.name, p.speed_mbps ? p.speed_mbps + ' Mbps' : ''].filter(Boolean).join(' ') : 'No plan chosen yet');
export const planPrice = (p: Plan | null) => (p ? `${inr(p.price_monthly)}${p.category === 'sim_prepaid' ? '' : '/month'} + GST` : 'We will call you with plans');

const SIMPLE = ['sim', 'ott'];
export const leadProduct = (l: { product?: string; plan: Plan | null }) => l.product || productOf(l.plan && l.plan.category);

/** The 5 tracker steps, with the SIM and OTT wording. */
export const steps = (product: string): [string, string][] => [
  ['new', 'Requested'], ['assigned', 'Assigned'], ['contacted', 'Contacted'],
  ['booked', SIMPLE.includes(product) ? (product === 'sim' ? 'KYC & delivery' : 'Confirming') : 'Booked'],
  ['installed', SIMPLE.includes(product) ? 'Activated' : 'Installed'],
];
export const STEP_OF: Record<string, number> = { new: 0, assigned: 1, contacted: 2, follow_up: 2, booked: 3, installed: 4 };

export type ChipTone = 'blue' | 'amber' | 'green' | 'red';
/** The status chip of a request: its words and colour. */
export function leadChip(status: string, product: string): [string, ChipTone] {
  const simple = SIMPLE.includes(product);
  const map: Record<string, [string, ChipTone]> = {
    new: ['Request received', 'blue'], assigned: ['Agent assigned', 'blue'], contacted: ['Agent in touch', 'blue'], follow_up: ['Follow-up planned', 'amber'],
    booked: [simple ? 'Activation in progress' : 'Installation in progress', 'blue'], installed: [simple ? 'Activated' : 'Installed', 'green'], lost: ['Lost', 'red'],
  };
  return map[status] || [status, 'blue'];
}
export const fmtPhone = (p?: string | null) => (p ? '+91 ' + String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');
export const cityOf = (pin?: string | null) => (/^452/.test(String(pin || '')) ? 'Indore' : '');

/** Signal quality of a fiber reading: label, bars (of 4), colour. */
export const rxInfo = (v: number | null): [string, number, string] | null => (v == null ? null : v >= -25 ? ['Good', 4, '#16A34A'] : v >= -27 ? ['Weak', 2, '#D97706'] : ['Bad', 1, '#DC2626']);
