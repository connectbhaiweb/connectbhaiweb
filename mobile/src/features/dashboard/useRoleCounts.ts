/* Live badge numbers for the signed-in role: new leads, pending applications, waiting list, unread chat. The chat number is
   checked every 10 s, the rest every 30 s and when the person comes back (the website's roleCounts.js). */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { API } from '../../lib/api';
import type { Role } from '../../lib/api/base';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';

export type Counts = Record<string, number>;
const unread = async () => {
  try {
    return (await API.myThreads()).reduce((n, t) => n + (Number(t.unread) || 0), 0);
  } catch {
    return 0;
  }
};

async function load(role: Role): Promise<Counts> {
  if (role === 'admin') {
    const [b, chat] = await Promise.all([API.adminBadges().catch(() => ({}) as Record<string, number | null>), unread()]);
    return { leads: Number(b.new_leads) || 0, partners: Number(b.pending_partners) || 0, cities: Number(b.waiting) || 0, chat };
  }
  if (role === 'customer') {
    const [leads, tickets, charges, chat] = await Promise.all([API.myLeads().catch(() => []), API.myTickets().catch(() => []), API.myCharges().catch(() => []), unread()]);
    return {
      bookings: leads.length,
      support: tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
      payments: charges.filter((c) => c.status === 'due' || c.status === 'failed').length,
      chat,
    };
  }
  if (role === 'dsa') {
    const [d, commission, chat] = await Promise.all([API.dashboard({ months: 1 }).catch(() => null), API.pageCommissions({ limit: 1 }).catch(() => null), unread()]);
    const L = (d && d.leads) || ({} as Record<string, number>);
    return { leads: (L.new || 0) + ((L as Record<string, number>).assigned || 0), commission: commission ? commission.total : 0, chat };
  }
  if (role === 'tip') {
    const [d, chat] = await Promise.all([API.dashboard({ months: 1 }).catch(() => null), unread()]);
    const L = ((d && d.leads) || {}) as Record<string, number>;
    const cc = ((d && d.charges_count) || {}) as Record<string, number>;
    return { leads: (L.contacted || 0) + (L.follow_up || 0) + (L.assigned || 0), tickets: Number(d && d.open_tickets) || 0, payments: (cc.pending || 0) + (cc.due || 0) + (cc.failed || 0), chat };
  }
  return { chat: await unread() };
}

export function useRoleCounts(role: Role) {
  const { data, reload } = useLoad(() => load(role), [role]);
  useAutoRefresh(() => reload(true));
  const [chat, setChat] = useState<number | null>(null);
  useEffect(() => {
    const timer = setInterval(async () => {
      if (AppState.currentState === 'active') setChat(await unread());
    }, 10000);
    return () => clearInterval(timer);
  }, [role]);
  const counts: Counts = chat === null ? data || {} : { ...(data || {}), chat };
  return { counts, reload };
}
