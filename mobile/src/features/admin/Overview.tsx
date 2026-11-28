/* Admin > Overview (M1): 6 KPI cards, leads waiting for a DSA, DSA and TIP applications, the leads and installs chart,
   the top 4 areas and the cities (frontend/src/components/portal/AdminDashboard.jsx). */
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { API } from '../../lib/api';
import { inr } from '../../lib/api/base';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Chip, Empty, LinkButton, LoadError, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors, radius } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { Bars } from './Bars';
import { openAssign, openConfirm, planLine } from './dialogs';

type Stats = {
  unassigned: number; installs_pending: number; open_tickets: number; installs_month: number; commission: { pending: number };
  partners: { partner_status: string; count: number }[]; top_pins: { pincode: string; areas?: string[]; leads: number; installs: number }[];
  by_month: { month: string; leads: number; installs: number }[];
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mLabel = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(2, 4);
const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');

async function load() {
  const [stats, unassigned, dsaApps, tipApps, cities, locs] = await Promise.all([
    API.dashboard({ months: 12, pins: 4 }) as unknown as Promise<Stats>,
    API.pageLeads({ status: 'new', unassigned: true, limit: 5 }),
    API.pagePartners({ type: 'dsa', status: 'pending', limit: 5 }),
    API.pagePartners({ type: 'tip', status: 'pending', limit: 5 }),
    API.adminCities().catch(() => []),
    API.adminLocations().catch(() => []),
  ]);
  const area = new Map<string, string>();
  locs.forEach((l) => !area.has(l.pincode) && area.set(l.pincode, l.area));
  const apps = [...dsaApps.items, ...tipApps.items].filter((p) => !p.approved_at).sort((x, y) => Number(y.id) - Number(x.id));
  return { stats, unassigned, apps, appsTotal: dsaApps.total + tipApps.total, cities, area };
}

function Kpi({ label, value, sub, onPress, tone }: { label: string; value: string | number; sub?: string; onPress: () => void; tone: string }) {
  return (
    <View style={{ width: '48.5%' }}>
      <Card pad={14} gap={2} style={{ borderColor: colors.line }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={{ gap: 2 }}>
          <T s={12.5} c={colors.muted} w={600}>{label}</T>
          <T f="display" s={26} w={800} c={tone} raw>{value}</T>
          {sub ? <T s={12} c={colors.muted}>{sub}</T> : <View style={{ height: 16 }} />}
        </Pressable>
      </Card>
    </View>
  );
}

export default function Overview({ go }: { go: (tab: string, params?: Record<string, string>) => void }) {
  const overlay = useOverlay();
  const [months, setMonths] = useState(6);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(load, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);

  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={80} /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;

  const { stats, unassigned, apps, appsTotal, cities, area } = data;
  const active = stats.partners.filter((p) => p.partner_status === 'approved').reduce((n, p) => n + p.count, 0);
  const chart = stats.by_month.slice(-months).map((m) => ({ label: mLabel(m.month), leads: m.leads, installs: m.installs }));
  const zones = stats.top_pins.map((r) => ({ name: `${r.pincode} · ${(r.areas && r.areas[0]) || area.get(r.pincode) || '—'}`, leads: r.leads, installs: r.installs, conv: r.leads ? Math.round((r.installs / r.leads) * 100) : 0 }));
  const cityRows = [...cities].sort((a, b) => (a.status === 'live' ? -1 : 0) - (b.status === 'live' ? -1 : 0) || (b.waiting || 0) - (a.waiting || 0)).filter((c) => c.status !== 'hidden').slice(0, 5);

  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <T f="display" s={24} w={700} accessibilityRole="header">Admin portal</T>
        <T s={14} c={colors.muted}>Control panel for leads, DSAs, TIPs, installations, plans and business operations.</T>
      </View>

      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <Kpi tone={colors.bad} label="Unassigned leads" value={stats.unassigned} sub="Need assignment" onPress={() => go('leads', { filter: 'new' })} />
        <Kpi tone={colors.warn} label="Installs pending" value={stats.installs_pending} onPress={() => go('leads', { filter: 'booked' })} />
        <Kpi tone={colors.blue} label="Open tickets" value={stats.open_tickets} onPress={() => go('chat')} />
        <Kpi tone={colors.blueDeep} label="Payouts to approve" value={inr(stats.commission.pending)} onPress={() => go('commissions')} />
        <Kpi tone={colors.blue} label="Active DSAs & TIPs" value={active} onPress={() => go('partners')} />
        <Kpi tone={colors.ok} label="Customers installed this month" value={stats.installs_month} onPress={() => go('customers')} />
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T f="display" s={17} w={700}>Leads waiting for assignment</T>
          <LinkButton label="View all leads" s={13} onPress={() => go('leads')} />
        </Row>
        {unassigned.items.length ? (
          unassigned.items.map((l) => (
            <View key={l.id} style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T w={700} raw>{l.name}</T>
                <T f="mono" s={12} c={colors.muted} raw>{l.ref_code}</T>
              </Row>
              <T s={13} c={colors.muted}>{`PIN ${l.pincode} · ${planLine(l.plan)}`}</T>
              <Button testID={`assign-${l.id}`} small label="Assign DSA" onPress={() => openAssign(overlay, l, reload)} />
            </View>
          ))
        ) : (
          <T c={colors.muted}>Every lead is assigned.</T>
        )}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T f="display" s={17} w={700}>DSA & TIP applications</T>
          {appsTotal ? <Pill label={`${appsTotal} pending`} tone="warn" /> : null}
        </Row>
        <LinkButton label="View all applications" s={13} onPress={() => go('partners')} />
        {apps.length ? (
          apps.slice(0, 5).map((p) => (
            <View key={p.id} style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T w={700} raw>{p.name}</T>
                <Chip label={p.type.toUpperCase()} />
              </Row>
              <T s={13} c={colors.muted} raw>{[p.firm, fmtPh(p.phone)].filter(Boolean).join(' · ')}</T>
              {p.service_pincodes ? <T s={13} c={colors.muted} raw>{`PIN ${p.service_pincodes}`}</T> : null}
              <Row gap={8}>
                <Button testID={`approve-${p.id}`} small label="Approve" variant="soft" onPress={() => openConfirm(overlay, { title: 'Approve this application?', text: `${p.name} (${p.type.toUpperCase()}) will be able to log in.`, label: 'Approve', done: 'Approved.', run: () => API.approvePartner(p.id), onDone: reload })} />
                <Button testID={`reject-${p.id}`} small label="Reject" variant="danger" onPress={() => openConfirm(overlay, { title: 'Reject this application?', text: `${p.name} will not be able to log in.`, label: 'Reject', danger: true, done: 'Rejected.', run: () => API.setPartnerStatus(p.id, 'rejected'), onDone: reload })} />
              </Row>
            </View>
          ))
        ) : (
          <T c={colors.muted}>No applications waiting.</T>
        )}
      </Card>

      <Card>
        <T f="display" s={17} w={700}>{`Leads and installs, last ${months} months`}</T>
        <Row gap={6}>
          {[3, 6, 12].map((n) => (
            <Chip key={n} label={`${n} months`} selected={months === n} onPress={() => setMonths(n)} />
          ))}
        </Row>
        <Bars data={chart} series={[{ key: 'leads', name: 'Leads', color: '#2878FD' }, { key: 'installs', name: 'Installs', color: '#32B661' }]} />
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T f="display" s={17} w={700}>Top 4 areas</T>
          <LinkButton label="View detailed report" s={13} onPress={() => go('reports')} />
        </Row>
        {zones.length ? (
          zones.map((r) => (
            <Row key={r.name} wrap={false} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
              <T w={700} style={{ flex: 1 }} raw>{r.name}</T>
              <T s={13} c={colors.muted}>{`${r.leads} leads · ${r.installs} installs`}</T>
              <View style={{ backgroundColor: colors.okSoft, borderRadius: radius.pill, paddingHorizontal: 8 }}>
                <T s={12} w={800} c={colors.ok} raw>{`${r.conv}%`}</T>
              </View>
            </Row>
          ))
        ) : (
          <T c={colors.muted}>No leads yet.</T>
        )}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T f="display" s={17} w={700}>Cities</T>
          <LinkButton label="View all cities" s={13} onPress={() => go('cities')} />
        </Row>
        {cityRows.length ? (
          cityRows.map((c) => (
            <Row key={c.id} wrap={false} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
              <T w={700} style={{ flex: 1 }} raw>{c.name}</T>
              <Pill label={c.status === 'live' ? 'Live' : 'Launching soon'} tone={c.status === 'live' ? 'ok' : 'warn'} />
              <T s={13} c={colors.muted} raw>{c.status === 'live' ? '—' : `${c.waiting || 0} waiting`}</T>
            </Row>
          ))
        ) : (
          <Empty><T>No cities yet.</T></Empty>
        )}
      </Card>

      <Card>
        <T f="display" s={17} w={700}>Care plan</T>
        <T s={14} c={colors.muted}>Modems of every installed connection: status, signal, restarts and Wi-Fi.</T>
        <Button label="Open Care plan" variant="soft" onPress={() => go('careplan')} />
      </Card>
    </Section>
  );
}
