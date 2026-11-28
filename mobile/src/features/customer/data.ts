/* What the Customer dashboard loads (frontend/src/components/customer/CustomerDashboard.jsx, loadCustomer). */
import { API } from '../../lib/api';
import type { Charge, FullBooking, Lead, LeadEvent, SpeedRecord } from '../../lib/api/types';

export type Ticket = Awaited<ReturnType<typeof API.myTickets>>[number];
export type CustomerData = {
  leads: Lead[]; bookings: FullBooking[]; tickets: Ticket[]; charges: Charge[];
  events: Record<string, LeadEvent[]>; tests: Record<string, SpeedRecord[]>; unread: number;
};

export async function loadCustomer(): Promise<CustomerData> {
  const [leads, bookings, tickets, charges, threads] = await Promise.all([API.myLeads(), API.myBookings(), API.myTickets(), API.myCharges(), API.myThreads().catch(() => [])]);
  const events: Record<string, LeadEvent[]> = {};
  const tests: Record<string, SpeedRecord[]> = {};
  await Promise.all(leads.map((l) => API.leadDetail(l.id).then((d) => { events[l.id] = d.events || []; }).catch(() => { events[l.id] = []; })));
  await Promise.all(bookings.filter((b) => b.status === 'installed').map((b) => API.speedTests(b.id).then((t) => { tests[b.id] = t; }).catch(() => { tests[b.id] = []; })));
  return { leads, bookings, tickets, charges, events, tests, unread: threads.reduce((a, t) => a + (t.unread || 0), 0) };
}

export const isDue = (c: Charge) => c.status === 'due' || c.status === 'failed';
export const isOpenTicket = (t: Ticket) => t.status === 'open' || t.status === 'in_progress';
