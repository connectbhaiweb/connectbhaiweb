/* The top-bar search (frontend/src/components/dashboard/search.js). The pages of the role always match by name; the Admin
   also searches leads, DSAs, TIPs, plans and locations through the API (5 results each, searched on the server); the DSA searches
   leads and customers, the TIP leads, installations and tickets, the customer their bookings, complaints and payments. */
import { API } from '../../lib/api';
import type { Role } from '../../lib/api/base';
import { ROLES } from './nav';

export type Hit = { kind: string; title: string; sub: string; tab: string };

const has = (q: string, ...xs: unknown[]) => xs.some((x) => x != null && String(x).toLowerCase().includes(q));
const leadSub = (l: { status: string; pincode: string; area: string | null }) => [l.status.replace('_', '-'), l.pincode, l.area].filter(Boolean).join(' · ');

async function admin(q: string): Promise<Hit[]> {
  const [leads, dsas, tips, plans, locs] = await Promise.all([
    API.pageLeads({ q, limit: 5 }).then((r) => r.items).catch(() => []),
    API.pagePartners({ q, limit: 5, type: 'dsa' }).then((r) => r.items).catch(() => []),
    API.pagePartners({ q, limit: 5, type: 'tip' }).then((r) => r.items).catch(() => []),
    API.adminPlans().catch(() => []),
    API.adminLocations().catch(() => []),
  ]);
  return [
    ...leads.map((l) => ({ kind: 'Lead', title: `${l.name} · ${l.ref_code}`, sub: leadSub(l), tab: 'leads' })),
    ...[...dsas, ...tips].map((p) => ({ kind: p.type.toUpperCase(), title: p.name, sub: `${p.firm || ''} · ${p.status}`, tab: 'partners' })),
    ...plans.filter((p) => has(q, p.name, p.plan_code, p.provider && p.provider.name)).map((p) => ({ kind: 'Plan', title: p.name, sub: `${(p.provider && p.provider.name) || ''} · ₹${p.price_monthly}`, tab: 'plans' })),
    ...locs.filter((l) => has(q, l.pincode, l.area, l.city)).map((l) => ({ kind: 'Location', title: `${l.pincode} · ${l.area}`, sub: l.city, tab: 'locations' })),
  ];
}

async function dsa(q: string): Promise<Hit[]> {
  const leads = await API.pageLeads({ q, limit: 5 }).then((r) => r.items).catch(() => []);
  return leads.map((l) => (l.status === 'installed' ? { kind: 'Customer', title: `${l.name} · ${l.ref_code}`, sub: leadSub(l), tab: 'customers' } : { kind: 'Lead', title: `${l.name} · ${l.ref_code}`, sub: leadSub(l), tab: 'leads' }));
}

async function tip(q: string): Promise<Hit[]> {
  const [leads, bookings, tickets] = await Promise.all([
    API.pageLeads({ q, limit: 5 }).then((r) => r.items).catch(() => []),
    API.pageBookings({ q, limit: 5 }).then((r) => r.items).catch(() => []),
    API.pageTickets({ q, limit: 5 }).then((r) => r.items).catch(() => []),
  ]);
  return [
    ...leads.map((l) => ({ kind: 'Lead', title: `${l.name} · ${l.ref_code}`, sub: leadSub(l), tab: 'leads' })),
    ...bookings.map((b) => ({ kind: 'Installation', title: `${b.lead.name} · ${b.ref_code}`, sub: [b.status, b.lead.pincode].filter(Boolean).join(' · '), tab: 'leads' })),
    ...tickets.map((t) => ({ kind: 'Ticket', title: `${t.ref_code} · ${t.category}`, sub: t.status.replace('_', ' '), tab: 'tickets' })),
  ];
}

async function customer(q: string): Promise<Hit[]> {
  const [leads, tickets, charges] = await Promise.all([API.myLeads().catch(() => []), API.myTickets().catch(() => []), API.myCharges().catch(() => [])]);
  return [
    ...leads.filter((l) => has(q, l.ref_code, l.plan && l.plan.name, l.pincode, l.area)).slice(0, 5).map((l) => ({ kind: 'Booking', title: `${l.plan ? l.plan.name : 'Request'} · ${l.ref_code}`, sub: leadSub(l), tab: 'bookings' })),
    ...tickets.filter((t) => has(q, t.ref_code, t.category, t.description)).slice(0, 5).map((t) => ({ kind: 'Complaint', title: `${t.ref_code} · ${t.category}`, sub: t.status.replace('_', ' '), tab: 'support' })),
    ...charges.filter((c) => has(q, c.ref_code, c.description)).slice(0, 5).map((c) => ({ kind: 'Payment', title: `${c.description} · ${c.ref_code}`, sub: c.status, tab: 'payments' })),
  ];
}

export async function search(role: Role, raw: string): Promise<Hit[]> {
  const q = raw.trim().toLowerCase();
  if (!q) return [];
  const pages = ROLES[role].items.filter((i) => has(q, i.label, i.short, i.tab)).map((i) => ({ kind: 'Page', title: i.label, sub: 'Open page', tab: i.tab }));
  let found: Hit[] = [];
  if (role === 'admin') found = await admin(q).catch(() => []);
  else if (role === 'dsa') found = await dsa(q).catch(() => []);
  else if (role === 'tip') found = await tip(q).catch(() => []);
  else found = await customer(q).catch(() => []);
  return [...found, ...pages].slice(0, 8);
}
