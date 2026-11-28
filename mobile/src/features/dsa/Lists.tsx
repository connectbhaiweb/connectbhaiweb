/* DSA > Installs (P6), My customers (P7), Commission (P8) and Tickets (P9): the agent's paged lists
   (frontend/src/lib/connectbhai/ui.js, renderDSA; frontend/src/components/portal/DsaDashboard.jsx). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { BOOK, BOOK_TONE, COMM, COMM_TONE, fdate, inr } from '../../lib/api/base';
import type { FullBooking, Lead } from '../../lib/api/types';
import { errMsg } from '../../lib/forms';
import { callPhone, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Empty, LoadError, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { LocalList, ServerList } from '../../ui/list';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { planLine } from '../admin/dialogs';
import { openChat } from '../chat/ChatTab';
import { usePullRefresh } from '../dashboard/refresh';

const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');
const tone = (t?: string) => (t === 'warn' || t === 'blue' || t === 'ok' || t === 'bad' ? t : 'grey') as Tone;
type Commission = Awaited<ReturnType<typeof API.pageCommissions>>['items'][number];

const useTick = () => {
  const [tick, setTick] = useState(0);
  useAutoRefresh(() => setTick((n) => n + 1));
  return tick;
};

/** A list tick that the pull gesture also moves. */
const usePullTick = () => {
  const [tick, setTick] = useState(0);
  useAutoRefresh(() => setTick((n) => n + 1));
  usePullRefresh(async () => setTick((n) => n + 1), false);
  return tick;
};

export function Installs() {
  const overlay = useOverlay();
  const tick = usePullTick();
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Installation status</T>
      <ServerList<FullBooking>
        label="Search installations"
        depsKey={`b|${tick}`}
        empty="No installations yet."
        load={(page, limit, q) => API.pageBookings({ page, limit, q })}
        render={(b) => (
          <Card key={b.id} gap={5} pad={14}>
            <Row wrap={false} style={{ justifyContent: 'space-between' }}>
              <T w={800} raw style={{ flex: 1 }}>{b.lead.name}</T>
              <Pill label={BOOK[b.status] || b.status} tone={tone(BOOK_TONE[b.status])} />
            </Row>
            <T f="mono" s={12.5} c={colors.muted} raw>{b.ref_code}</T>
            <T s={13.5} raw>{fmtPh(b.lead.phone)}</T>
            <T s={13.5} c={colors.muted}>{planLine(b.plan)}</T>
            <T s={13.5}>{`Scheduled `}<T s={13.5} w={700} raw>{fdate(b.scheduled_date)}</T></T>
            {b.tip ? <T s={13.5}>{`TIP `}<T s={13.5} w={700} raw>{b.tip.name}</T></T> : null}
            <Row gap={8}>
              <Button small variant="soft" label="Call" onPress={() => callPhone(b.lead.phone)} />
              <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(b.lead.phone)} />
              <Button small variant="ghost" label="Chat" onPress={() => openChat(overlay, 'lead:' + b.lead.id)} />
              {b.tip && b.tip.phone ? <Button small variant="ghost" label="Call installer" onPress={() => callPhone(b.tip!.phone)} /> : null}
            </Row>
          </Card>
        )}
      />
    </Section>
  );
}

type CustomerRow = Lead & { comm?: Commission };
export function Customers({ pins }: { pins: string }) {
  const tick = usePullTick();
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">My customers</T>
      <T s={14} c={colors.muted}>Everyone you brought to Connect Bhai who is now connected.</T>
      {pins ? <T s={13} c={colors.muted}>{`Your PIN codes: `}<T s={13} w={700} raw>{pins}</T></T> : null}
      <ServerList<CustomerRow>
        label="Search customers"
        depsKey={`c|${tick}`}
        empty="No installed customers yet. They appear here once the installer completes the installation."
        load={async (page, limit, q) => {
          const r = await API.pageLeads({ status: 'installed', page, limit, q });
          const cm = r.items.length ? (await API.pageCommissions({ limit: 100, lead_ids: r.items.map((l) => l.id).join(',') })).items : [];
          return { ...r, items: r.items.map((l) => ({ ...l, comm: cm.find((c) => c.lead_id === l.id || (l.booking && c.booking_id === String(l.booking.id))) })) };
        }}
        render={(l) => (
          <Card key={l.id} gap={5} pad={14}>
            <T w={800} raw>{l.name}</T>
            <T f="mono" s={12.5} c={colors.muted} raw>{l.ref_code}</T>
            <T s={13.5} raw>{[l.pincode, l.area].filter(Boolean).join(', ')}</T>
            <T s={13.5} c={colors.muted}>{planLine(l.plan)}</T>
            <T s={13.5}>{`Installed `}<T s={13.5} w={700} raw>{fdate(l.booking && l.booking.installed_at)}</T></T>
            {l.comm ? <Pill label={`${inr(l.comm.amount)} · ${COMM[l.comm.status] || l.comm.status}`} tone={tone(COMM_TONE[l.comm.status])} /> : null}
            <Row gap={8}>
              <Button small variant="soft" label="Call" onPress={() => callPhone(l.phone)} />
              <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(l.phone, `Namaste ${l.name}, this is your Connect Bhai agent.`)} />
            </Row>
          </Card>
        )}
      />
    </Section>
  );
}

export function CommissionTab() {
  const tick = useTick();
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => (await API.dashboard({ months: 1 })) as unknown as { commission: { pending: number; approved: number; paid: number }; commission_count: number }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading && !data) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={140} /></Section>;
  if (!data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const C = data.commission;
  const kpi = (label: string, value: string, sub?: string) => (
    <View style={{ width: '48.5%' }}>
      <Card pad={14} gap={2}>
        <T s={12.5} c={colors.muted} w={600}>{label}</T>
        <T f="display" s={22} w={800} c={colors.blue} raw>{value}</T>
        {sub ? <T s={12} c={colors.muted}>{sub}</T> : null}
      </Card>
    </View>
  );
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">My earnings</T>
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        {kpi('Pending approval', inr(C.pending))}
        {kpi('Approved', inr(C.approved), 'awaiting payment')}
        {kpi('Paid', inr(C.paid))}
        {kpi('Installs', String(data.commission_count))}
      </Row>
      <ServerList<Commission>
        label="Search earnings"
        depsKey={`m|${tick}`}
        empty="No commissions yet. Commissions are created when an installation is completed."
        load={(page, limit, q) => API.pageCommissions({ page, limit, q })}
        render={(c) => (
          <Card key={c.id} gap={4} pad={14}>
            <Row wrap={false} style={{ justifyContent: 'space-between' }}>
              <T w={800} raw style={{ flex: 1 }}>{c.booking && c.booking.lead ? c.booking.lead.name : ''}</T>
              <Pill label={COMM[c.status] || c.status} tone={tone(COMM_TONE[c.status])} />
            </Row>
            <T f="mono" s={12.5} c={colors.muted} raw>{c.booking ? c.booking.ref_code : ''}</T>
            <T s={13.5}>{`Installed `}<T s={13.5} w={700} raw>{fdate(c.created_at)}</T></T>
            <T s={14}>{`Amount `}<T s={14} w={800} raw>{inr(c.amount)}</T></T>
          </Card>
        )}
      />
    </Section>
  );
}

export function Tickets() {
  const overlay = useOverlay();
  const { data, error, loading, reload, refresh, refreshing } = useLoad(() => API.myThreads(), []);
  useAutoRefresh(() => reload(true), 10000);
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={80} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const list = data.filter((t) => t.last);
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Tickets</T>
      <T s={14} c={colors.muted}>Messages and issues from your customers, the installer and Connect Bhai. Complaints are fixed by the installer; you see every update here.</T>
      {list.length ? (
        <LocalList
          items={list}
          text={(t) => `${t.title} ${t.last ? t.last.body : ''}`}
          render={(t) => (
            <Card key={t.id} gap={3} pad={14}>
              <Row wrap={false} style={{ justifyContent: 'space-between' }}>
                <T w={800} raw style={{ flex: 1 }}>{t.title}</T>
                {t.unread ? <Pill label={`${t.unread} new`} tone="bad" /> : null}
              </Row>
              <T s={13} c={colors.muted} raw numberOfLines={2}>{`${t.last!.sender_name ? t.last!.sender_name + ': ' : ''}${t.last!.body}`}</T>
              <Button small variant="soft" label="Open chat" onPress={() => openChat(overlay, t.id)} />
            </Card>
          )}
        />
      ) : (
        <Empty><T w={800} center>No messages yet.</T></Empty>
      )}
    </Section>
  );
}
