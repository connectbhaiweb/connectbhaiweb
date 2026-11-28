/* The tabs of the four dashboards, in the website's order (frontend/src/components/dashboard/nav.js). Phone view: the
   first 4 go in the bottom bar and "More" opens the rest. `badge` says how the live count is shown. */
import type { Role } from '../../lib/api/base';

export type BadgeKind = 'new' | 'pending' | 'due' | 'plain' | 'dot-white' | 'dot-red' | 'dot-blue';
export type DashTab = { tab: string; label: string; short?: string; badge?: BadgeKind; also?: string[] };

export const ROLES: Record<Role, { title: string; items: DashTab[] }> = {
  customer: {
    title: 'Customer',
    items: [
      { tab: 'bookings', label: 'Bookings', badge: 'dot-white' },
      { tab: 'support', label: 'Complaints & requests', short: 'Support', badge: 'dot-red' },
      { tab: 'devices', label: 'Care plan' },
      { tab: 'payments', label: 'Payments', badge: 'due' },
      { tab: 'chat', label: 'Chat', badge: 'dot-blue' },
    ],
  },
  dsa: {
    title: 'DSA',
    items: [
      { tab: 'home', label: 'Home' },
      { tab: 'careplan', label: 'Care plan' },
      { tab: 'leads', label: 'Leads', badge: 'new' },
      { tab: 'installs', label: 'Installs' },
      { tab: 'customers', label: 'My customers' },
      { tab: 'commission', label: 'Commission' },
      { tab: 'tickets', label: 'Tickets' },
      { tab: 'chat', label: 'Chat', badge: 'dot-blue' },
    ],
  },
  tip: {
    title: 'TIP',
    items: [
      { tab: 'home', label: 'Home' },
      { tab: 'careplan', label: 'Care plan' },
      { tab: 'leads', label: 'Leads', badge: 'new', also: ['bookings', 'customers'] },
      { tab: 'payments', label: 'Payments' },
      { tab: 'tickets', label: 'Tickets' },
      { tab: 'chat', label: 'Chat', badge: 'dot-blue' },
    ],
  },
  admin: {
    title: 'Administrator',
    items: [
      { tab: 'overview', label: 'Overview' },
      { tab: 'careplan', label: 'Care plan' },
      { tab: 'leads', label: 'Leads', badge: 'new' },
      { tab: 'customers', label: 'Customers' },
      { tab: 'partners', label: 'DSA & TIP', badge: 'pending' },
      { tab: 'team', label: 'Team & logins' },
      { tab: 'providers', label: 'Providers' },
      { tab: 'plans', label: 'Plans' },
      { tab: 'locations', label: 'Locations' },
      { tab: 'cities', label: 'Cities & waiting list', short: 'Cities', badge: 'plain' },
      { tab: 'billing', label: 'Billing & fees', short: 'Billing' },
      { tab: 'commissions', label: 'DSA payouts', short: 'Payouts' },
      { tab: 'payments', label: 'Payout history', short: 'History' },
      { tab: 'chat', label: 'Chat', badge: 'dot-blue' },
      { tab: 'messages', label: 'WhatsApp log', short: 'WhatsApp' },
      { tab: 'reports', label: 'Reports' },
      { tab: 'settings', label: 'Settings' },
    ],
  },
};

/** A TIP pays Connect Bhai (registration and install fees); a DSA pays nothing. */
export const FEES: Partial<Record<Role, [string, string]>> = { tip: ['payments', 'Payments to Connect Bhai'] };

/** The sidebar item that is active for a tab (fee pages sit under Leads). */
export const activeTab = (role: Role, tab?: string | null) => {
  const items = ROLES[role].items;
  const t = tab || items[0].tab;
  return (items.find((i) => i.tab === t || (i.also || []).includes(t)) || { tab: t }).tab;
};

export const badgeText = (kind: BadgeKind | undefined, n: number) =>
  kind === 'new' ? `${n} new` : kind === 'pending' ? `${n} pending` : kind === 'due' ? `${n} due` : String(n);
