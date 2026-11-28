/* Admin > Cities & waiting list (M10): KPIs, where to launch next, the cities with Launch / Hide / Show / Back to soon, Add
   city, and the waiting list with a city filter (frontend/src/lib/connectbhai/ui.js, adminCitiesBody). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, PRODUCT_NAME } from '../../lib/api/base';
import { useForm } from '../../lib/forms';
import { whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input, Select } from '../../ui/forms';
import { Button, Card, Empty, LoadError, Notice, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { LocalList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { openConfirm } from './dialogs';

type City = Awaited<ReturnType<typeof API.adminCities>>[number];
type Waiter = Awaited<ReturnType<typeof API.adminWaitlist>>[number];
const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');

function Kpi({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <View style={{ width: '48.5%' }}>
      <Card pad={14} gap={2}>
        <T s={12.5} c={colors.muted} w={600}>{label}</T>
        <T f="display" s={26} w={800} c={colors.blue} raw>{value}</T>
        {sub ? <T s={12} c={colors.muted} raw>{sub}</T> : null}
      </Card>
    </View>
  );
}

function AddCity({ onDone }: { onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ name: '', district: '', tier: '2' });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Add city or town" sub="All 55 districts of Madhya Pradesh are already listed. Add a town (for example Pithampur or Itarsi) to give it its own launch and waiting list." />
      <Input label="City / town name" value={v.name} onChangeText={(x) => set('name', x)} error={e.name} />
      <Input label="District" value={v.district} onChangeText={(x) => set('district', x)} placeholder="e.g. Dhar" />
      <Select label="Show on home page" value={v.tier} onChange={(x) => set('tier', x)} options={[{ value: '2', label: 'Yes, with the main cities' }, { value: '3', label: 'Only under "Show all"' }]} />
      <Button
        testID="city-add-save"
        label="Add as launching soon"
        busy={busy}
        block
        onPress={() => {
          if (!check({ name: v.name.trim().length < 2 ? 'Enter the city or town name.' : '' })) return;
          guard(async () => {
            await API.adminAddCity({ name: v.name });
            overlay.close();
            overlay.toast(`${v.name.trim()} added as launching soon.`);
            onDone();
          });
        }}
      />
    </View>
  );
}

function LaunchCity({ c, onDone }: { c: City; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const ready = (ok: boolean, text: string) => (
    <Row wrap={false} style={{ justifyContent: 'space-between' }}>
      <T s={14} style={{ flex: 1 }}>{text}</T>
      <Pill label={ok ? 'Ready' : 'Not yet'} tone={ok ? 'ok' : 'warn'} />
    </Row>
  );
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title={`Launch ${c.name}`} sub={`${c.name} becomes a live city on the website. ${c.waiting ? `${c.waiting} ${c.waiting === 1 ? 'person' : 'people'} on the waiting list get a WhatsApp message right away.` : 'No one is on the waiting list yet.'}`} />
      {ready(c.pins > 0, `PIN codes added in Locations (${c.pins})`)}
      {ready(c.partners > 0, `DSAs & TIPs registered in ${c.name} (${c.partners})`)}
      {c.pins ? null : <Notice text={`Without PIN codes and coverage, customers in ${c.name} will see "no plans at this PIN code" and can only request a callback. Add them in Locations first.`} />}
      <Button
        testID="city-launch-yes"
        label={`Launch ${c.name}${c.waiting ? ' and send WhatsApp' : ''}`}
        busy={busy}
        block
        onPress={() =>
          guard(async () => {
            const n = await API.adminLaunchCity(c.id);
            overlay.close();
            overlay.toast('City is live.' + (n ? ` WhatsApp sent to ${n} ${n === 1 ? 'person' : 'people'} on the waiting list.` : ''));
            onDone();
          })
        }
      />
      <Button label="Not now" variant="ghost" block onPress={() => overlay.close()} />
    </View>
  );
}

function StatusPill({ c }: { c: City }) {
  const [label, tone]: [string, Tone] = c.status === 'live' ? ['Live', 'ok'] : c.status === 'soon' ? ['Launching soon', 'blue'] : ['Hidden', 'grey'];
  return <Pill label={label} tone={tone} />;
}

export default function Cities() {
  const overlay = useOverlay();
  const [filter, setFilter] = useState('all');
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [cs, wl] = await Promise.all([API.adminCities(), API.adminWaitlist()]);
    return { cs, wl };
  }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={200} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;

  const { cs, wl } = data;
  const done = () => reload(true);
  const live = cs.filter((c) => c.status === 'live');
  const soon = cs.filter((c) => c.status === 'soon');
  const wait = wl.filter((w) => w.status === 'waiting');
  const top = soon.filter((c) => c.waiting).sort((a, b) => b.waiting - a.waiting).slice(0, 5);
  const name = (id: string) => (cs.find((c) => c.id === id) || { name: id }).name;
  const order = cs.slice().sort((a, b) => (a.status === 'live' ? 0 : 1) - (b.status === 'live' ? 0 : 1) || b.waiting - a.waiting || a.tier - b.tier || a.name.localeCompare(b.name));
  const rows = wl.filter((w) => filter === 'all' || w.city_id === filter);
  const setStatus = (c: City, status: string, text: string) => openConfirm(overlay, { title: `${status === 'hidden' ? 'Hide' : 'Change'} ${c.name}?`, label: 'Yes', done: text, run: () => API.adminSetCityStatus(c.id, status), onDone: done });

  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Cities & waiting list</T>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <Kpi label="Live cities" value={live.length} sub={live.map((c) => c.name).join(', ')} />
        <Kpi label="Launching soon" value={soon.length} />
        <Kpi label="People waiting" value={wait.length} sub={`across ${new Set(wait.map((w) => w.city_id)).size} cities`} />
        <Kpi label="DSAs & TIPs outside live cities" value={soon.reduce((a, c) => a + c.partners, 0)} sub="registered early" />
      </Row>
      <Card pad={14}>
        <T w={800}>Where to launch next</T>
        <T s={13} c={colors.muted}>
          {(top.length ? `Most people waiting: ${top.map((c) => `${c.name} (${c.waiting})`).join(', ')}.` : 'No one on the waiting list yet.') + ' Before launching a city, add its PIN codes and coverage in Locations and activate at least one DSA and TIP there.'}
        </T>
        <Button testID="city-add" small variant="ghost" label="Add city / town" onPress={() => overlay.open(<AddCity onDone={done} />, 'city-add')} />
      </Card>

      {order.map((c) => (
        <Card key={c.id} gap={5} pad={14}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T w={800} raw style={{ flex: 1 }}>{c.name}</T>
            <StatusPill c={c} />
          </Row>
          {c.district && c.district !== c.name ? <T s={12.5} c={colors.muted} raw>{`${c.district} district`}</T> : null}
          <T s={13.5}>{`Waiting: `}<T s={13.5} w={800} raw>{c.waiting}</T>{c.notified ? <T s={12.5} c={colors.muted} raw>{`  (${c.notified} notified)`}</T> : null}{`  ·  DSAs & TIPs: `}<T s={13.5} w={800} raw>{c.partners}</T>{`  ·  PIN codes: `}<T s={13.5} w={800} raw>{c.pins}</T></T>
          <Row gap={8} style={{ marginTop: 4 }}>
            {c.status !== 'live' ? <Button testID={`city-launch-${c.id}`} small label="Launch" onPress={() => overlay.open(<LaunchCity c={c} onDone={done} />, 'city-launch-' + c.id)} /> : null}
            {c.waiting || c.notified ? <Button small variant="ghost" label="Waiting list" onPress={() => setFilter(c.id)} /> : null}
            {c.status === 'soon' ? <Button small variant="ghost" label="Hide" onPress={() => setStatus(c, 'hidden', 'City hidden from the website.')} /> : c.status === 'hidden' ? <Button small variant="ghost" label="Show" onPress={() => setStatus(c, 'soon', 'City set to launching soon.')} /> : <Button small variant="ghost" label="Back to soon" onPress={() => setStatus(c, 'soon', 'City set to launching soon.')} />}
          </Row>
        </Card>
      ))}

      <T f="display" s={18} w={700}>Waiting list</T>
      <Select
        label="Filter waiting list by city"
        value={filter}
        onChange={setFilter}
        options={[{ value: 'all', label: `All cities (${wl.length})` }, ...cs.filter((c) => wl.some((w) => w.city_id === c.id)).map((c) => ({ value: c.id, label: `${c.name} (${wl.filter((w) => w.city_id === c.id).length})` }))]}
      />
      {rows.length ? (
        <LocalList<Waiter>
          items={rows}
          text={(w) => `${w.name} ${w.phone} ${name(w.city_id)}`}
          render={(w) => (
            <Card key={w.id} gap={4} pad={14}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T w={800} raw style={{ flex: 1 }}>{w.name}</T>
                <Pill label={w.status === 'notified' ? 'Told at launch' : w.status === 'converted' ? 'Booked' : 'Waiting'} tone={w.status === 'waiting' ? 'blue' : 'ok'} />
              </Row>
              <T s={13} c={colors.muted} raw>{`${fmtPh(w.phone)} · ${name(w.city_id)} · PIN ${w.pincode || '—'}`}</T>
              <T s={13} c={colors.muted}>{`${PRODUCT_NAME[w.interest || ''] || w.interest || '—'} · ${fdate(w.created_at)}`}</T>
              <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(w.phone, `Namaste ${w.name}, Connect Bhai here about your city ${name(w.city_id)}.`)} />
            </Card>
          )}
        />
      ) : (
        <Empty>
          <T w={800} center>{`No one on the waiting list${filter === 'all' ? '' : ' for ' + name(filter)} yet.`}</T>
          <T c={colors.muted} center>People join from the home page when they choose a city that is not live yet.</T>
        </Empty>
      )}
    </Section>
  );
}
