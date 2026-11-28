/* Admin > Billing & fees (M11): money KPIs, GST / TDS breakdowns, Create charge, status chips and the paged list of charges with
   Mark paid (offline) and Waive (frontend/src/lib/connectbhai/ui.js, adminBilling, and portal/AdminExtra.jsx). */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, inr, todayISO } from '../../lib/api/base';
import type { Charge } from '../../lib/api/types';
import { useForm } from '../../lib/forms';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input, Select } from '../../ui/forms';
import { Button, Card, Chip, LoadError, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { openConfirm } from './dialogs';

const KIND_NAME: Record<string, string> = { registration_fee: 'Registration fee', platform_fee: 'Platform fee', customer_payment: 'Customer payment', other: 'Other' };
const CH_TONE: Record<string, Tone> = { due: 'warn', paid: 'ok', failed: 'bad', cancelled: 'grey', waived: 'grey' };
/* The website's placeholder rates (frontend/src/lib/connectbhai/rates.js). The real GST and TDS are charged by the server. */
const TDS_RATE = 0.1;
const FILTERS = ['due', 'paid', 'failed', 'waived', 'all'] as const;
type Money = { due: number; collected: Record<string, number>; by_kind: Record<string, number> };

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ width: '48.5%' }}>
      <Card pad={14} gap={2}>
        <T s={12.5} c={colors.muted} w={600}>{label}</T>
        <T f="display" s={22} w={800} c={colors.blue} raw>{value}</T>
        {sub ? <T s={12} c={colors.muted}>{sub}</T> : null}
      </Card>
    </View>
  );
}

function Breakdown({ title, sub, base, gstPct }: { title: string; sub: string; base: number; gstPct: number }) {
  const gst = (base * gstPct) / 100;
  const tds = base * TDS_RATE;
  const row = (k: string, v: number, neg?: boolean, strong?: boolean) => (
    <Row wrap={false} style={{ justifyContent: 'space-between', borderTopWidth: strong ? 2 : 1, borderTopColor: colors.line, paddingTop: 6 }}>
      <T s={14} w={strong ? 800 : 400}>{k}</T>
      <T s={14} w={strong ? 800 : 600} raw>{`${neg ? '− ' : ''}${inr(v)}`}</T>
    </Row>
  );
  return (
    <Card gap={6}>
      <T f="display" s={17} w={700}>{title}</T>
      <T s={13} c={colors.muted}>{sub}</T>
      {row('Subtotal', base)}
      {row(`GST (${gstPct}%)`, gst)}
      {row(`TDS (${Math.round(TDS_RATE * 100)}%)`, tds, true)}
      {row('Net payable', base + gst - tds, false, true)}
    </Card>
  );
}

function PaidOffline({ id, onDone }: { id: string; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ reference: '' });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Mark as paid (offline)" sub="Use this for cash, cheque or a bank transfer received outside Razorpay." />
      <Input label="Reference (receipt / UTR / cheque no.)" value={v.reference} onChangeText={(x) => set('reference', x)} error={e.reference} />
      <Button
        testID="charge-paid-save"
        label="Mark paid"
        busy={busy}
        block
        onPress={() => {
          if (!check({ reference: v.reference.trim().length >= 3 ? '' : 'Enter the reference.' })) return;
          guard(async () => {
            await API.adminSetCharge(id, 'paid_offline', v.reference.trim());
            overlay.close();
            overlay.toast('Marked as paid.');
            onDone();
          });
        }}
      />
    </View>
  );
}

function NewCharge({ onDone }: { onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ payer: 'partner', partner: '', customer: '', kind: 'registration_fee', description: '', base: '' });
  const [partners, setPartners] = useState<{ value: string; label: string }[]>([{ value: '', label: 'Choose' }]);
  const [find, setFind] = useState('');
  const [found, setFound] = useState<{ value: string; label: string }[]>([{ value: '', label: 'Search above, then choose' }]);

  useEffect(() => {
    let off = false;
    (async () => {
      const out: { value: string; label: string }[] = [];
      for (const type of ['dsa', 'tip']) {
        for (let page = 1; page <= 20; page++) {
          const r = await API.pagePartners({ type, page, limit: 100 });
          r.items.forEach((p) => out.push({ value: p.id, label: `${p.name} (${p.type.toUpperCase()})` }));
          if (out.length >= r.total || !r.items.length) break;
        }
      }
      if (!off) setPartners([{ value: '', label: 'Choose' }, ...out]);
    })().catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  useEffect(() => {
    if (v.payer !== 'customer') return;
    let off = false;
    const timer = setTimeout(() => {
      API.pageCustomers({ q: find.trim(), limit: 20 })
        .then((r) => {
          if (off) return;
          setFound([{ value: '', label: `Choose (${r.total} match${r.total === 1 ? '' : 'es'}${r.total > 20 ? ', showing 20, type more' : ''})` }, ...r.items.map((c) => ({ value: c.id, label: `${c.full_name || 'Customer'} · ${c.phone || ''}` }))]);
        })
        .catch(() => {});
    }, 250);
    return () => {
      off = true;
      clearTimeout(timer);
    };
  }, [find, v.payer]);

  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Create charge" />
      <Select label="Who pays" value={v.payer} onChange={(x) => set('payer', x)} options={[{ value: 'partner', label: 'DSA / TIP' }, { value: 'customer', label: 'Customer' }]} />
      {v.payer === 'partner' ? (
        <Select label="DSA / TIP" value={v.partner} onChange={(x) => set('partner', x)} error={e.partner} options={partners} />
      ) : (
        <>
          <Input label="Customer" value={find} onChangeText={setFind} placeholder="Type a name or mobile to search" autoCapitalize="none" />
          <Select label="Choose the customer" noLabel value={v.customer} onChange={(x) => set('customer', x)} error={e.customer} options={found} />
        </>
      )}
      <Select label="Type" value={v.kind} onChange={(x) => set('kind', x)} options={Object.entries(KIND_NAME).map(([value, label]) => ({ value, label }))} />
      <Input label="Description" value={v.description} onChangeText={(x) => set('description', x)} error={e.description} placeholder="e.g. Router purchase, renewal fee" />
      <Input label="Amount before GST (₹)" value={v.base} onChangeText={(x) => set('base', x.replace(/[^\d.]/g, ''))} error={e.base} keyboardType="decimal-pad" hint="GST is added automatically." />
      <Button
        testID="charge-create"
        label="Create and send on WhatsApp"
        busy={busy}
        block
        onPress={() => {
          if (!check({ partner: v.payer === 'partner' && !v.partner ? 'Choose the DSA or TIP.' : '', customer: v.payer === 'customer' && !v.customer ? 'Choose the customer.' : '', description: v.description.trim().length < 3 ? 'Add a description.' : '', base: Number(v.base) > 0 ? '' : 'Enter an amount.' })) return;
          guard(async () => {
            await API.adminCreateCharge({ payer_type: v.payer, partner_id: v.partner, customer_id: v.customer, kind: v.kind, description: v.description, base: v.base });
            overlay.close();
            overlay.toast('Charge created and sent on WhatsApp.');
            onDone();
          });
        }}
      />
    </View>
  );
}

function ChargeCard({ c, reload }: { c: Charge; reload: () => void }) {
  const overlay = useOverlay();
  const who = c.partner ? c.partner.name : c.customer ? c.customer.full_name || 'Customer' : '';
  const sub = `${c.partner ? c.partner.type.toUpperCase() : 'Customer'} · ${c.partner ? c.partner.phone : c.customer ? c.customer.phone : ''}`;
  return (
    <Card gap={5} pad={14}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T f="mono" s={12} c={colors.muted} raw>{`${c.ref_code} · ${fdate(c.created_at)}`}</T>
        <Pill label={c.status[0].toUpperCase() + c.status.slice(1)} tone={CH_TONE[c.status] || 'grey'} />
      </Row>
      <T w={800} raw>{who}</T>
      <T s={12.5} c={colors.muted} raw>{sub}</T>
      <T s={13.5}>{`${KIND_NAME[c.kind] || c.kind} · `}<T s={13.5} raw>{c.description}</T></T>
      <T s={14}>{`Total `}<T s={14} w={800} raw>{inr(c.amount)}</T>{` `}<T s={12.5} c={colors.muted} raw>{`incl. GST ${inr(c.gst_amount)}`}</T></T>
      {c.paid_via ? <T s={12.5} c={colors.muted} raw>{c.paid_via}</T> : null}
      {['due', 'failed'].includes(c.status) ? (
        <Row gap={8} style={{ marginTop: 4 }}>
          <Button testID={`charge-paid-${c.id}`} small variant="soft" label="Mark paid" onPress={() => overlay.open(<PaidOffline id={c.id} onDone={reload} />, 'charge-paid-' + c.id)} />
          {c.status === 'due' ? <Button small variant="ghost" label="Waive" onPress={() => openConfirm(overlay, { title: `Waive ${c.ref_code}?`, text: `${inr(c.amount)} will not be collected.`, label: 'Waive', done: 'Charge waived.', run: () => API.adminSetCharge(c.id, 'waived'), onDone: reload })} /> : null}
        </Row>
      ) : null}
    </Card>
  );
}

export default function Billing({ go }: { go: (tab: string) => void }) {
  const overlay = useOverlay();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('due');
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [m, d, n, st] = await Promise.all([
      API.money({ months: 1 }) as unknown as Promise<Money>,
      API.dashboard({ months: 1 }) as unknown as Promise<{ tip_fee_base: number; commission: { pending: number; approved: number; paid: number } }>,
      Promise.all(FILTERS.map((k) => API.pageCharges({ status: k, limit: 1 }).then((r) => [k, r.total] as const))),
      API.getSettings(),
    ]);
    return { m, gstPct: Number(st.gst_percent) || 18, tipBase: d.tip_fee_base || 0, dsaBase: (d.commission.pending || 0) + (d.commission.approved || 0) + (d.commission.paid || 0), n: Object.fromEntries(n) as Record<string, number> };
  }, []);
  const bump = () => {
    setTick((x) => x + 1);
    reload(true);
  };
  useAutoRefresh(bump);
  usePullRefresh(async () => {
    setTick((x) => x + 1);
    await refresh();
  }, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;
  const { m, n } = data;
  const month = todayISO().slice(0, 7);
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Billing & fees</T>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <Kpi label="Due to Connect Bhai" value={inr(m.due)} />
        <Kpi label="Collected this month" value={inr(m.collected[month] || 0)} />
        <Kpi label="Registration fees" value={inr(m.by_kind.registration_fee || 0)} sub="collected" />
        <Kpi label="Platform fees" value={inr(m.by_kind.platform_fee || 0)} sub="collected" />
      </Row>
      <Card>
        <T f="display" s={17} w={700}>Fees & GST</T>
        <T s={13} c={colors.muted}>Registration, install and Care Plan fees, DSA payout and GST are changed in Settings. Changes apply to new charges only.</T>
        <Button small variant="soft" label="Open Settings" onPress={() => go('settings')} />
      </Card>
      <Card>
        <T f="display" s={17} w={700}>Collect money</T>
        <T s={13} c={colors.muted}>Create a charge for a TIP or customer. They get a WhatsApp message and can pay online with UPI, card or net banking through Razorpay.</T>
        <Button testID="charge-new" small label="Create charge" onPress={() => overlay.open(<NewCharge onDone={bump} />, 'charge-new')} />
      </Card>
      <Breakdown title="TIP fees: GST / TDS" sub="Registration and platform fees charged to TIPs (excluding waived/cancelled)." base={data.tipBase} gstPct={data.gstPct} />
      <Breakdown title="DSA payouts: GST / TDS" sub="Commission owed to DSA agents (excluding rejected)." base={data.dsaBase} gstPct={data.gstPct} />
      <Row gap={6}>
        {FILTERS.map((k) => (
          <Chip key={k} selected={filter === k} label={`${k[0].toUpperCase() + k.slice(1)} (${n[k] ?? 0})`} onPress={() => setFilter(k)} />
        ))}
      </Row>
      <ServerList<Charge>
        label="Search charges"
        depsKey={`${filter}|${tick}`}
        empty="No charges here."
        load={(page, limit, q) => API.pageCharges({ status: filter, page, limit, q })}
        render={(c) => <ChargeCard key={c.id} c={c} reload={bump} />}
      />
    </Section>
  );
}
