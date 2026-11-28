/* Admin > Plans (M8): category chips, the list of plans with Add / Edit and Hide / Publish, and a sample sheet to share.
   "Import sheet" and the TIP plan review queue are not in the app (the live API refuses them)
   (frontend/src/lib/connectbhai/ui.js, adminPlansBody and the plan form). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { CATS, fdate, inr, SHEET_COLS } from '../../lib/api/base';
import type { Plan, Provider } from '../../lib/api/types';
import { errMsg, useForm } from '../../lib/forms';
import { shareSheet } from '../../lib/sheet';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Check, Input, Select } from '../../ui/forms';
import { Button, Card, Chip, Empty, LoadError, Notice, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { LocalList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { dataTxt, isSpeedCat, joinDot, planSummary, priceUnit, speedTxt } from '../home/planText';

const CAT_TONE: Record<string, Tone> = { fiber: 'blue', air_fiber: 'blue', tv: 'grey', ott: 'grey', sim_prepaid: 'warn', sim_postpaid: 'warn' };
const keyBenefit = (p: Plan) => (isSpeedCat(p.category) ? joinDot(speedTxt(p), dataTxt(p)) : planSummary(p));

function PlanForm({ p, providers, start, onDone }: { p?: Plan; providers: Provider[]; start: string; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({
    category: p?.category || start, provider_id: p?.provider_id || '', plan_code: p?.plan_code || '', name: p?.name || '', price_monthly: p ? String(p.price_monthly ?? '') : '',
    validity_days: String(p?.validity_days || 30), speed_mbps: p?.speed_mbps ? String(p.speed_mbps) : '', data_limit_gb: p?.data_limit_gb ? String(p.data_limit_gb) : '',
    data_per_day_gb: p?.data_per_day_gb ? String(p.data_per_day_gb) : '', voice: p?.voice || '', sms_per_day: p?.sms_per_day ? String(p.sms_per_day) : '',
    tv_channels: String(p?.tv_channels || 0), install_charge: String(p?.install_charge || 0), ott: (p?.ott_apps || []).join(', '), source_url: p?.source_url || '',
    verified: !!(p?.verified_at && !p.is_demo),
  });
  const sim = v.category.startsWith('sim');
  const save = () => {
    const next: Record<string, string> = {
      provider_id: v.provider_id ? '' : 'Choose a provider.', name: v.name.trim().length < 2 ? 'Enter the plan name.' : '',
      speed_mbps: isSpeedCat(v.category) && !(Number(v.speed_mbps) > 0) ? 'Enter speed in Mbps.' : '',
      price_monthly: v.price_monthly === '' || !(Number(v.price_monthly) >= 0) ? 'Enter the price.' : '',
      source_url: v.verified && !v.source_url.trim() ? 'Add the link you verified from.' : '',
      plan_code: v.plan_code && !/^[A-Za-z0-9-]{3,30}$/.test(v.plan_code) ? 'Use 3 to 30 letters, digits or dashes.' : '',
    };
    if (!check(next)) return;
    guard(async () => {
      await API.savePlan({ id: p?.id, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'boolean' ? (x ? 'on' : '') : String(x)])), ott: v.ott } as Record<string, string | undefined>);
      overlay.close();
      overlay.toast('Plan saved.');
      onDone();
    });
  };
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title={p ? 'Edit plan' : 'Add plan'} />
      <Select label="Category" value={v.category} onChange={(x) => set('category', x)} options={Object.entries(CATS).map(([value, label]) => ({ value, label }))} />
      <Select label="Provider" value={v.provider_id} onChange={(x) => set('provider_id', x)} error={e.provider_id} options={[{ value: '', label: 'Choose' }, ...providers.map((x) => ({ value: x.id, label: x.name }))]} />
      <Input label="Plan code" value={v.plan_code} onChangeText={(x) => set('plan_code', x)} error={e.plan_code} autoCapitalize="characters" placeholder="e.g. BSNL-FIB-100" hint="Permanent ID used by the update sheet" />
      <Input label="Plan name" value={v.name} onChangeText={(x) => set('name', x)} error={e.name} />
      <Input label="Price (₹)" value={v.price_monthly} onChangeText={(x) => set('price_monthly', x.replace(/[^\d.]/g, ''))} error={e.price_monthly} keyboardType="decimal-pad" hint="Monthly; prepaid SIM = recharge amount" />
      <Input label="Validity (days)" value={v.validity_days} onChangeText={(x) => set('validity_days', x.replace(/\D/g, ''))} keyboardType="number-pad" />
      {isSpeedCat(v.category) ? <Input label="Speed (Mbps)" value={v.speed_mbps} onChangeText={(x) => set('speed_mbps', x.replace(/\D/g, ''))} error={e.speed_mbps} keyboardType="number-pad" hint="Required for Fiber and Air Fiber" /> : null}
      <Input label="Data limit (GB per month)" value={v.data_limit_gb} onChangeText={(x) => set('data_limit_gb', x.replace(/\D/g, ''))} keyboardType="number-pad" hint="Empty = unlimited" />
      {sim ? (
        <>
          <Input label="Data per day (GB)" value={v.data_per_day_gb} onChangeText={(x) => set('data_per_day_gb', x.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" hint="SIM plans" />
          <Input label="Calls" value={v.voice} onChangeText={(x) => set('voice', x)} placeholder="Unlimited" />
          <Input label="SMS per day" value={v.sms_per_day} onChangeText={(x) => set('sms_per_day', x.replace(/\D/g, ''))} keyboardType="number-pad" />
        </>
      ) : null}
      <Input label="TV channels" value={v.tv_channels} onChangeText={(x) => set('tv_channels', x.replace(/\D/g, ''))} keyboardType="number-pad" />
      <Input label="Installation charge (₹)" value={v.install_charge} onChangeText={(x) => set('install_charge', x.replace(/\D/g, ''))} keyboardType="number-pad" />
      <Input label="OTT apps" value={v.ott} onChangeText={(x) => set('ott', x)} hint="Separate with commas" />
      <Input label="Source link (tariff page or circular)" value={v.source_url} onChangeText={(x) => set('source_url', x)} error={e.source_url} autoCapitalize="none" keyboardType="url" />
      <Check label="I verified this tariff from the source above" checked={v.verified} onChange={(x) => set('verified', x)} />
      <Button testID="plan-save" label="Save plan" busy={busy} block onPress={save} />
    </View>
  );
}

function ToggleButton({ p, onDone }: { p: Plan; onDone: () => void }) {
  const [busy, guard] = useGuard();
  return <Button small variant="ghost" label={p.is_active ? 'Hide' : 'Publish'} busy={busy} onPress={() => guard(async () => { await API.togglePlan(p.id); onDone(); })} />;
}

const sample = () => {
  const row = SHEET_COLS.map((c) => ({ plan_code: 'BSNL-FIB-100', category: 'fiber', provider: 'BSNL', plan_name: 'Sample 100 Mbps', speed_mbps: '100', price: '499', validity_days: '30', notes: 'This is sample data - delete this row' } as Record<string, string>)[c] || '');
  return [row];
};

export default function Plans() {
  const overlay = useOverlay();
  const [cat, setCat] = useState('all');
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [plans, providers] = await Promise.all([API.adminPlans(), API.adminProviders()]);
    return { plans, providers };
  }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;
  const done = () => reload(true);
  const shown = data.plans.filter((p) => p.status !== 'pending_review' && p.status !== 'rejected');
  const list = shown.filter((p) => cat === 'all' || p.category === cat);
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Plans</T>
      <Notice info text="Update plans one by one. Only verified tariffs should go live." />
      <Row gap={8}>
        <Button testID="plan-add" small label="Add plan" onPress={() => overlay.open(<PlanForm providers={data.providers} start={cat === 'all' ? 'fiber' : cat} onDone={done} />, 'plan-new')} />
        <Button small variant="ghost" label="Download sheet" onPress={() => shareSheet('connectbhai-plans-template.csv', [...SHEET_COLS], sample()).catch((x) => overlay.toast(errMsg(x), true))} />
      </Row>
      <Row gap={6}>
        {[['all', 'All'], ...Object.entries(CATS)].map(([k, l]) => (
          <Chip key={k} selected={cat === k} label={`${l} (${k === 'all' ? shown.length : shown.filter((p) => p.category === k).length})`} onPress={() => setCat(k)} />
        ))}
      </Row>
      {list.length ? (
        <LocalList<Plan>
          items={list}
          text={(p) => `${p.plan_code} ${p.name} ${p.provider ? p.provider.name : ''}`}
          render={(p) => (
            <Card key={p.id} gap={5} pad={14}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T f="mono" s={12} c={colors.muted} raw>{p.plan_code || '—'}</T>
                <Pill label={p.is_active ? 'Live' : 'Hidden'} tone={p.is_active ? 'ok' : 'grey'} />
              </Row>
              <T w={800} raw>{p.name}</T>
              <T s={13} c={colors.muted} raw>{p.provider ? p.provider.name : ''}</T>
              <Row gap={6}>
                <Pill label={CATS[p.category] || p.category} tone={CAT_TONE[p.category] || 'grey'} />
                {p.verified_at ? <Pill label={p.is_demo ? 'Demo' : fdate(p.verified_at)} tone={p.is_demo ? 'warn' : 'ok'} /> : <Pill label="Not verified" tone="bad" />}
              </Row>
              <T s={13.5}>{keyBenefit(p)}{p.ott_apps.length && p.category !== 'ott' ? ` · ${p.ott_apps.length} OTT apps` : ''}</T>
              <T s={14}>{`Price `}<T s={14} w={800} raw>{inr(p.price_monthly)}</T>{` `}<T s={12.5} c={colors.muted}>{priceUnit(p)}</T></T>
              <Row gap={8}>
                <Button small variant="ghost" label="Edit" onPress={() => overlay.open(<PlanForm p={p} providers={data.providers} start={p.category} onDone={done} />, 'plan-' + p.id)} />
                <ToggleButton p={p} onDone={done} />
              </Row>
            </Card>
          )}
        />
      ) : (
        <Empty><T w={800} center>No plans in this category.</T></Empty>
      )}
    </Section>
  );
}
