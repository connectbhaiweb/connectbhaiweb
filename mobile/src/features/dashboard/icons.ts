/* The icon of every dashboard tab, kept apart from nav.ts so the tab list can be tested without the icon library. */
import { Building2, CalendarDays, ChartNoAxesColumnIncreasing, CreditCard, Database, Handshake, Headphones, History, House, IndianRupee, Layers, MapPin, MessageCircle, Radio, Settings, ShieldCheck, Ticket, User, UserCog, Users, Wrench, type LucideIcon } from 'lucide-react-native';

import type { Role } from '../../lib/api/base';

export const TAB_ICONS: Record<Role, Record<string, LucideIcon>> = {
  customer: { bookings: CalendarDays, support: Headphones, devices: ShieldCheck, payments: CreditCard, chat: MessageCircle },
  dsa: { home: House, careplan: ShieldCheck, leads: Users, installs: Wrench, customers: User, commission: Database, tickets: Ticket, chat: MessageCircle },
  tip: { home: House, careplan: ShieldCheck, leads: Users, payments: CreditCard, tickets: Ticket, chat: MessageCircle },
  admin: { overview: House, careplan: ShieldCheck, leads: Users, customers: User, partners: Handshake, team: UserCog, providers: Radio, plans: Layers, locations: MapPin, cities: Building2, billing: CreditCard, commissions: IndianRupee, payments: History, chat: MessageCircle, messages: MessageCircle, reports: ChartNoAxesColumnIncreasing, settings: Settings },
};
