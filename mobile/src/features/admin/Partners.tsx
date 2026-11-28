/* Admin > DSA & TIP (M5): pending filter, DSA / TIP chips and the paged list with Edit, Approve, Suspend, Activate and Delete
   (frontend/src/lib/connectbhai/ui.js, tab "partners"). "Add DSA / TIP" is not in the app. */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { inr } from '../../lib/api/base';
import type { Partner } from '../../lib/api/mappers';
import { callPhone, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Chip, LinkButton, LoadError, Notice, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { openConfirm } from './dialogs';
import { openDeletePartner, openEditPartner, openPartnerStatus } from './partnerDialogs';

const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');

function Status({ p }: { p: Partner }) {
  const [label, tone, sub]: [string, Tone, string] =
    p.status === 'pending' && p.approved_at
      ? ['Approved · fee due', 'blue', 'Waiting for the registration fee']
      : p.status === 'pending'
        ? ['Pending', 'warn', p.kyc_verified ? 'Awaiting your approval' : 'KYC not verified · awaiting your approval']
        : p.status === 'active'
          ? ['Active', 'ok', 'Can log in and receive leads']
          : ['Suspended', 'bad', 'Login blocked · click Activate to restore'];
  return (
    <View style={{ gap: 2 }}>
      <Pill label={label} tone={tone} />
      <T s={12} c={colors.muted}>{sub}</T>
    </View>
  );
}

function PartnerCard({ p, reload }: { p: Partner; reload: () => void }) {
  const overlay = useOverlay();
  return (
    <Card gap={6} pad={14}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T w={800} raw style={{ flex: 1 }}>{p.name}</T>
        <Chip label={p.type.toUpperCase()} />
      </Row>
      {p.firm ? <T s={13} c={colors.muted} raw>{p.firm}</T> : null}
      <T s={13.5} raw>{[fmtPh(p.phone), p.email].filter(Boolean).join(' · ')}</T>
      <Row gap={8}>
        <Button small variant="soft" label="Call" onPress={() => callPhone(p.phone)} />
        <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(p.phone)} />
      </Row>
      <T s={13} c={colors.muted} raw>{`Service PINs: ${p.service_pincodes || '—'}`}</T>
      <T s={13}>{`${inr(p.commission_per_install)} per install · `}<T s={13} c={colors.muted}>{p.type === 'dsa' ? 'DSA earns' : 'TIP pays + GST'}</T></T>
      <Row>
        <T s={13} c={colors.muted}>KYC</T>
        <Pill label={p.kyc_verified ? 'Verified' : 'Pending'} tone={p.kyc_verified ? 'ok' : 'warn'} />
      </Row>
      <Status p={p} />
      <Row gap={8} style={{ marginTop: 4 }}>
        <Button testID={`partner-edit-${p.id}`} small variant="ghost" label="Edit" onPress={() => openEditPartner(overlay, p.id, reload)} />
        {p.status === 'pending' && !p.approved_at ? (
          <Button
            testID={`partner-approve-${p.id}`}
            small
            variant="soft"
            label="Approve"
            onPress={() => openConfirm(overlay, { title: 'Approve this application?', text: `${p.name} (${p.type.toUpperCase()}) will be able to log in.`, label: 'Approve', done: 'DSA / TIP approved. Registration fee sent on WhatsApp.', run: () => API.approvePartner(p.id), onDone: reload })}
          />
        ) : p.status === 'pending' ? (
          <Button small variant="soft" label="Awaiting fee" disabled />
        ) : p.status === 'suspended' ? (
          <Button small variant="soft" label="Activate" onPress={() => openPartnerStatus(overlay, p, 'active', reload)} />
        ) : (
          <Button small variant="ghost" label="Suspend" onPress={() => openPartnerStatus(overlay, p, 'suspended', reload)} />
        )}
        <Button small variant="danger" label="Delete" onPress={() => openDeletePartner(overlay, p, reload)} />
      </Row>
    </Card>
  );
}

export default function Partners() {
  const [type, setType] = useState<'dsa' | 'tip'>('dsa');
  const [pending, setPending] = useState(false);
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(() => API.adminBadges(), []);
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
  const count = Number(data.pending_partners) || 0;
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <T f="display" s={24} w={700} accessibilityRole="header">DSA & TIP</T>
      </View>
      <Row gap={8}>
        {count ? <Chip selected={pending} label={`${count} pending${pending ? ' · showing only these' : ''}`} onPress={() => setPending(!pending)} /> : <T c={colors.muted}>0 pending</T>}
        {pending ? <LinkButton s={13} label="Show all" onPress={() => setPending(false)} /> : null}
      </Row>
      <Row gap={6}>
        <Chip selected={type === 'dsa'} label="DSAs" onPress={() => setType('dsa')} />
        <Chip selected={type === 'tip'} label="TIPs" onPress={() => setType('tip')} />
      </Row>
      <Notice info text="Account status shows whether a partner can log in. Pending: tap Approve. Active: tap Suspend to stop access. Suspended: tap Activate to restore it. Edit changes details; Delete removes the partner permanently." />
      <ServerList<Partner>
        label="Search DSAs and TIPs"
        depsKey={`${type}|${pending}|${tick}`}
        empty={pending ? 'No pending applications.' : 'No one here yet.'}
        load={(page, limit, q) => API.pagePartners({ type, status: pending ? 'pending' : undefined, page, limit, q })}
        render={(p) => <PartnerCard key={p.id} p={p} reload={bump} />}
      />
    </Section>
  );
}
