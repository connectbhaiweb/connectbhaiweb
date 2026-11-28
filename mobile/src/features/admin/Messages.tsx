/* Admin > WhatsApp log (M15): every WhatsApp message the system sent, paged and searchable
   (frontend/src/lib/connectbhai/ui.js, adminMessages). */
import { useState } from 'react';

import { API } from '../../lib/api';
import { fdt } from '../../lib/api/base';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { usePullRefresh } from '../dashboard/refresh';
import { Card, Pill, Row, Section, type Tone } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';

type Note = Awaited<ReturnType<typeof API.pageMessages>>['items'][number];
const WA_NAME: Record<string, string> = {
  cb_request_received: 'Request received', cb_new_lead: 'New lead (DSA / TIP)', cb_install_scheduled: 'Installation scheduled', cb_installed: 'Installed', cb_new_ticket: 'New ticket (TIP)',
  cb_ticket_update: 'Ticket update', cb_payment_due: 'Payment due', cb_payment_received: 'Payment receipt', cb_partner_approved: 'DSA / TIP approved', cb_router_offline: 'Router offline',
  cb_router_offline_tip: 'Router offline (TIP)', cb_wifi_changed: 'Wi-Fi changed', cb_modem_restarted: 'Modem restarted', cb_new_message: 'New chat message',
  cb_partner_registered: 'Registration confirmed (DSA / TIP)', cb_partner_credentials: 'Login details (DSA / TIP)', cb_login_created: 'Login created (team)',
  cb_password_reset: 'Password reset by admin', cb_password_changed: 'Password changed', cb_waitlist_joined: 'Joined city waiting list', cb_city_launched: 'City launched (waiting list)',
};

export default function Messages() {
  const [tick, setTick] = useState(0);
  useAutoRefresh(() => setTick((n) => n + 1));
  usePullRefresh(async () => setTick((n) => n + 1), false);
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">WhatsApp log</T>
      <ServerList<Note>
        label="Search messages"
        depsKey={`m|${tick}`}
        empty="No messages yet."
        load={(page, limit, q) => API.pageMessages({ page, limit, q })}
        render={(n) => {
          const tone: Tone = n.status === 'sent' ? 'ok' : n.status === 'failed' ? 'bad' : 'warn';
          return (
            <Card key={n.id} gap={4} pad={14}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T s={12.5} c={colors.muted} raw>{fdt(n.created_at)}</T>
                <Pill label={n.status} tone={tone} />
              </Row>
              <T f="mono" s={13} raw>{n.to_phone}</T>
              <T w={800}>{WA_NAME[n.template] || n.template}</T>
              <T f="mono" s={11.5} c={colors.muted} raw>{n.template}</T>
              {n.params && n.params.length ? <T s={13} raw>{n.params.join(' · ')}</T> : null}
              {n.simulated ? <T s={12} c={colors.muted}>Simulated</T> : null}
            </Card>
          );
        }}
      />
    </Section>
  );
}
