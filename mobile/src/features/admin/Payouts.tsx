/* Admin > DSA payouts (M12) and Payout history (M13): approved commissions ready to pay with Record payout, every commission with
   Approve / Reject, and the list of payouts already made (frontend/src/lib/connectbhai/ui.js, tabs "commissions" and "payments"). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { COMM, COMM_TONE, fdate, inr } from '../../lib/api/base';
import { useForm } from '../../lib/forms';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input, Select } from '../../ui/forms';
import { Button, Card, LoadError, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { openConfirm } from './dialogs';

type Commission = Awaited<ReturnType<typeof API.pageCommissions>>['items'][number];
type Payable = Awaited<ReturnType<typeof API.payables>>[number];
const METHOD: Record<string, string> = { upi: 'UPI', bank_transfer: 'Bank transfer', bank: 'Bank transfer', cheque: 'Cheque', cash: 'Cash', other: 'Other' };

function RecordPayout({ x, onDone }: { x: Payable; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ method: 'upi', reference: '' });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Record payout" sub={`${x.partner.name} · ${x.count} approved commission(s) · ${inr(x.total)}`} />
      <Select label="Method" value={v.method} onChange={(m) => set('method', m)} options={[{ value: 'upi', label: 'UPI' }, { value: 'bank', label: 'Bank transfer' }, { value: 'cheque', label: 'Cheque' }, { value: 'cash', label: 'Cash' }]} />
      <Input label="Reference (UTR / cheque no.)" value={v.reference} onChangeText={(r) => set('reference', r)} error={e.reference} />
      <Button
        testID="payout-save"
        label="Mark as paid"
        busy={busy}
        block
        onPress={() => {
          if (!check({ reference: v.reference.trim().length < 3 ? 'Enter the payment reference.' : '' })) return;
          guard(async () => {
            await API.recordPayment(x.partner_id, x.ids as string[], v.method, v.reference.trim());
            overlay.close();
            overlay.toast('Payment recorded.');
            onDone();
          });
        }}
      />
    </View>
  );
}

export function Payouts() {
  const overlay = useOverlay();
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(() => API.payables(), []);
  const bump = () => {
    setTick((n) => n + 1);
    reload(true);
  };
  useAutoRefresh(bump);
  usePullRefresh(async () => {
    setTick((n) => n + 1);
    await refresh();
  }, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={100} /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">DSA payouts</T>
      {data.length ? (
        <Card>
          <T f="display" s={17} w={700}>Ready to pay</T>
          {data.map((x) => (
            <View key={x.partner_id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T w={800} raw>{x.partner.name}</T>
                <T w={800} raw>{inr(x.total)}</T>
              </Row>
              <T s={13} c={colors.muted}>{`${x.count} approved`}</T>
              <Button testID={`payout-${x.partner_id}`} small label="Record payout" onPress={() => overlay.open(<RecordPayout x={x} onDone={bump} />, 'payout-' + x.partner_id)} />
            </View>
          ))}
        </Card>
      ) : null}
      <ServerList<Commission>
        label="Search payouts"
        depsKey={`all|${tick}`}
        empty="No commissions yet."
        load={(page, limit, q) => API.pageCommissions({ page, limit, q })}
        render={(c) => {
          const pname = c.partner ? c.partner.name : '';
          const ptype = c.partner ? c.partner.type : '';
          const tone = (COMM_TONE[c.status] === 'warn' ? 'warn' : COMM_TONE[c.status] === 'blue' ? 'blue' : COMM_TONE[c.status] === 'ok' ? 'ok' : COMM_TONE[c.status] === 'bad' ? 'bad' : 'grey') as Tone;
          return (
            <Card key={c.id} gap={5} pad={14}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T w={800} raw style={{ flex: 1 }}>{pname}</T>
                <Pill label={COMM[c.status] || c.status} tone={tone} />
              </Row>
              <T s={12.5} c={colors.muted} raw>{`${ptype.toUpperCase()} · ${c.booking ? c.booking.ref_code : ''} · ${fdate(c.created_at)}`}</T>
              <T s={14}>{`Amount `}<T s={14} w={800} raw>{inr(c.amount)}</T></T>
              {c.status === 'pending' ? (
                <Row gap={8} style={{ marginTop: 4 }}>
                  <Button small variant="soft" label="Approve" onPress={() => openConfirm(overlay, { title: 'Approve this commission?', text: `${pname}: ${inr(c.amount)}`, label: 'Approve', done: 'Commission approved.', run: () => API.setCommission(c.id, 'approved'), onDone: bump })} />
                  <Button small variant="danger" label="Reject" onPress={() => openConfirm(overlay, { title: 'Reject this commission?', text: `${pname}: ${inr(c.amount)}`, label: 'Reject', danger: true, done: 'Commission rejected.', run: () => API.setCommission(c.id, 'rejected'), onDone: bump })} />
                </Row>
              ) : null}
            </Card>
          );
        }}
      />
    </Section>
  );
}

export function PayoutHistory() {
  const [tick, setTick] = useState(0);
  useAutoRefresh(() => setTick((n) => n + 1));
  usePullRefresh(async () => setTick((n) => n + 1), false);
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Payout history</T>
      <ServerList<Commission & { paid_at?: string; paid_mode?: string; method?: string; paid_reference?: string; reference?: string }>
        label="Search payouts"
        depsKey={`paid|${tick}`}
        empty="No payments recorded."
        load={(page, limit, q) => API.pageCommissions({ status: 'paid', page, limit, q }) as never}
        render={(p) => (
          <Card key={p.id} gap={4} pad={14}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T w={800} raw style={{ flex: 1 }}>{(p.partner ? p.partner.name : '')}</T>
              <T w={800} raw>{inr(p.amount)}</T>
            </Row>
            <T s={13} c={colors.muted} raw>{`${fdate(p.paid_at)} · ${METHOD[p.paid_mode || p.method || ''] || p.paid_mode || p.method || ''}`}</T>
            <T f="mono" s={12.5} c={colors.muted} raw>{p.paid_reference || p.reference || ''}</T>
          </Card>
        )}
      />
    </Section>
  );
}
