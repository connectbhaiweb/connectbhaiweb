/* Admin > Customers (M4): Customers, TIPs and DSA agents, each a paged list. Customers can be viewed and their login disabled
   or enabled (there is no customer delete in the API) (frontend/src/components/portal/AdminExtra.jsx). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, inr, LEAD } from '../../lib/api/base';
import type { Partner } from '../../lib/api/mappers';
import type { Lead, User } from '../../lib/api/types';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Card, Chip, Facts, LoadError, Pill, Row, Section, Skeleton, Button } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { DialogTitle, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { leadTone } from '../leads/dialogs';
import { openConfirm, planLine } from './dialogs';

const TARGET = 100;
type Totals = Record<string, { leads: number; installs: number; paid_amount: number; paid_count: number; comm_paid: number; comm_count: number }>;
type Customer = User & { created_at?: string; s?: { requests: number; latest: Lead | null } };

function viewCustomer(overlay: ReturnType<typeof useOverlay>, c: Customer) {
  const l = c.s?.latest;
  overlay.open(
    <View style={{ gap: 12 }}>
      <DialogTitle title={c.full_name} />
      <Facts
        rows={[
          ['Mobile', c.phone ? '+91 ' + c.phone : '—', true],
          ['Email', c.email || '—', true],
          ['Joined', fdate(c.created_at)],
          ['Login', c.disabled ? 'Disabled' : 'Enabled'],
          ['Requests', String(c.s ? c.s.requests : 0), true],
          ['PIN / area', l ? [l.pincode, l.area].filter(Boolean).join(', ') : '—', true],
          ['Latest plan', l ? planLine(l.plan) : '—', true],
          ['Latest status', l ? LEAD[l.status] || l.status : 'No request'],
        ]}
      />
    </View>,
    'customer-' + c.id,
  );
}

function CustomerCard({ c, reload }: { c: Customer; reload: () => void }) {
  const overlay = useOverlay();
  const l = c.s?.latest;
  return (
    <Card gap={5} pad={14}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T w={800} raw style={{ flex: 1 }}>{c.full_name}</T>
        {l ? <Pill label={LEAD[l.status] || l.status} tone={leadTone(l.status)} /> : <Pill label="No request" tone="grey" />}
      </Row>
      <T s={13} c={colors.muted} raw>{c.phone ? '+91 ' + c.phone : c.email || ''}</T>
      {l ? <T s={13.5} raw>{`PIN ${[l.pincode, l.area].filter(Boolean).join(', ')}`}</T> : null}
      {l ? <T s={13.5} c={colors.muted}>{planLine(l.plan)}</T> : null}
      <T s={13} c={colors.muted}>{`Requests: ${c.s ? c.s.requests : 0} · Joined ${fdate(c.created_at)}`}</T>
      <Row gap={8} style={{ marginTop: 4 }}>
        <Button small variant="ghost" label="View" onPress={() => viewCustomer(overlay, c)} />
        <Button
          small
          variant={c.disabled ? 'soft' : 'danger'}
          label={c.disabled ? 'Enable' : 'Disable'}
          onPress={() =>
            openConfirm(overlay, {
              title: c.disabled ? `Enable the login of ${c.full_name}?` : `Disable the login of ${c.full_name}?`,
              text: c.disabled ? 'They will be able to log in again.' : 'They will not be able to log in until you enable it again.',
              label: c.disabled ? 'Enable' : 'Disable',
              danger: !c.disabled,
              done: c.disabled ? 'Login enabled.' : 'Login disabled.',
              run: () => API.adminSetDisabled(c.id, !c.disabled),
              onDone: reload,
            })
          }
        />
      </Row>
    </Card>
  );
}

function PartnerRow({ x, t, tip }: { x: Partner; t: Totals[string] | undefined; tip: boolean }) {
  const n = (t && t.leads) || 0;
  const tone = x.status === 'active' ? 'ok' : x.status === 'pending' ? 'warn' : 'bad';
  return (
    <Card gap={5} pad={14}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T w={800} raw style={{ flex: 1 }}>{tip ? x.firm || x.name : x.name}</T>
        <Pill label={x.status[0].toUpperCase() + x.status.slice(1)} tone={tone} />
      </Row>
      <T s={13} c={colors.muted} raw>{`${tip ? x.name : x.firm || '—'} · ${x.service_pincodes || '—'}`}</T>
      <T s={13.5}>{tip ? 'Leads given: ' : 'Leads: '}<T s={13.5} w={800} raw>{tip ? `${n} / ${TARGET}` : n}</T></T>
      {tip ? (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.grey }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.blue, width: `${Math.min(100, (n / TARGET) * 100)}%` }} />
        </View>
      ) : null}
      <T s={13.5}>{`Installed: `}<T s={13.5} w={800} raw>{(t && t.installs) || 0}</T></T>
      <T s={13.5}>{tip ? 'Amount paid: ' : 'Commission paid: '}<T s={13.5} w={800} raw>{inr(t && (tip ? t.paid_amount : t.comm_paid))}</T></T>
      <T s={13.5}>{tip ? 'Receipts: ' : 'Payouts: '}<T s={13.5} w={800} raw>{(t && (tip ? t.paid_count : t.comm_count)) || 0}</T></T>
    </Card>
  );
}

export default function Customers() {
  const [which, setWhich] = useState<'customers' | 'tip' | 'dsa'>('customers');
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [c, t, d, totals] = await Promise.all([API.pageCustomers({ limit: 1 }), API.pagePartners({ type: 'tip', limit: 1 }), API.pagePartners({ type: 'dsa', limit: 1 }), API.partnerTotals()]);
    return { n: { customers: c.total, tip: t.total, dsa: d.total }, totals: totals as unknown as { tip: Totals; dsa: Totals } };
  }, []);
  const bump = () => {
    setTick((n) => n + 1);
    reload(true);
  };
  useAutoRefresh(bump);
  usePullRefresh(async () => {
    setTick((n) => n + 1);
    await refresh();
  }, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={60} /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;
  const tabs = [['customers', 'Customers', data.n.customers], ['tip', 'TIPs', data.n.tip], ['dsa', 'DSA agents', data.n.dsa]] as const;
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <T f="display" s={24} w={700} accessibilityRole="header">Customers</T>
        <T s={14} c={colors.muted}>Everyone on Connect Bhai: customers, TIPs and DSA agents.</T>
      </View>
      <Row gap={6}>
        {tabs.map(([k, label, n]) => (
          <Chip key={k} tab selected={which === k} label={`${label} (${n})`} onPress={() => setWhich(k)} />
        ))}
      </Row>
      {which === 'customers' ? (
        <ServerList<Customer>
          label="Search customers"
          depsKey={`c|${tick}`}
          empty="No customers yet."
          load={async (page, limit, q) => {
            const r = await API.pageCustomers({ page, limit, q });
            const sums = await API.customerSummaries(r.items.map((x) => x.id));
            return { ...r, items: r.items.map((c) => ({ ...c, s: sums[c.id] as Customer['s'] })) };
          }}
          render={(c) => <CustomerCard key={c.id} c={c} reload={bump} />}
        />
      ) : (
        <ServerList<Partner>
          label={which === 'tip' ? 'Search TIPs' : 'Search DSA agents'}
          depsKey={`${which}|${tick}`}
          empty={`No ${which === 'tip' ? 'TIPs' : 'DSA agents'} yet.`}
          load={(page, limit, q) => API.pagePartners({ type: which, page, limit, q })}
          render={(x) => <PartnerRow key={x.id} x={x} t={data.totals[which][x.id]} tip={which === 'tip'} />}
        />
      )}
    </Section>
  );
}
