/* TIP > Leads (T2 to T4): one list for leads, installs (Booked) and customers (Installed), filtered by status, with Call /
   WhatsApp, Update, Add Care plan, Schedule booking, Install, Mark paid and Manage modem
   (frontend/src/components/portal/TipDashboard.jsx, Leads). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, LEAD } from '../../lib/api/base';
import type { Lead } from '../../lib/api/types';
import { errMsg } from '../../lib/forms';
import { callPhone, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Chip, LinkButton, LoadError, Notice, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { planLine } from '../admin/dialogs';
import { usePullRefresh } from '../dashboard/refresh';
import { leadTone, openBook, openInstall, openLead } from '../leads/dialogs';
import { PaySuccess } from '../payments/dialogs';
import { openMarkPaid } from './MarkPaid';

const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');
type Stats = { leads: Record<string, number>; leads_total: number };

function AddCarePlan({ id, onDone }: { id: string; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  return (
    <Button
      testID={`care-add-${id}`}
      small
      variant="soft"
      label="Add Care plan"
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

function LeadCard({ l, reload, go }: { l: Lead; reload: () => void; go: (tab: string) => void }) {
  const overlay = useOverlay();
  const open = ['assigned', 'contacted', 'follow_up'].includes(l.status);
  const simple = ['sim', 'ott'].includes(l.product);
  return (
    <Card gap={5} pad={14}>
      <Row wrap={false} style={{ justifyContent: 'space-between' }}>
        <T f="mono" s={12} c={colors.muted} raw>{`${l.ref_code}${l.dsa ? ' · DSA ' + l.dsa.name : ''}`}</T>
        <Pill label={LEAD[l.status] || l.status} tone={leadTone(l.status)} />
      </Row>
      <T w={800} raw>{l.name}</T>
      <T s={13} c={colors.muted} raw>{fmtPh(l.phone)}</T>
      <Row gap={8}>
        <Button small variant="soft" label="Call" onPress={() => callPhone(l.phone)} />
        <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(l.phone, `Namaste ${l.name}, this is about your Connect Bhai request ${l.ref_code}`)} />
      </Row>
      <T s={13.5} raw>{[l.pincode, l.area].filter(Boolean).join(', ')}</T>
      <T s={13.5} c={colors.muted}>{`${planLine(l.plan)}${l.payment ? ' · Paid' : ''}`}</T>
      <T s={13} c={colors.muted}>{`Telephone no. ${l.telephone_no || '—'} · Order no. ${l.order_no || '—'}`}</T>
      {l.status === 'installed' ? (
        <Row>
          <T s={13} c={colors.muted}>Care plan</T>
          <Pill label={l.care_plan ? 'Active' : 'Not active'} tone={l.care_plan ? 'ok' : 'grey'} />
        </Row>
      ) : null}
      <T s={13} c={colors.muted}>{`Requested ${fdate(l.created_at)}`}</T>
      <Row gap={8} style={{ marginTop: 4 }}>
        <Button testID={`lead-open-${l.id}`} small variant="soft" label={open ? 'Update' : 'Details'} onPress={() => openLead(overlay, l.id, reload)} />
        {l.status === 'installed' && !l.care_plan ? <AddCarePlan id={l.id} onDone={reload} /> : null}
        {open && !simple ? <Button testID={`lead-book-${l.id}`} small label="Schedule booking" onPress={() => openBook(overlay, l.id, reload)} /> : null}
        {l.status === 'booked' && l.booking && l.booking.id ? <Button testID={`lead-install-${l.id}`} small label="Install" onPress={() => openInstall(overlay, String(l.booking!.id), reload)} /> : null}
        {['booked', 'installed'].includes(l.status) && !l.payment && l.plan && Number(l.plan.price_monthly) > 0 ? <Button testID={`lead-paid-${l.id}`} small variant="soft" label="Mark paid" onPress={() => openMarkPaid(overlay, l.id, reload)} /> : null}
        {l.status === 'installed' ? <Button small variant="soft" label="Manage modem" onPress={() => go('careplan')} /> : null}
      </Row>
    </Card>
  );
}

export default function Leads({ pins, initialFilter, go }: { pins: string; initialFilter?: string; go: (tab: string) => void }) {
  const [filter, setFilter] = useState(initialFilter || 'all');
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
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const L = data.leads;
  const open = (L.new || 0) + (L.contacted || 0) + (L.follow_up || 0) + (L.booked || 0);
  const F: [string, string, number][] = [
    ['all', 'All', data.leads_total], ['open', 'Open', open], ['assigned', 'New to call', L.assigned || 0], ['contacted', 'Contacted', L.contacted || 0],
    ['follow_up', 'Follow-up', L.follow_up || 0], ['booked', 'Booked', L.booked || 0], ['installed', 'Installed', L.installed || 0], ['lost', 'Lost', L.lost || 0],
  ];
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <T f="display" s={24} w={700} accessibilityRole="header">Leads</T>
        <T s={14} c={colors.muted}>Your installations (Booked) and your customers (Installed). A DSA calls and books each lead; once it is booked and assigned to you, you install it.</T>
        {pins ? <T s={13} c={colors.muted}>{`Your PIN codes: `}<T s={13} w={700} raw>{pins}</T></T> : null}
      </View>
      {filter === 'installed' ? (
        <>
          <Notice info text="Enter the ONT serial when you complete an installation and keep the modem linked to Genie, so the customer stays on the Care plan." />
          <LinkButton label="Manage modems" onPress={() => go('careplan')} />
        </>
      ) : null}
      <Row gap={6}>
        {F.filter(([k, , n]) => !['assigned', 'contacted', 'follow_up'].includes(k) || n > 0 || filter === k).map(([k, label, n]) => (
          <Chip key={k} selected={filter === k} label={`${label} (${n})`} onPress={() => setFilter(k)} />
        ))}
      </Row>
      <ServerList<Lead>
        label="Search leads"
        depsKey={`${filter}|${tick}`}
        empty="No leads in this list."
        load={(page, limit, q) => API.pageLeads({ status: filter, page, limit, q })}
        render={(l) => <LeadCard key={l.id} l={l} reload={bump} go={go} />}
      />
    </Section>
  );
}
