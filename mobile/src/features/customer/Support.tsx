/* Customer > Complaints & requests (U5): the tickets raised so far and the form to raise a complaint or service request
   (frontend/src/lib/connectbhai/ui.js, renderCustomer tab "support"). */
import { View } from 'react-native';

import { API } from '../../lib/api';
import { BOOK, fdate, TICKET, TICKET_TONE } from '../../lib/api/base';
import { errMsg, useForm } from '../../lib/forms';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input, Select } from '../../ui/forms';
import { Button, Card, Empty, LoadError, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';

const CATEGORIES = ['No internet', 'Slow speed', 'Frequent disconnection', 'Billing', 'Shift connection', 'Plan change', 'Other'];

function RaiseForm({ connections, onDone }: { connections: { value: string; label: string }[]; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check, reset } = useForm({ type: 'complaint', booking: '', category: 'No internet', description: '' });
  const send = () => {
    const description = v.description.trim();
    if (!check({ booking: v.type === 'complaint' && !v.booking ? 'Choose the connection for a complaint.' : '', description: description.length < 5 ? 'Describe the issue in a few words.' : '' })) return;
    guard(async () => {
      const ref = await API.raiseTicket({ type: v.type, booking_id: v.booking || null, category: v.category, description });
      overlay.toast(`Submitted. Ticket ${ref}.`);
      reset();
      onDone();
    });
  };
  return (
    <Card gap={12}>
      <T f="display" s={17} w={700} accessibilityRole="header">Raise a complaint or service request</T>
      <Select label="Type" value={v.type} onChange={(x) => set('type', x)} options={[{ value: 'complaint', label: 'Complaint' }, { value: 'service_request', label: 'Service request' }]} />
      <Select label="Connection" value={v.booking} onChange={(x) => set('booking', x)} error={e.booking} options={[{ value: '', label: connections.length ? 'Choose connection' : 'No connection yet' }, ...connections]} />
      <Select label="Category" value={v.category} onChange={(x) => set('category', x)} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
      <Input label="Describe the issue" multiline maxLength={1000} placeholder="What is happening and since when?" value={v.description} onChangeText={(x) => set('description', x)} error={e.description} />
      <Button testID="ticket-submit" label="Submit" busy={busy} block onPress={send} />
    </Card>
  );
}

export default function Support() {
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [tickets, bookings] = await Promise.all([API.myTickets(), API.myBookings()]);
    return { tickets, bookings };
  }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={320} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const connections = data.bookings.filter((b) => b.status !== 'cancelled').map((b) => ({ value: b.id, label: `${b.ref_code} · ${b.plan ? b.plan.name : ''} (${BOOK[b.status] || b.status})` }));
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Complaints & requests</T>
      <RaiseForm connections={connections} onDone={() => reload(true)} />
      {data.tickets.length ? (
        data.tickets.map((t) => (
          <Card key={t.id} gap={5} pad={14}>
            <Row wrap={false} style={{ justifyContent: 'space-between' }}>
              <T w={800} raw style={{ flex: 1 }}>{t.category}</T>
              <Pill label={TICKET[t.status] || t.status} tone={(TICKET_TONE[t.status] || 'grey') as Tone} />
            </Row>
            <T f="mono" s={12.5} c={colors.muted} raw>{t.ref_code}</T>
            <T s={14} raw>{t.description}</T>
            <View style={{ gap: 2 }}>
              <T s={13} c={colors.muted}>{t.type === 'complaint' ? 'Complaint' : 'Service request'}</T>
              <T s={13} c={colors.muted}>{`Raised `}<T s={13} w={800} raw>{fdate(t.created_at)}</T></T>
              {t.resolution_note ? <T s={13} c={colors.muted}>{`Update: `}<T s={13} w={800} raw>{t.resolution_note}</T></T> : null}
            </View>
          </Card>
        ))
      ) : (
        <Empty><T w={800} center>No complaints or requests.</T></Empty>
      )}
    </Section>
  );
}
