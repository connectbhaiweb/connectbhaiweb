/* Admin > Team & logins (M6): logins by role (admins, TIPs, DSAs, customers) with Disable / Enable. "Create login" and "Reset
   password" are not in the app: the live API refuses them (frontend/src/lib/connectbhai/ui.js, adminTeam). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { ROLE_NAME, type Role } from '../../lib/api/base';
import { useSession } from '../../lib/session';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { usePullRefresh } from '../dashboard/refresh';
import { Button, Card, Chip, Notice, Pill, Row, Section, type Tone } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { openConfirm } from './dialogs';

type Member = Awaited<ReturnType<typeof API.pageTeam>>['items'][number];
const ROLE_TONE: Record<string, Tone> = { admin: 'bad', tip: 'blue', dsa: 'blue', customer: 'grey' };

function Password({ p }: { p: Member }) {
  const [label, tone]: [string, Tone] = !p.has_password ? ['No password · OTP only', 'grey'] : p.must_change ? ['One-time password issued', 'warn'] : ['Own password set', 'ok'];
  return <Pill label={label} tone={tone} />;
}

function MemberCard({ p, mine, reload }: { p: Member; mine: boolean; reload: () => void }) {
  const overlay = useOverlay();
  const partner = p.partner;
  return (
    <Card gap={5} pad={14}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T w={800} raw style={{ flex: 1 }}>{p.full_name || '—'}</T>
        <Pill label={ROLE_NAME[p.role as Role]} tone={ROLE_TONE[p.role] || 'grey'} />
      </Row>
      {partner && partner.name !== p.full_name ? <T s={12.5} c={colors.muted} raw>{partner.name}</T> : null}
      <T s={13.5} raw>{`Username: ${p.phone || ''}`}</T>
      <T s={13} c={colors.muted} raw>{p.email || '—'}</T>
      <Password p={p} />
      <Row>
        <T s={13} c={colors.muted}>Status</T>
        {p.disabled ? <Pill label="Disabled" tone="bad" /> : <Pill label="Active" tone="ok" />}
      </Row>
      {!mine ? (
        <Button
          small
          variant={p.disabled ? 'ghost' : 'danger'}
          label={p.disabled ? 'Enable' : 'Disable'}
          style={{ marginTop: 4 }}
          onPress={() =>
            openConfirm(overlay, {
              title: p.disabled ? `Enable the login of ${p.full_name || p.phone}?` : `Disable the login of ${p.full_name || p.phone}?`,
              text: p.disabled ? 'They will be able to log in again.' : 'They will not be able to log in until you enable it again.',
              label: p.disabled ? 'Enable' : 'Disable',
              danger: !p.disabled,
              done: p.disabled ? 'Login enabled.' : 'Login disabled.',
              run: () => API.adminSetDisabled(p.id, !p.disabled),
              onDone: reload,
            })
          }
        />
      ) : null}
    </Card>
  );
}

export default function Team() {
  const { user } = useSession();
  const [role, setRole] = useState<Role>('admin');
  const [tick, setTick] = useState(0);
  useAutoRefresh(() => setTick((n) => n + 1));
  usePullRefresh(async () => setTick((n) => n + 1), false);
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Team & logins</T>
      <Notice info text="TIPs and DSAs get their login automatically when they register and pay the fee. Passwords can be changed by each person after they log in." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {([['admin', 'Admins'], ['tip', 'TIPs'], ['dsa', 'DSAs'], ['customer', 'Customers']] as [Role, string][]).map(([k, l]) => (
          <Chip key={k} selected={role === k} label={l} onPress={() => setRole(k)} />
        ))}
      </View>
      <ServerList<Member>
        label="Search logins"
        depsKey={`${role}|${tick}`}
        empty="No users here."
        load={(page, limit, q) => API.pageTeam({ role, page, limit, q })}
        render={(p) => <MemberCard key={p.id} p={p} mine={p.id === user?.id} reload={() => setTick((n) => n + 1)} />}
      />
    </Section>
  );
}
