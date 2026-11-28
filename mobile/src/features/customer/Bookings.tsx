/* Customer > Bookings (U1 to U3, U4, U8 and the cards beside them): the greeting, the selected booking with its 5-step
   tracker, telephone and order no., the agent and installer, plan payment, past requests, the router card, payments due and
   the speed test (frontend/src/components/customer/CustomerDashboard.jsx). */
import { ArrowRight, CalendarDays, Check, CircleCheck, CircleX, Clock, CreditCard, FileText, Gauge, MapPin, Phone, RefreshCw, Settings, Store, UserCheck, UserRound, Wifi } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { inr } from '../../lib/api/base';
import type { Charge, FullBooking, Lead, LeadEvent, Person, SpeedRecord } from '../../lib/api/types';
import { callPhone, whatsApp } from '../../lib/links';
import { useSession } from '../../lib/session';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Empty, LoadError, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { goHome, goTo } from '../../ui/nav';
import { useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors, radius } from '../../ui/theme';
import { openChat } from '../chat/ChatTab';
import { Progress, type ActionKind } from '../care/progress';
import { RestartDialog, WifiDialog } from '../care/RouterCard';
import { usePullRefresh } from '../dashboard/refresh';
import { cityOf, fDate, fDayTime, fWhen, leadChip, leadProduct, planPrice, planTitle, rxInfo, STEP_OF, steps, type ChipTone } from './format';
import { isDue, loadCustomer } from './data';
import { openPay, openPayAgain, payPlan } from './pay';

const STEP_ICON = [FileText, UserCheck, Phone, CalendarDays, Wifi];
const TONE: Record<ChipTone, { bg: string; fg: string }> = {
  blue: { bg: colors.blueSoft, fg: colors.blue }, green: { bg: colors.okSoft, fg: colors.ok }, amber: { bg: colors.warnSoft, fg: colors.warn }, red: { bg: colors.badSoft, fg: colors.bad },
};

function StatusChip({ status, product, small }: { status: string; product: string; small?: boolean }) {
  const [label, tone] = leadChip(status, product);
  const Icon = tone === 'green' ? CircleCheck : tone === 'red' ? CircleX : small ? Clock : CalendarDays;
  const c = TONE[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: c.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
      <Icon size={14} color={c.fg} />
      <T s={12.5} w={700} c={c.fg}>{small && label === 'Request received' ? 'Requested' : label}</T>
    </View>
  );
}

function Contact({ label, p, kind, store, city, text }: { label: string; p: Person | null; kind: string; store?: boolean; city: string; text: string }) {
  const name = p ? (store ? p.firm || p.name : p.name) : null;
  const mark = p ? p.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() : '';
  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
      <Row wrap={false} gap={10}>
        <View style={{ width: 40, height: 40, borderRadius: store ? radius.md : 20, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
          {store ? <Store size={20} color={colors.blue} /> : p ? <T s={14} w={800} c={colors.blue} raw>{mark}</T> : <UserRound size={20} color={colors.blue} />}
        </View>
        <View style={{ flex: 1 }}>
          <T s={12.5} c={colors.muted}>{label}</T>
          {name ? <T w={800} raw>{name}</T> : <T w={800}>Finding an installer</T>}
          {p ? <T s={13} c={colors.muted} raw>{[kind, city].filter(Boolean).join(' · ')}</T> : <T s={13} c={colors.muted}>Their name and number show here once assigned</T>}
        </View>
      </Row>
      {p && p.phone ? (
        <Row gap={8}>
          <Button small variant="soft" label="Call" onPress={() => callPhone(p.phone)} />
          <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(p.phone, text)} />
        </Row>
      ) : null}
    </View>
  );
}

function Tracker({ lead, booking, events }: { lead: Lead; booking?: FullBooking; events: LeadEvent[] }) {
  const product = leadProduct(lead);
  const list = steps(product);
  const at = STEP_OF[lead.status];
  const lost = lead.status === 'lost';
  const when = (s: string) => {
    const e = [...events].reverse().find((x) => x.to_status === s || (s === 'contacted' && x.to_status === 'follow_up'));
    return e ? e.created_at : null;
  };
  const sub: (string | string[])[] = [
    fDayTime(lead.created_at),
    [lead.tip ? lead.tip.firm || lead.tip.name : lead.dsa ? lead.dsa.name : '', fDayTime(when('assigned'))].filter(Boolean),
    fDayTime(when('contacted')),
    booking && booking.scheduled_date ? `${product === 'broadband' ? 'Installation' : 'Visit'} scheduled ${fWhen(booking.scheduled_date)}` : fDayTime(when('booked')),
    booking && booking.installed_at ? fDayTime(booking.installed_at) : '',
  ];
  return (
    <View accessibilityLabel="Booking progress" style={{ gap: 0, marginTop: 4 }}>
      {list.map(([k, label], i) => {
        const state = lost ? 'todo' : i < at || (at === 4 && i === 4) ? 'done' : i === at ? 'now' : 'todo';
        const Icon = STEP_ICON[i];
        const lines = (Array.isArray(sub[i]) ? (sub[i] as string[]) : [sub[i] as string]).filter(Boolean);
        return (
          <View key={k} accessibilityState={{ selected: state === 'now' }} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ alignItems: 'center', width: 28 }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: state === 'done' ? colors.ok : state === 'now' ? colors.blue : colors.grey, borderWidth: state === 'todo' ? 1 : 0, borderColor: colors.lineStrong }}>
                {state === 'done' ? <Check size={16} color={colors.white} /> : state === 'now' ? <Icon size={15} color={colors.white} /> : null}
              </View>
              {i < list.length - 1 ? <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: state === 'done' ? colors.ok : colors.line }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 14 }}>
              <T w={state === 'todo' ? 600 : 800} c={state === 'todo' ? colors.muted : colors.ink}>{label}</T>
              {state !== 'todo' ? lines.map((t, j) => <T key={j} s={12.5} c={colors.muted} raw>{t}</T>) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function BookingCard({ lead, booking, events, onPaid }: { lead: Lead; booking?: FullBooking; events: LeadEvent[]; onPaid: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const product = leadProduct(lead);
  const lost = lead.status === 'lost';
  const city = cityOf(lead.pincode);
  return (
    <Card gap={10}>
      <Row wrap={false} gap={12} style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Wifi size={22} color={colors.blue} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T f="display" s={18} w={700} accessibilityRole="header">{`Booking #`}<T f="display" s={18} w={700} raw>{lead.ref_code}</T></T>
          <T s={14} w={800} raw>{planTitle(lead.plan)}</T>
          <T s={13} c={colors.muted}>{planPrice(lead.plan)}</T>
          <Row gap={4} wrap={false}>
            <MapPin size={14} color={colors.muted} />
            <T s={13} c={colors.muted} raw style={{ flex: 1 }}>{[lead.pincode, lead.area, city].filter(Boolean).join(', ')}</T>
          </Row>
          {lead.telephone_no || lead.order_no ? (
            <T s={13} c={colors.muted}>{`Telephone no. `}<T s={13} w={800} raw>{lead.telephone_no || '—'}</T>{` · Order no. `}<T s={13} w={800} raw>{lead.order_no || '—'}</T></T>
          ) : null}
        </View>
      </Row>
      <StatusChip status={lead.status} product={product} />
      <Tracker lead={lead} booking={booking} events={events} />
      {lost ? <T s={13.5} c={colors.muted}>This request was closed. Search your PIN code again to request a new connection.</T> : null}
      {!lost && lead.plan && Number(lead.plan.price_monthly) > 0 ? (
        <View style={{ gap: 8, backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 12 }}>
          <View style={{ gap: 2 }}>
            <T w={800}>{lead.payment ? 'Plan paid' : 'Pay your plan'}</T>
            <T s={13} c={colors.muted} raw={!!lead.payment}>{lead.payment ? `${inr(lead.payment.amount)}${lead.payment.paid_at ? ` · ${fDate(lead.payment.paid_at)}` : ''}` : `${inr(lead.plan.price_monthly)} incl. GST · pay Connect Bhai directly, any day`}</T>
          </View>
          <Button testID={`pay-plan-${lead.id}`} small variant={lead.payment ? 'soft' : 'primary'} label={lead.payment ? 'Pay again' : `Pay ${inr(lead.plan.price_monthly)}`} busy={busy} after={<ArrowRight size={16} color={lead.payment ? colors.blue : colors.white} />} onPress={() => (lead.payment ? openPayAgain(overlay, lead.id, onPaid) : guard(() => payPlan(overlay, lead.id, onPaid)))} />
        </View>
      ) : null}
      {lead.dsa ? <Contact label="Your agent" p={lead.dsa} kind="DSA" city={city} text={`Namaste, about my Connect Bhai request ${lead.ref_code}`} /> : null}
      <Contact label="Your installer" p={lead.tip} kind="Installation partner" store city={city} text={`Namaste, about my connection ${lead.ref_code}`} />
      <Button testID={`chat-lead-${lead.id}`} small variant="ghost" label="Chat about this request" onPress={() => openChat(overlay, 'lead:' + lead.id)} />
    </Card>
  );
}


function PastRequests({ leads, onOpen }: { leads: Lead[]; onOpen: (ref: string) => void }) {
  return (
    <Card gap={12}>
      <Row gap={6} wrap={false}>
        <Clock size={18} color={colors.blue} />
        <T f="display" s={17} w={700} accessibilityRole="header">Your past requests</T>
      </Row>
      {leads.length ? (
        leads.map((l) => (
          <View key={l.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 }}>
            <Row style={{ justifyContent: 'space-between' }} wrap={false}>
              <T f="mono" s={13} w={700} raw>{l.ref_code}</T>
              <T s={13} c={colors.muted} raw>{fDate(l.created_at)}</T>
            </Row>
            <T w={800} raw>{planTitle(l.plan)}</T>
            <T s={13} c={colors.muted} raw>{planPrice(l.plan)}</T>
            <Row gap={4} wrap={false}>
              <MapPin size={14} color={colors.muted} />
              <T s={13} c={colors.muted} raw>{[l.pincode, l.area].filter(Boolean).join(', ')}</T>
            </Row>
            <StatusChip status={l.status} product={leadProduct(l)} small />
            <Button testID={`view-${l.ref_code}`} small variant="soft" label="View details" after={<ArrowRight size={16} color={colors.blue} />} onPress={() => onOpen(l.ref_code)} />
          </View>
        ))
      ) : (
        <T s={13.5} c={colors.muted}>No other requests yet. Each new connection you request shows up here.</T>
      )}
    </Card>
  );
}

function SignalBars({ level, color }: { level: number; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 }}>
      {[1, 2, 3, 4].map((n) => <View key={n} style={{ width: 4, height: 4 + n * 2.5, borderRadius: 1, backgroundColor: n <= level ? color : colors.line }} />)}
    </View>
  );
}

function RouterStatus({ booking, tests, onChanged }: { booking?: FullBooking; tests: SpeedRecord[]; onChanged: () => void }) {
  const overlay = useOverlay();
  const [refreshing, guardRefresh] = useGuard();
  const [action, setAction] = useState<{ kind: ActionKind; ssid?: string; n: number } | null>(null);
  const d = booking && booking.device;
  const installed = !!booking && booking.status === 'installed';
  const on = !!d && d.state === 'online';
  const off = !!d && d.state === 'offline';
  const linked = !!(installed && d && d.acs);
  const active = !!d && d.active !== false;
  const care = !!(booking && booking.care_plan);
  const canAct = linked && active && on;
  const last = [...tests].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).find((t) => t.download_mbps);
  const rx = installed && d ? rxInfo(d.rx_dbm) : null;
  const [chip, tone]: [string, 'ok' | 'bad' | 'grey'] = !installed ? ['Not installed', 'grey'] : on ? ['Online', 'ok'] : off ? ['Offline', 'bad'] : ['Status unavailable', 'grey'];
  const why = !installed || canAct ? null
    : !care ? 'Activate Care plan to see live status and manage your router.'
    : !linked ? 'Restart and Wi-Fi change work once your installer links the modem.'
    : !active ? 'Care plan is not active for this router.'
    : off ? `The modem is offline${d!.last_seen ? ` (last seen ${fDayTime(d!.last_seen)})` : ''}. Restart and Wi-Fi change need it online.`
    : 'Router status has not been reported yet. Check again in a few minutes.';
  const head = (
    <Row wrap={false} style={{ justifyContent: 'space-between' }}>
      <Row gap={6} wrap={false}>
        <Wifi size={18} color={colors.blue} />
        <T f="display" s={17} w={700} accessibilityRole="header">Router status</T>
      </Row>
      <Pill label={chip} tone={tone} />
    </Row>
  );
  if (installed && d && d.status_only)
    return (
      <Card gap={10}>
        {head}
        <T s={13} c={colors.muted}>ONT serial</T>
        <T w={800} raw>{d.serial}</T>
        <Button testID="zbx-refresh" small variant="ghost" label="Refresh status" busy={refreshing} onPress={() => guardRefresh(async () => { await API.refreshDevice(booking!.id); onChanged(); })} />
      </Card>
    );
  const send = async (kind: ActionKind, params?: { ssid?: string; password?: string }) => {
    const result = await API.deviceAction(booking!.id, kind, params);
    setAction((a) => ({ kind, ssid: params?.ssid || result.ssid || '', n: (a?.n || 0) + 1 }));
    onChanged();
  };
  return (
    <Card gap={10}>
      {head}
      <View style={{ gap: 2 }}>
        <T s={13} c={colors.muted}>Internet speed</T>
        <T f="display" s={24} w={800} raw>{last ? `${Math.floor(last.download_mbps)} Mbps` : '—'}</T>
        {rx ? (
          <Row gap={6} wrap={false}>
            <SignalBars level={rx[1]} color={rx[2]} />
            <T s={13}>{`Signal: `}<T s={13} w={800} c={rx[2]}>{rx[0]}</T></T>
          </Row>
        ) : (
          <T s={13} c={colors.muted}>{installed ? 'Signal: not reported yet' : 'Shows after installation'}</T>
        )}
      </View>
      <Row gap={8}>
        <Button testID="router-restart" small variant="soft" label="Restart router" icon={<RefreshCw size={16} color={canAct ? colors.blue : colors.muted} />} disabled={!canAct} onPress={() => overlay.open(<RestartDialog onSend={() => send('reboot')} />, 'restart-' + booking!.id)} />
        <Button testID="router-wifi" small label="Change Wi-Fi" icon={<Settings size={16} color={colors.white} />} disabled={!canAct} onPress={() => overlay.open(<WifiDialog ssid={(d && d.ssid) || ''} onSend={(ssid, password) => send('wifi', { ssid, password })} />, 'wifi-' + booking!.id)} />
      </Row>
      {action ? <Progress key={action.n} bookingId={booking!.id} kind={action.kind} ssid={action.ssid} onFinished={onChanged} /> : null}
      {why ? <T s={13} c={colors.muted}>{why}</T> : null}
    </Card>
  );
}

function PaymentsCard({ due, charges, go }: { due: Charge[]; charges: Charge[]; go: (tab: string) => void }) {
  const overlay = useOverlay();
  const c = due[0];
  const paid = charges.filter((x) => x.status === 'paid').sort((a, b) => String(b.paid_at || '').localeCompare(String(a.paid_at || '')))[0];
  const row = (what: string, amount: string, chip: string, tone: 'bad' | 'ok' | 'blue', raw?: boolean) => (
    <Row wrap={false} style={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1 }}>
        <T s={13} c={colors.muted} raw={raw}>{what}</T>
        <T f="display" s={22} w={800} raw>{amount}</T>
      </View>
      <Pill label={chip} tone={tone} />
    </Row>
  );
  return (
    <Card gap={10}>
      <Row gap={6} wrap={false}>
        <CreditCard size={18} color={colors.blue} />
        <T f="display" s={17} w={700} accessibilityRole="header">Payments due</T>
      </Row>
      {c ? (
        <>
          {row(c.description, inr(c.amount), c.status === 'failed' ? 'Failed' : 'Due', 'bad', true)}
          <T s={13} c={colors.muted}>{/install/i.test(c.description) ? 'Pay to confirm your installation slot.' : `Includes GST · Ref ${c.ref_code}`}{due.length > 1 ? ` · ${due.length - 1} more due` : ''}</T>
          <Button testID="pay-due" label="Pay now" block after={<ArrowRight size={16} color={colors.white} />} onPress={() => openPay(overlay, c.id, () => go('payments'))} />
        </>
      ) : (
        <>
          {paid ? row('Last payment', inr(paid.amount), 'Paid', 'ok') : row('No payments yet', inr(0), 'Nothing due', 'blue')}
          <T s={13} c={colors.muted}>{paid ? `Nothing due right now${paid.paid_at ? ` · paid ${fDate(paid.paid_at)}` : ''}` : 'Charges show here when there is something to pay.'}</T>
          <Button testID="view-payments" variant="soft" block label="View payments" after={<ArrowRight size={16} color={colors.blue} />} onPress={() => go('payments')} />
        </>
      )}
      <T s={12.5} c={colors.muted}>UPI · Cards · Net banking · Wallets, secure checkout by Razorpay</T>
    </Card>
  );
}

function SpeedCard() {
  return (
    <Card gap={10}>
      <Row gap={12} wrap={false}>
        <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Gauge size={22} color={colors.blue} />
        </View>
        <View style={{ flex: 1 }}>
          <T f="display" s={17} w={700} accessibilityRole="header">Run speed test</T>
          <T s={13} c={colors.muted}>Check your current internet speed.</T>
        </View>
      </Row>
      <Button testID="speed-now" label="Test now" block onPress={() => goTo('/speed')} />
    </Card>
  );
}

export default function Bookings({ go, refCode }: { go: (tab: string, params?: Record<string, string>) => void; refCode?: string }) {
  const { user } = useSession();
  const { data, error, loading, reload, refresh, refreshing } = useLoad(loadCustomer, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={260} /><Skeleton height={140} /></Section>;
  if (error || !data)
    return (
      <Section top={20}>
        <LoadError title="Could not load your dashboard." message={error || ''} onRetry={() => reload()} />
      </Section>
    );
  const { leads, bookings, charges, events, tests } = data;
  const current = leads.find((l) => l.status !== 'lost') || leads[0];
  const sel = (refCode && leads.find((l) => l.ref_code === refCode)) || current;
  const booking = sel ? bookings.find((b) => b.lead_id === sel.id) : undefined;
  const conn = booking && booking.status === 'installed' ? booking : bookings.find((b) => b.status === 'installed');
  const due = charges.filter(isDue);
  const first = (user?.full_name || '').split(' ')[0];
  const hasPlan = leads.some((l) => l.status !== 'lost');
  const again = () => reload(true);
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <T f="display" s={24} w={700} accessibilityRole="header">{`Namaste`}{first ? <T f="display" s={24} w={700} raw>{`, ${first}`}</T> : null}{` 👋`}</T>
        <Row gap={6}>
          <UserRound size={14} color={colors.blue} />
          <T s={13} w={800} c={colors.blue}>Customer</T>
        </Row>
        <T s={14} c={colors.muted}>Manage your bookings, payments and service requests — all in one place.</T>
        <Button testID="find-plans" label={hasPlan ? 'New connection' : 'Find plans'} after={<ArrowRight size={16} color={colors.white} />} onPress={() => goHome('search')} style={{ alignSelf: 'flex-start' }} />
      </View>
      {sel ? (
        <BookingCard key={sel.id} lead={sel} booking={booking} events={events[sel.id] || []} onPaid={again} />
      ) : (
        <Empty>
          <Wifi size={28} color={colors.blue} />
          <T w={800} center>No bookings yet</T>
          <T c={colors.muted} center>Search your PIN code, compare plans and request a connection.</T>
          <Button label="Find plans" onPress={() => goHome('search')} />
        </Empty>
      )}
      <RouterStatus booking={conn} tests={conn ? tests[conn.id] || [] : []} onChanged={again} />
      <PaymentsCard due={due} charges={charges} go={go} />
      <SpeedCard />
      <PastRequests leads={leads.filter((l) => l !== sel)} onOpen={(ref) => go('bookings', { ref })} />
    </Section>
  );
}
