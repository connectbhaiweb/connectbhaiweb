/* DSA > Leads (P2 to P5): counts that filter the list, status chips, the paged list of the DSA's leads with Open & update,
   Schedule booking, Assign / Change TIP and Make connection, and Add lead. A DSA never installs and never activates a SIM
   or OTT pack (frontend/src/lib/connectbhai/ui.js, renderDSA and dsaLeadsTable). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, isPhone, isPin, LEAD, todayISO } from '../../lib/api/base';
import type { Lead, Plan } from '../../lib/api/types';
import { errMsg, useForm } from '../../lib/forms';
import { callPhone, openUrl, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Check, Input, Select } from '../../ui/forms';
import { Button, Card, Chip, LoadError, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { openAssign, planLine } from '../admin/dialogs';
import { usePullRefresh } from '../dashboard/refresh';
import { leadTone, openBook, openLead } from '../leads/dialogs';

const BSNL_PORTAL = 'https://wsc.cdr.bsnl.co.in/portal/';
const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');
const FILTERS: [string, string][] = [['all', 'All'], ['open', 'Open'], ['due', 'Follow-up due'], ['assigned', 'New to call'], ['contacted', 'Contacted'], ['booked', 'Booked'], ['installed', 'Installed'], ['lost', 'Lost']];

type Stats = { leads: Record<string, number>; followups_due: number };

function AddLead({ onDone }: { onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const { values: v, errors: e, set, check } = useForm({ name: '', phone: '', pincode: '', area: '', address: '', plan_id: '', consent: false });
  const lookup = async (pin: string) => {
    set('pincode', pin);
    set('plan_id', '');
    if (!isPin(pin)) return setPlans(null);
    try {
      setPlans((await API.searchPlans(pin, 'fiber')).plans);
    } catch {
      setPlans([]);
    }
  };
  const save = () => {
    if (!check({
      name: v.name.trim().length < 2 ? "Enter the customer's name." : '',
      phone: !isPhone(v.phone) ? 'Enter a valid 10-digit mobile number.' : '',
      pincode: !isPin(v.pincode) ? 'Enter a valid 6-digit PIN code.' : '',
      consent: !v.consent ? 'Customer consent is required.' : '',
    })) return;
    guard(async () => {
      const r = await API.dsaAddLead({ name: v.name, phone: v.phone, pincode: v.pincode, area: v.area, address: v.address, plan_id: v.plan_id, consent: v.consent });
      overlay.close();
      overlay.toast(`Lead ${r.ref_code} added${r.tip ? ' · TIP: ' + r.tip : ''}.`);
      onDone();
    });
  };
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Add a lead" />
      <T s={14} c={colors.muted} style={{ marginTop: -8 }}>For a customer you met in the field. The lead is recorded as yours. You call, follow up and book it, then assign the TIP who installs it.</T>
      <Input label="Customer name" value={v.name} onChangeText={(x) => set('name', x)} error={e.name} />
      <Input label="Customer mobile" value={v.phone} onChangeText={(x) => set('phone', x.replace(/[^\d+ ]/g, ''))} error={e.phone} keyboardType="phone-pad" maxLength={16} />
      <Input label="PIN code" value={v.pincode} onChangeText={(x) => lookup(x.replace(/\D/g, '').slice(0, 6))} error={e.pincode} keyboardType="number-pad" maxLength={6} placeholder="Enter your PIN code" />
      <Input label="Area / colony" value={v.area} onChangeText={(x) => set('area', x)} />
      <Input label="Address" value={v.address} onChangeText={(x) => set('address', x)} />
      <Select label="Plan (optional)" value={v.plan_id} onChange={(x) => set('plan_id', x)} options={[{ value: '', label: plans === null ? 'Enter PIN code to load plans' : plans.length ? 'No plan chosen' : 'No plans for this PIN code' }, ...(plans || []).map((p) => ({ value: p.id, label: planLine(p) }))]} />
      <Check label="The customer agreed to be contacted by Connect Bhai and its DSAs and TIPs." checked={v.consent} onChange={(x) => set('consent', x)} error={e.consent} />
      <Button testID="dsa-add-save" label="Add lead" busy={busy} block onPress={save} />
    </View>
  );
}

export const openAddLead = (overlay: ReturnType<typeof useOverlay>, onDone: () => void) => overlay.open(<AddLead onDone={onDone} />, 'dsa-add');

function LeadCard({ l, reload }: { l: Lead; reload: () => void }) {
  const overlay = useOverlay();
  const due = l.status === 'follow_up' && l.next_follow_up && l.next_follow_up <= todayISO();
  const simple = ['sim', 'ott'].includes(l.product);
  const open = ['assigned', 'contacted', 'follow_up'].includes(l.status);
  return (
    <Card gap={6} pad={14}>
      <Row wrap={false} style={{ justifyContent: 'space-between' }}>
        <T f="mono" s={12} c={colors.muted} raw>{`${l.ref_code} · ${fdate(l.created_at)}`}</T>
        <Pill label={LEAD[l.status] || l.status} tone={leadTone(l.status)} />
      </Row>
      <T w={800} raw>{l.name}</T>
      <T s={13} c={colors.muted} raw>{[fmtPh(l.phone), l.email].filter(Boolean).join(' · ')}</T>
      <Row gap={8}>
        <Button small variant="soft" label="Call" onPress={() => callPhone(l.phone)} />
        <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(l.phone, `Namaste ${l.name}, this is about your Connect Bhai request ${l.ref_code}`)} />
        {due ? <Pill label="Follow-up due" tone="bad" /> : null}
        {l.status === 'booked' && !l.tip ? <Pill label="Choose a TIP" tone="warn" /> : null}
      </Row>
      <T s={13.5} raw>{`PIN ${l.pincode}${l.area ? ' · ' + l.area : ''}`}</T>
      <T s={13.5} c={colors.muted}>{l.plan ? planLine(l.plan) : 'Callback'}</T>
      {l.next_follow_up ? <T s={13.5}>{`Next follow-up `}<T s={13.5} w={700} raw>{fdate(l.next_follow_up)}</T></T> : null}
      {l.tip ? <T s={13.5}>{`TIP: `}<T s={13.5} w={700} raw>{l.tip.name}</T></T> : null}
      {l.telephone_no || l.order_no ? <T s={13} c={colors.muted} raw>{`Telephone no. ${l.telephone_no || '—'} · Order no. ${l.order_no || '—'}`}</T> : null}
      <Row gap={8} style={{ marginTop: 4 }}>
        <Button testID={`lead-open-${l.id}`} small variant="soft" label="Update" onPress={() => openLead(overlay, l.id, reload)} />
        {open && !simple ? <Button testID={`lead-book-${l.id}`} small label="Schedule booking" onPress={() => openBook(overlay, l.id, reload)} /> : null}
        {l.status === 'booked' ? <Button testID={`lead-assign-${l.id}`} small label={l.tip ? 'Change TIP' : 'Assign TIP'} onPress={() => openAssign(overlay, l, reload)} /> : null}
        <Button small variant="soft" label="Make connection" onPress={() => openUrl(BSNL_PORTAL)} />
      </Row>
    </Card>
  );
}

export default function Leads({ pins, initialFilter }: { pins: string; initialFilter?: string }) {
  const overlay = useOverlay();
  const [filter, setFilter] = useState(initialFilter && FILTERS.some(([k]) => k === initialFilter) ? initialFilter : 'all');
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => (await API.dashboard({ months: 1 })) as unknown as Stats, []);
  const bump = () => {
    setTick((n) => n + 1);
    reload(true);
  };
  useAutoRefresh(bump);
  usePullRefresh(async () => {
    setTick((n) => n + 1);
    await refresh();
  }, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const L = data.leads;
  const open = (L.new || 0) + (L.contacted || 0) + (L.follow_up || 0) + (L.booked || 0) + (L.assigned || 0);
  const kpi = (label: string, value: number, key: string, sub?: string) => (
    <View key={key} style={{ width: '48.5%' }}>
      <Card pad={14} gap={2} style={{ borderColor: filter === key ? colors.blue : colors.line }}>
        <T s={12.5} c={colors.muted} w={600}>{label}</T>
        <T f="display" s={22} w={800} c={colors.blue} raw>{value}</T>
        {sub ? <T s={12} c={colors.muted}>{sub}</T> : null}
        <Button small variant="ghost" label="Show" onPress={() => setFilter(key)} />
      </Card>
    </View>
  );
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }} wrap={false}>
        <T f="display" s={24} w={700} accessibilityRole="header">Leads & follow-ups</T>
        <Button testID="dsa-add" small label="Add lead" onPress={() => openAddLead(overlay, bump)} />
      </Row>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        {kpi('Open leads', open, 'open')}
        {kpi('Follow-ups due', data.followups_due || 0, 'due', 'today or earlier')}
        {kpi('Booked', L.booked || 0, 'booked')}
        {kpi('Installed', L.installed || 0, 'installed')}
      </Row>
      <Row gap={6}>
        {FILTERS.map(([k, label]) => <Chip key={k} selected={filter === k} label={label} onPress={() => setFilter(k)} />)}
      </Row>
      <ServerList<Lead>
        label="Search leads"
        depsKey={`${filter}|${tick}`}
        empty={`No leads here yet. New requests from your PIN codes (${pins || 'none set'}) are assigned to you automatically. You can also add customers you meet in the field, and you earn when they are installed.`}
        load={(page, limit, q) => API.pageLeads({ status: filter, page, limit, q })}
        render={(l) => <LeadCard key={l.id} l={l} reload={bump} />}
      />
    </Section>
  );
}
