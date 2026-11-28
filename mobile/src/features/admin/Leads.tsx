/* Admin > Leads (M3): auto-assign switch, where leads come from, area and status filters, and the paged list of leads with
   Assign / Reassign DSA or TIP, Open, Edit, Delete, Buy Care plan, Schedule booking, Install and Make connection
   (frontend/src/lib/connectbhai/ui.js, tab "leads"). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, LEAD } from '../../lib/api/base';
import type { Lead } from '../../lib/api/types';
import { callPhone, openUrl, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Select } from '../../ui/forms';
import { Button, Card, Chip, LinkButton, LoadError, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { PaySuccess } from '../payments/dialogs';
import { usePullRefresh } from '../dashboard/refresh';
import { leadTone, openBook, openDeleteLead, openEditLead, openInstall, openLead } from '../leads/dialogs';
import { openAssign, planLine } from './dialogs';

const BSNL_PORTAL = 'https://wsc.cdr.bsnl.co.in/portal/';
const KEYS = Object.keys(LEAD).filter((k) => k !== 'assigned');
const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');

type Stats = { leads_total: number; leads: Record<string, number>; top_pins: { pincode: string; areas?: string[]; leads: number; installs: number }[] };

function BuyCarePlan({ id, onDone }: { id: string; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  return (
    <Button
      small
      variant="soft"
      label="Buy Care plan"
      busy={busy}
      onPress={() =>
        guard(async () => {
          const charge = await API.carePlanCharge(id);
          onDone();
          overlay.open(<PaySuccess charge={charge} />, 'pay-ok');
        }, { timeout: 15 * 60 * 1000 })
      }
    />
  );
}

function LeadCard({ l, area, reload }: { l: Lead; area: string; reload: () => void }) {
  const overlay = useOverlay();
  const closed = ['installed', 'lost'].includes(l.status);
  const assignLabel = l.status === 'booked' ? (l.tip ? 'Change TIP' : 'Assign TIP') : l.dsa ? 'Reassign DSA' : 'Assign DSA';
  const canBook = (l.dsa || l.tip) && ['assigned', 'contacted', 'follow_up'].includes(l.status);
  const canInstall = l.tip && l.booking && ['scheduled', 'in_progress'].includes(l.booking.status);
  return (
    <Card gap={6} pad={14}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T f="mono" s={12} c={colors.muted} raw>{`${l.ref_code} · ${fdate(l.created_at)}`}</T>
        <Pill label={LEAD[l.status] || l.status} tone={leadTone(l.status)} />
      </Row>
      <T w={800} raw>{l.name}</T>
      <T s={13} c={colors.muted} raw>{[fmtPh(l.phone), l.email].filter(Boolean).join(' · ')}</T>
      <Row gap={8}>
        <Button small variant="soft" label="Call" onPress={() => callPhone(l.phone)} />
        <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(l.phone)} />
      </Row>
      <T s={13.5} raw>{`PIN ${l.pincode} · ${l.area || area || '—'}`}</T>
      <T s={13.5} c={colors.muted}>{l.plan ? planLine(l.plan) : 'Callback'}</T>
      <T s={13.5}>{`DSA: `}<T s={13.5} w={700} raw>{(l.dsa && l.dsa.name) || '—'}</T>{`  ·  TIP: `}<T s={13.5} w={700} raw>{(l.tip && l.tip.name) || '—'}</T></T>
      {l.telephone_no || l.order_no ? <T s={13} c={colors.muted} raw>{`Telephone no. ${l.telephone_no || '—'} · Order no. ${l.order_no || '—'}`}</T> : null}
      {l.status === 'installed' ? <Row><T s={13} c={colors.muted}>Care plan</T><Pill label={l.care_plan ? 'Active' : 'Not active'} tone={l.care_plan ? 'ok' : 'warn'} /></Row> : null}
      <Row gap={8} style={{ marginTop: 4 }}>
        {!closed ? <Button testID={`lead-assign-${l.id}`} small label={assignLabel} onPress={() => openAssign(overlay, l, reload)} /> : null}
        <Button testID={`lead-open-${l.id}`} small variant="ghost" label="Open" onPress={() => openLead(overlay, l.id, reload)} />
        <Button small variant="ghost" label="Edit" onPress={() => openEditLead(overlay, l.id, reload)} />
        <Button small variant="danger" label="Delete" onPress={() => openDeleteLead(overlay, l, reload)} />
        {l.status === 'installed' && !l.care_plan ? <BuyCarePlan id={l.id} onDone={reload} /> : null}
        {canBook ? <Button small variant="ghost" label="Schedule booking" onPress={() => openBook(overlay, l.id, reload)} /> : null}
        {canInstall && l.booking ? <Button small variant="ghost" label="Install" onPress={() => openInstall(overlay, l.booking!.id, reload)} /> : null}
        <Button small variant="soft" label="Make connection" onPress={() => openUrl(BSNL_PORTAL)} />
      </Row>
    </Card>
  );
}

export default function Leads({ initialFilter }: { initialFilter?: string }) {
  const overlay = useOverlay();
  const [filter, setFilter] = useState(initialFilter && (KEYS.includes(initialFilter) || initialFilter === 'all') ? initialFilter : 'all');
  const [zone, setZone] = useState('all');
  const [all, setAll] = useState(false);
  const [tick, setTick] = useState(0);
  const [busy, guard] = useGuard();
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => ({ d: (await API.dashboard({ months: 1, pins: 50 })) as unknown as Stats, s: await API.getSettings() }), []);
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
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;

  const { d, s } = data;
  const auto = Number(s.auto_assign) === 1;
  const pins = d.top_pins;
  const pinName = (pin: string) => {
    const x = pins.find((q) => q.pincode === pin);
    return (x && x.areas && x.areas[0]) || '';
  };
  const top4 = pins.slice(0, 4);
  const maxN = Math.max(1, ...top4.map((r) => r.leads));
  const zoneRows = all ? pins : top4;

  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <Card pad={14}>
        <T w={800}>{`Auto-assign new leads by PIN code is ${auto ? 'ON' : 'OFF'}`}</T>
        <T s={13} c={colors.muted}>
          {auto
            ? 'Each new request goes to the DSA serving that PIN code with the fewest open leads. The DSA calls, follows up and books it; then admin or the DSA assigns the TIP who installs it.'
            : 'Every new request waits here for you to assign it.'}
        </T>
        <Button
          testID="auto-assign"
          small
          variant={auto ? 'ghost' : 'primary'}
          label={`Turn ${auto ? 'off' : 'on'}`}
          busy={busy}
          onPress={() =>
            guard(async () => {
              await API.setAutoAssign(!auto);
              overlay.toast('Auto-assign turned ' + (!auto ? 'on.' : 'off.'));
              bump();
            })
          }
        />
      </Card>

      <Card>
        <T f="display" s={17} w={700}>Where leads come from</T>
        <T s={13} c={colors.muted}>{"All-time leads grouped by the customer's PIN code and area, busiest first."}</T>
        {top4.map((r) => (
          <View key={r.pincode} style={{ gap: 3 }}>
            <Row wrap={false} style={{ justifyContent: 'space-between' }}>
              <T s={13.5} raw>{`${r.pincode}${r.areas && r.areas[0] ? ' · ' + r.areas[0] : ''}`}</T>
              <T s={13.5} w={800} raw>{r.leads}</T>
            </Row>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.grey }}>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.ok, width: `${(r.leads / maxN) * 100}%` }} />
            </View>
          </View>
        ))}
        {zoneRows.map((r) => (
          <Row key={'z' + r.pincode} wrap={false} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
            <View style={{ flex: 1 }}>
              <T w={700} raw>{r.pincode}</T>
              <T s={12.5} c={colors.muted} raw>{`${(r.areas && r.areas[0]) || ''} · ${r.leads} leads · ${r.installs} installed${r.leads ? ` (${Math.round((r.installs / r.leads) * 100)}%)` : ''}`}</T>
            </View>
            <Button small variant="ghost" label={zone === r.pincode ? 'Show all leads' : 'Show these leads'} onPress={() => setZone(zone === r.pincode ? 'all' : r.pincode)} />
          </Row>
        ))}
        {pins.length > 4 ? <LinkButton s={13} label={all ? 'Show top 4 areas only' : `Show the top ${pins.length} areas`} onPress={() => setAll(!all)} /> : null}
      </Card>

      <Select
        label="Area"
        value={zone}
        onChange={setZone}
        options={[{ value: 'all', label: `All areas (${d.leads_total})` }, ...pins.map((r) => ({ value: r.pincode, label: `${r.pincode}${pinName(r.pincode) ? ' · ' + pinName(r.pincode) : ''} · ${r.leads}` }))]}
        hint={zone !== 'all' ? `Showing leads in ${zone}${pinName(zone) ? ' · ' + pinName(zone) : ''}` : undefined}
      />
      <Row gap={6}>
        {['all', ...KEYS].map((k) => (
          <Chip key={k} selected={filter === k} onPress={() => setFilter(k)} label={`${k === 'all' ? 'All' : LEAD[k]}${zone === 'all' ? ` (${k === 'all' ? d.leads_total : d.leads[k] || 0})` : ''}`} />
        ))}
      </Row>

      <ServerList<Lead>
        label="Search leads"
        depsKey={`${filter}|${zone}|${tick}`}
        empty="No leads here."
        load={(page, limit, q) => API.pageLeads({ status: filter, pincode: zone === 'all' ? undefined : zone, page, limit, q })}
        render={(l) => <LeadCard key={l.id} l={l} area={pinName(l.pincode)} reload={bump} />}
      />
    </Section>
  );
}
