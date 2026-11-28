/* DSA > Home (P1): the agent's numbers, the lead pipeline, leads to call today, commission and the latest payouts
   (frontend/src/components/portal/DsaDashboard.jsx, Home). */
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, inr, LEAD } from '../../lib/api/base';
import type { Partner } from '../../lib/api/mappers';
import { callPhone, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, LoadError, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { planLine } from '../admin/dialogs';
import { CareCard } from '../care/CareScreen';
import { usePullRefresh } from '../dashboard/refresh';
import { leadTone } from '../leads/dialogs';

type Stats = {
  leads: Record<string, number>; leads_total: number; leads_given: number; leads_given_month: number; installs_total: number; installs_month: number;
  commission: { pending: number; approved: number; paid: number };
};
const PIPE: [string, string][] = [['new', 'New'], ['assigned', 'Assigned'], ['contacted', 'Contacted'], ['follow_up', 'Follow-up'], ['booked', 'Booked'], ['installed', 'Installed'], ['lost', 'Lost']];
const CTONE: Record<string, Tone> = { pending: 'warn', approved: 'blue', paid: 'ok', rejected: 'bad' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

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
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [stats, today, recent] = await Promise.all([
      API.dashboard({ months: 1 }) as unknown as Promise<Stats>,
      API.pageLeads({ status: 'open', sort: 'followup', limit: 5 }),
      API.pageCommissions({ limit: 20 }),
    ]);
    return { stats, today: today.items, recent: recent.items };
  }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={160} /><Skeleton height={200} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load your dashboard." message={error || ''} onRetry={() => reload()} /></Section>;
  const { stats, today, recent } = data;
  const L = stats.leads;
  const C = stats.commission;
  const closed = (L.installed || 0) + (L.lost || 0);
  const conv = closed ? Math.round(((L.installed || 0) / closed) * 100) : 0;
  const all = C.pending + C.approved + C.paid;
  const groups = Object.values(
    recent.reduce((g: Record<string, { date: string; n: number; amt: number; status: string }>, c) => {
      const k = c.status + (c.payment_id || c.created_at.slice(0, 10));
      const x = (g[k] = g[k] || { date: c.created_at, n: 0, amt: 0, status: c.status });
      x.n++;
      x.amt += Number(c.amount);
      if (c.created_at > x.date) x.date = c.created_at;
      return g;
    }, {}),
  ).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <T f="display" s={24} w={700} accessibilityRole="header">Agent portal</T>
        <T s={14} c={colors.muted}>Manage your leads, installations and earnings from Connect Bhai.</T>
        {partner.service_pincodes ? <T s={13} c={colors.muted}>{`Your PIN codes: `}<T s={13} w={700} raw>{partner.service_pincodes}</T></T> : null}
      </View>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <Kpi label="Your leads" value={stats.leads_given} sub={`${stats.leads_given_month} this month`} onPress={() => go('leads')} />
        <Kpi label="Installed" value={stats.installs_total} sub={`${stats.installs_month} this month · ${conv}% conversion`} onPress={() => go('installs')} />
        <Kpi label="Total earned" value={inr(all)} sub={`${inr(partner.commission_per_install)} per installation`} onPress={() => go('commission')} />
        <Kpi label="Paid to you" value={inr(C.paid)} sub={`${inr(C.approved)} approved · ${inr(C.pending)} awaiting`} onPress={() => go('commission')} />
      </Row>
      <Card>
        <Row wrap={false} style={{ justifyContent: 'space-between' }}>
          <T f="display" s={17} w={700}>Lead pipeline</T>
          <Button small variant="ghost" label={`All leads (${stats.leads_total})`} onPress={() => go('leads')} />
        </Row>
        {PIPE.map(([k, label]) => (
          <Row key={k} wrap={false} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
            <T s={14}>{label}</T>
            <T s={14} w={800} raw>{L[k] || 0}</T>
          </Row>
        ))}
      </Card>
      <Card>
        <T f="display" s={17} w={700}>Leads to call today</T>
        {today.length ? (
          today.map((l) => (
            <View key={l.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
              <Row wrap={false} style={{ justifyContent: 'space-between' }}>
                <T w={800} raw style={{ flex: 1 }}>{l.name}</T>
                <Pill label={LEAD[l.status] || l.status} tone={leadTone(l.status)} />
              </Row>
              <T s={13} c={colors.muted} raw>{`${l.pincode} · ${l.plan ? planLine(l.plan) : 'Callback'}`}</T>
              <T s={13} c={colors.muted} raw>{l.next_follow_up ? `Follow-up ${fdate(l.next_follow_up)}` : 'Call now'}</T>
              <Row gap={8}>
                <Button small variant="soft" label="Call" onPress={() => callPhone(l.phone)} />
                <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(l.phone, `Namaste ${l.name}, this is about your Connect Bhai request ${l.ref_code}`)} />
              </Row>
            </View>
          ))
        ) : (
          <T s={13.5} c={colors.muted}>No open leads. New leads from your PIN codes appear here.</T>
        )}
        <Button small variant="ghost" label="View all leads" onPress={() => go('leads')} />
      </Card>
      <Card>
        <T f="display" s={17} w={700}>My commission</T>
        <Row gap={8} style={{ justifyContent: 'space-between' }}>
          {([['Pending', C.pending], ['Approved', C.approved], ['Paid', C.paid]] as const).map(([label, n]) => (
            <View key={label} style={{ flexGrow: 1, backgroundColor: colors.bg, borderRadius: 12, padding: 10 }}>
              <T s={12} c={colors.muted}>{label}</T>
              <T w={800} raw>{inr(n)}</T>
            </View>
          ))}
        </Row>
        <T f="display" s={15} w={700}>Recent payout history</T>
        {groups.length ? (
          groups.map((g, i) => (
            <Row key={i} wrap={false} style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T s={13.5} raw>{fdate(g.date)}</T>
                <T s={12.5} c={colors.muted} raw>{`${g.n} installation${g.n === 1 ? '' : 's'}`}</T>
              </View>
              <T w={800} raw>{inr(g.amt)}</T>
              <Pill label={cap(g.status)} tone={CTONE[g.status] || 'grey'} />
            </Row>
          ))
        ) : (
          <T s={13.5} c={colors.muted}>Commissions appear after your first installation.</T>
        )}
        <Button small variant="ghost" label="View all" onPress={() => go('commission')} />
      </Card>
      <CareCard role="dsa" onViewAll={() => go('careplan')} />
    </Section>
  );
}
