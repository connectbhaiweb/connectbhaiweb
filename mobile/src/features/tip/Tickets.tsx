/* TIP > Tickets (T8): the service tickets of the TIP's customers and the Update ticket dialog
   (frontend/src/lib/connectbhai/ui.js, tab "tickets" and openTicketStatus). The live API takes the status only. */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, TICKET, TICKET_TONE } from '../../lib/api/base';
import { useForm } from '../../lib/forms';
import { callPhone, whatsApp } from '../../lib/links';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { Select } from '../../ui/forms';
import { Button, Card, Pill, Row, Section, type Tone } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { openChat } from '../chat/ChatTab';
import { usePullRefresh } from '../dashboard/refresh';

const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');
type Overlay = ReturnType<typeof useOverlay>;

function TicketStatus({ id, current, onDone }: { id: string; current: string; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, set } = useForm({ status: current });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Update ticket" />
      <Select label="Status" value={v.status} onChange={(x) => set('status', x)} options={Object.keys(TICKET).map((s) => ({ value: s, label: TICKET[s] }))} />
      <Button
        testID="ticket-status-save"
        label="Save"
        busy={busy}
        block
        onPress={() =>
          guard(async () => {
            await API.updateTicket(id, v.status);
            overlay.close();
            overlay.toast('Ticket updated.');
            onDone?.();
          })
        }
      />
    </View>
  );
}

export const openTicketStatus = (overlay: Overlay, id: string, current: string, onDone?: () => void) => overlay.open(<TicketStatus id={id} current={current} onDone={onDone} />, 'ticket-' + id);

export default function Tickets() {
  const overlay = useOverlay();
  const [tick, setTick] = useState(0);
  useAutoRefresh(() => setTick((n) => n + 1));
  usePullRefresh(async () => setTick((n) => n + 1), false);
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Service tickets</T>
      <ServerList<Awaited<ReturnType<typeof API.pageTickets>>['items'][number]>
        label="Search tickets"
        depsKey={`t|${tick}`}
        empty="No service tickets."
        load={(page, limit, q) => API.pageTickets({ page, limit, q })}
        render={(t) => {
          const lead = t.booking && t.booking.lead;
          return (
            <Card key={t.id} gap={5} pad={14}>
              <Row wrap={false} style={{ justifyContent: 'space-between' }}>
                <T w={800} raw style={{ flex: 1 }}>{t.category}</T>
                <Pill label={TICKET[t.status] || t.status} tone={(TICKET_TONE[t.status] || 'grey') as Tone} />
              </Row>
              <T f="mono" s={12.5} c={colors.muted} raw>{t.ref_code}</T>
              <T s={14} raw>{t.description}</T>
              {lead ? <T s={13.5} raw>{`${lead.name} · ${fmtPh(lead.phone)}`}</T> : null}
              <T s={13} c={colors.muted}>{`Raised `}<T s={13} w={700} raw>{fdate(t.created_at)}</T></T>
              {t.resolution_note ? <T s={13} c={colors.muted}>{`Note: `}<T s={13} w={700} raw>{t.resolution_note}</T></T> : null}
              <Row gap={8}>
                {lead ? <Button small variant="soft" label="Call" onPress={() => callPhone(lead.phone)} /> : null}
                {lead ? <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(lead.phone)} /> : null}
                {t.lead_id ? <Button small variant="ghost" label="Chat" onPress={() => openChat(overlay, 'lead:' + t.lead_id)} /> : null}
                <Button testID={`ticket-update-${t.id}`} small label="Update ticket" onPress={() => openTicketStatus(overlay, t.id, t.status, () => setTick((n) => n + 1))} />
              </Row>
            </Card>
          );
        }}
      />
    </Section>
  );
}
