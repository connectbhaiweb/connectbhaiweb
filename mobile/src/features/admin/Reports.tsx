/* Admin > Reports (M16): money KPIs, two charts, DSA and TIP performance against their lead promise, the lead funnel and bars
   (frontend/src/lib/connectbhai/ui.js, adminReports). Every number is calculated by the server. */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { inr, LEAD } from '../../lib/api/base';
import type { Partner } from '../../lib/api/mappers';
import { monthKeys } from '../../lib/api/paging';
import { callPhone, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Chip, LoadError, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { Bars } from './Bars';

type Dash = {
  leads: Record<string, number>; leads_total: number; installs_total: number; installs_pending: number; commission: { pending: number; approved: number; paid: number };
  top_pins: { pincode: string; areas?: string[]; leads: number; installs: number }[];
};
type Money = { due: number; collected: Record<string, number>; paid_out: Record<string, number>; delivered: Record<string, number>; by_kind: Record<string, number> };
type Totals = Record<string, { leads: number; leads_month: number; installs: number; paid_amount: number; comm_paid: number }>;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mLabel = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(2, 4);
const inrK = (n: number) => (n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(1)}K` : `₹${Math.round(n)}`);

function Kpi({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <View style={{ width: '48.5%' }}>
      <Card pad={14} gap={2}>
        <T s={12.5} c={colors.muted} w={600}>{label}</T>
        <T f="display" s={22} w={800} c={colors.blue} raw>{value}</T>
        {sub ? <T s={12} c={colors.muted} raw>{sub}</T> : null}
      </Card>
    </View>
  );
}

function BarList({ title, rows }: { title: string; rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Card>
      <T f="display" s={17} w={700}>{title}</T>
      {rows.map(([label, n]) => (
        <View key={label} style={{ gap: 3 }}>
          <Row wrap={false} style={{ justifyContent: 'space-between' }}>
            <T s={13.5} raw>{label}</T>
            <T s={13.5} w={800} raw>{n}</T>
          </Row>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.grey }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.blue, width: `${(n / max) * 100}%` }} />
          </View>
        </View>
      ))}
    </Card>
  );
}

export default function Reports() {
  const [pt, setPt] = useState<'tip' | 'dsa'>('tip');
  const keys = monthKeys(6);
  const cur = keys[5];
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [d, m, st, totals] = await Promise.all([API.dashboard({ months: 6, pins: 50 }) as unknown as Promise<Dash>, API.money({ months: 6 }) as unknown as Promise<Money>, API.getSettings(), API.partnerTotals()]);
    return { d, m, st, totals: totals as unknown as { tip: Totals; dsa: Totals } };
  }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={200} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;

  const { d, m, st, totals } = data;
  const kind = (k: string) => m.by_kind[k] || 0;
  const collected = Object.values(m.collected).reduce((a, b) => a + b, 0);
  const payPaid = d.commission.paid;
  const payOwed = d.commission.pending + d.commission.approved;
  const L = d.leads;
  const inst = L.installed || 0;
  const closed = inst + (L.lost || 0);
  const target = (p: Partner & { lead_target?: number }) => Number(p.lead_target) || Number((st as unknown as Record<string, number>).lead_target_default) || 20;

  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Reports</T>
      <T f="display" s={18} w={700}>Connect Bhai money</T>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <Kpi label="Collected" value={inr(collected)} sub={`Reg. ${inrK(kind('registration_fee'))} · platform ${inrK(kind('platform_fee'))} · customers ${inrK(kind('customer_payment'))}`} />
        <Kpi label="Paid to DSAs" value={inr(payPaid)} sub={`${inr(payOwed)} still owed`} />
        <Kpi label="Net so far" value={inr(collected - payPaid)} sub="collected − DSA payouts" />
        <Kpi label="Due from TIPs & customers" value={inr(m.due)} sub="open charges" />
      </Row>
      <Card>
        <T f="display" s={17} w={700}>Collected vs paid out</T>
        <T s={13} c={colors.muted}>Money in (fees, customer payments) and DSA commission paid, by month.</T>
        <Bars data={keys.map((k) => ({ label: mLabel(k), collected: Math.round((m.collected[k] || 0) / 1000), paid: Math.round((m.paid_out[k] || 0) / 1000) }))} series={[{ key: 'collected', name: 'Collected (₹ thousand)', color: colors.ok }, { key: 'paid', name: 'Paid to DSAs (₹ thousand)', color: colors.warn }]} />
      </Card>
      <Card>
        <T f="display" s={17} w={700}>Leads delivered to DSAs & TIPs</T>
        <T s={13} c={colors.muted}>Website and callback leads assigned to a DSA or TIP, by month.</T>
        <Bars data={keys.map((k) => ({ label: mLabel(k), delivered: m.delivered[k] || 0 }))} series={[{ key: 'delivered', name: 'Leads delivered', color: '#2878FD' }]} />
      </Card>

      <T f="display" s={18} w={700}>{`DSA & TIP performance & lead promise · ${mLabel(cur)}`}</T>
      <T s={13} c={colors.muted}>Targets are set per DSA/TIP (DSA & TIP list, Edit) or by default in Settings.</T>
      <Row gap={6}>
        <Chip selected={pt === 'tip'} label="TIPs" onPress={() => setPt('tip')} />
        <Chip selected={pt === 'dsa'} label="DSAs" onPress={() => setPt('dsa')} />
      </Row>
      <ServerList<Partner>
        label="Search DSAs and TIPs"
        depsKey={pt}
        empty="No active DSAs or TIPs yet."
        load={(page, limit, q) => API.pagePartners({ type: pt, status: 'active', page, limit, q })}
        render={(p) => {
          const t = (totals[pt] || {})[p.id] || { leads: 0, leads_month: 0, installs: 0, paid_amount: 0, comm_paid: 0 };
          const tg = target(p);
          const ok = t.leads_month >= tg;
          const pct = Math.min(100, Math.round((t.leads_month / (tg || 1)) * 100));
          return (
            <Card key={p.id} gap={5} pad={14}>
              <T w={800} raw>{p.name}</T>
              <T s={12.5} c={colors.muted} raw>{`${p.type.toUpperCase()} · PINs ${p.service_pincodes || '—'}`}</T>
              <Row>
                <T s={13.5}>{`Leads this month: `}<T s={13.5} w={800} raw>{`${t.leads_month} / ${tg}`}</T></T>
                <Pill label={ok ? 'Met' : 'Below'} tone={ok ? 'ok' : 'warn'} />
              </Row>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.grey }}>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: ok ? colors.ok : colors.blue, width: `${pct}%` }} />
              </View>
              <T s={13.5}>{`Total leads ${t.leads} · Installed ${t.installs} · Conversion ${t.leads ? Math.round((t.installs / t.leads) * 100) : 0}%`}</T>
              <T s={13.5}>{`${pt === 'tip' ? 'Fees paid' : 'Commission paid'}: `}<T s={13.5} w={800} raw>{inr(pt === 'tip' ? t.paid_amount : t.comm_paid)}</T></T>
              <Row gap={8}>
                <Button small variant="soft" label="Call" onPress={() => callPhone(p.phone)} />
                <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(p.phone)} />
              </Row>
            </Card>
          );
        }}
      />

      <T f="display" s={18} w={700}>Lead funnel</T>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <Kpi label="Total leads" value={d.leads_total} />
        <Kpi label="Installed" value={inst} />
        <Kpi label="Win rate" value={`${closed ? Math.round((inst / closed) * 100) : 0}%`} sub="installed ÷ closed leads" />
        <Kpi label="Commission paid" value={inr(payPaid)} />
      </Row>
      <BarList title="Leads by status" rows={Object.keys(LEAD).map((k) => [LEAD[k], L[k] || 0] as [string, number])} />
      <BarList title="Leads by PIN code" rows={d.top_pins.map((r) => [r.pincode, r.leads] as [string, number])} />
      <T s={13} c={colors.muted}>{`${d.installs_total} installations completed, ${d.installs_pending} pending. Reports are calculated by the server from the same database as every portal.`}</T>
    </Section>
  );
}
