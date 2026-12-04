/* Admin > Providers (M7): the list, Add / Edit provider, Hide / Show (frontend/src/lib/connectbhai/ui.js, tab "providers"). */
import { useState } from 'react';

import { API } from '../../lib/api';
import { KIND } from '../../lib/api/base';
import type { Provider } from '../../lib/api/types';
import { useForm } from '../../lib/forms';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input, Select } from '../../ui/forms';
import { Button, Card, Empty, LoadError, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { View } from 'react-native';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';

function ProviderForm({ p, onDone }: { p?: Provider; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ name: p?.brand || p?.name || '', kind: p?.kind || 'local_isp', website: p?.website || '' });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title={p ? 'Edit provider' : 'Add provider'} />
      <Input label="Provider name" value={v.name} onChangeText={(x) => set('name', x)} error={e.name} />
      <Select label="Type" value={v.kind} onChange={(x) => set('kind', x)} options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} />
      <Input label="Website (optional)" value={v.website} onChangeText={(x) => set('website', x)} autoCapitalize="none" keyboardType="url" />
      <Button
        testID="provider-save"
        label="Save provider"
        busy={busy}
        block
        onPress={() => {
          if (!check({ name: v.name.trim().length < 2 ? 'Enter the provider name.' : '' })) return;
          guard(async () => {
            await API.saveProvider({ id: p?.id, name: v.name, kind: v.kind, website: v.website } as { id?: string; name: string });
            overlay.close();
            overlay.toast('Provider saved.');
            onDone();
          });
        }}
      />
    </View>
  );
}

function ToggleButton({ p, onDone }: { p: Provider; onDone: () => void }) {
  const [busy, guard] = useGuard();
  return <Button small variant="ghost" label={p.is_active ? 'Hide' : 'Show'} busy={busy} onPress={() => guard(async () => { await API.toggleProvider(p.id); onDone(); })} />;
}

export default function Providers() {
  const overlay = useOverlay();
  const { data, error, loading, reload, refresh, refreshing } = useLoad(() => API.adminProviders(), []);
  const [, setN] = useState(0);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={80} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;
  const done = () => {
    setN((n) => n + 1);
    reload(true);
  };
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T f="display" s={24} w={700} accessibilityRole="header">Providers</T>
        <Button testID="provider-add" small label="Add provider" onPress={() => overlay.open(<ProviderForm onDone={done} />, 'provider-new')} />
      </Row>
      {data.length ? (
        data.map((p) => (
          <Card key={p.id} gap={5} pad={14}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T w={800} raw style={{ flex: 1 }}>{p.name}</T>
              {p.is_active ? <Pill label="Active" tone="ok" /> : <Pill label="Hidden" tone="grey" />}
            </Row>
            <T s={13} c={colors.muted}>{KIND[p.kind] || p.kind}</T>
            <T s={13} c={colors.muted} raw>{p.website || '—'}</T>
            <Row gap={8} style={{ marginTop: 4 }}>
              <Button small variant="ghost" label="Edit" onPress={() => overlay.open(<ProviderForm p={p} onDone={done} />, 'provider-' + p.id)} />
              <ToggleButton p={p} onDone={done} />
            </Row>
          </Card>
        ))
      ) : (
        <Empty><T w={800}>No providers yet.</T></Empty>
      )}
    </Section>
  );
}
