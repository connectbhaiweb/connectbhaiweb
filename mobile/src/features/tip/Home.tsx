/* TIP > Home (T1): numbers, leads and installs by month, installations this week, open tickets, leads given and fees paid
   (frontend/src/components/portal/TipDashboard.jsx, Home). The plan upload card and the Plans tab are not in the app (T7). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { addDays, BOOK, BOOK_TONE, fdate, inr, TICKET, TICKET_TONE } from '../../lib/api/base';
import type { Partner } from '../../lib/api/mappers';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Chip, LoadError, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { Bars } from '../admin/Bars';
import { planLine } from '../admin/dialogs';
import { usePullRefresh } from '../dashboard/refresh';
import { openInstall } from '../leads/dialogs';
import { openTicketStatus } from './Tickets';

const TARGET = 100;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mLabel = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(2, 4);
const day = (off: number) => addDays(off);
const tone = (t?: string) => (t === 'warn' || t === 'blue' || t === 'ok' || t === 'bad' ? t : 'grey') as Tone;

type Stats = {
  leads: Record<string, number>; leads_total: number; leads_month: number; installs_total: number; installs_month: number; installs_billing: number;
  charges: Record<string, number>; charges_count: Record<string, number>; last_paid_at?: string; open_tickets: number; by_month: { month: string; leads: number; installs: number }[];
};

function Kpi({ label, value, sub, onPress }: { label: string; value: string | number; sub?: string; onPress?: () => void }) {
  return (
    <View style={{ width: '48.5%' }}>
      <Card pad={14} gap={2}>
        <T s={12.5} c={colors.muted} w={600}>{label}</T>
        <T f="display" s={22} w={800} c={colors.blue} raw>{value}</T>
        {sub ? <T s={12} c={colors.muted} raw>{sub}</T> : null}
        {onPress ? <Button small variant="ghost" label="Open" onPress={onPress} /> : null}
      </Card>
    </View>
  );
}

export default function Home({ partner, go }: { partner: Partner; go: (tab: string, params?: Record<string, string>) => void }) {
  const overlay = useOverlay();
  const [months, setMonths] = useState(6);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [stats, settings, week, tix] = await Promise.all([
      API.dashboard({ months: 12 }) as unknown as Promise<Stats>,
      API.getSettings(),
      API.pageBookings({ from: day(-3), to: day(8), limit: 5 }),
      API.pageTickets({ status: 'open_all', limit: 3 }),
    ]);
    return { stats, settings, week: week.items, tickets: tix.items };
  }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={160} /><Skeleton height={200} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load your dashboard." message={error || ''} onRetry={() => reload()} /></Section>;
  const { stats, settings, week, tickets } = data;
  const L = stats.leads;
  const closed = (L.installed || 0) + (L.lost || 0);
  const conv = closed ? Math.round(((L.installed || 0) / closed) * 100) : 0;
  const share = Number(settings.tip_share_percent) || 0;
  const paidN = (stats.charges_count || {}).paid || 0;
  const chart = stats.by_month.slice(-months).map((m) => ({ label: mLabel(m.month), leads: m.leads, installs: m.installs }));
  const pct = Math.min(100, Math.round((stats.leads_total / TARGET) * 100));
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <T f="display" s={24} w={700} accessibilityRole="header">TIP portal</T>
        <T s={14} c={colors.muted}>Manage installations and track your performance with Connect Bhai.</T>
        {partner.service_pincodes ? <T s={13} c={colors.muted}>{`Your PIN codes: `}<T s={13} w={700} raw>{partner.service_pincodes}</T></T> : null}
      </View>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <Kpi label="Leads from Connect Bhai" value={stats.leads_total} sub={`${stats.leads_month || 0} this month`} onPress={() => go('leads', { filter: 'all' })} />
        <Kpi label="Customers installed" value={stats.installs_total} sub={`${stats.installs_month} this month · ${conv}% conversion`} onPress={() => go('leads', { filter: 'installed' })} />
        <Kpi label="Monthly billing added" value={inr(stats.installs_billing)} sub={`${inr(stats.installs_billing * 12)} a year`} onPress={() => go('payments')} />
        <Kpi label="Your est. monthly income" value={share ? inr((stats.installs_billing * share) / 100) : '—'} sub={share ? `${share}% share` : 'Share % to be set by admin'} onPress={() => go('payments')} />
      </Row>
      <Card>
        <T f="display" s={17} w={700}>Leads delivered and installed</T>
        <Row gap={6}>
          {[3, 6, 12].map((n) => <Chip key={n} selected={months === n} label={`${n} months`} onPress={() => setMonths(n)} />)}
        </Row>
        <Bars data={chart} series={[{ key: 'leads', name: 'Leads', color: '#2878FD' }, { key: 'installs', name: 'Installed', color: '#32B661' }]} />
      </Card>
      <Card>
        <T f="display" s={17} w={700}>Installations this week</T>
        {week.length ? (
          week.map((b) => (
            <View key={b.id} style={{ gap: 3, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
              <Row wrap={false} style={{ justifyContent: 'space-between' }}>
                <T w={800} raw style={{ flex: 1 }}>{b.lead ? b.lead.name : '—'}</T>
                <Pill label={BOOK[b.status] || b.status} tone={tone(BOOK_TONE[b.status])} />
              </Row>
              <T s={13} c={colors.muted} raw>{`${fdate(b.scheduled_date)} · ${b.lead ? [b.lead.pincode].filter(Boolean).join(', ') : ''}`}</T>
              <T s={13} c={colors.muted} raw>{planLine(b.plan)}</T>
              {b.lead && (b.lead.telephone_no || b.lead.order_no) ? <T s={13} c={colors.muted} raw>{`Tel ${b.lead.telephone_no || '—'} · Order ${b.lead.order_no || '—'}`}</T> : null}
              {['scheduled', 'in_progress'].includes(b.status) ? <Button small label="Update installation" onPress={() => openInstall(overlay, b.id, () => reload(true))} /> : null}
            </View>
          ))
        ) : (
          <T s={13.5} c={colors.muted}>No installations scheduled this week.</T>
        )}
        <Button small variant="ghost" label="View all installs" onPress={() => go('leads', { filter: 'booked' })} />
      </Card>
      <Card>
        <T f="display" s={17} w={700}>{`Open tickets (${stats.open_tickets})`}</T>
        {tickets.length ? (
          tickets.map((t) => (
            <View key={t.id} style={{ gap: 3, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
              <Row wrap={false} style={{ justifyContent: 'space-between' }}>
                <T w={800} raw style={{ flex: 1 }}>{`${t.ref_code} · ${t.category}`}</T>
                <Pill label={TICKET[t.status] || t.status} tone={tone(TICKET_TONE[t.status])} />
              </Row>
              <T s={13} c={colors.muted} raw>{t.booking && t.booking.lead ? `${t.booking.lead.name} · ${t.booking.lead.pincode || ''}` : t.description}</T>
              <Button small variant="soft" label="Update ticket" onPress={() => openTicketStatus(overlay, t.id, t.status, () => reload(true))} />
            </View>
          ))
        ) : (
          <T s={13.5} c={colors.muted}>No open tickets.</T>
        )}
        <Button small variant="ghost" label="View all tickets" onPress={() => go('tickets')} />
      </Card>
      <Card>
        <T f="display" s={17} w={700}>Leads given</T>
        <T s={16}><T s={16} w={800} raw>{stats.leads_total}</T>{` of ${TARGET}`}</T>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.grey }}>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.blue, width: `${pct}%` }} />
        </View>
        <T s={13} c={colors.muted}>{`All-time leads Connect Bhai has given you. Target: ${TARGET}.`}</T>
      </Card>
      <Card>
        <T f="display" s={17} w={700}>Amount paid to Connect Bhai</T>
        <T f="display" s={22} w={800} raw>{inr((stats.charges || {}).paid || 0)}</T>
        <T s={13} c={colors.muted} raw>{`${paidN} paid fee${paidN === 1 ? '' : 's'} (incl. GST)${stats.last_paid_at ? ` · last on ${fdate(stats.last_paid_at)}` : ''}`}</T>
        <Button small variant="ghost" label="View" onPress={() => go('payments')} />
      </Card>
      <Card>
        <T f="display" s={17} w={700}>Care plan</T>
        <T s={13.5} c={colors.muted}>Watch the modems you installed: online or offline, signal, restart and Wi-Fi change.</T>
        <Button small variant="soft" label="Manage modems" onPress={() => go('careplan')} />
      </Card>
    </Section>
  );
}
