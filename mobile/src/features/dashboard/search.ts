/* The top-bar search (frontend/src/components/dashboard/search.js). The pages of the role always match by name; the Admin
   also searches leads, DSAs, TIPs, plans and locations through the API (5 results each, searched on the server). */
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

export async function search(role: Role, raw: string): Promise<Hit[]> {
  const q = raw.trim().toLowerCase();
  if (!q) return [];
  const pages = ROLES[role].items.filter((i) => has(q, i.label, i.short, i.tab)).map((i) => ({ kind: 'Page', title: i.label, sub: 'Open page', tab: i.tab }));
  let found: Hit[] = [];
  if (role === 'admin') found = await admin(q).catch(() => []);
  return [...found, ...pages].slice(0, 8);
}
