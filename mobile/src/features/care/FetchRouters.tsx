/* Admin > Care plan > Fetch routers (frontend/src/components/careplan/CarePlan.jsx): loads every modem GenieACS knows and
   every ONU Zabbix reads, in two tabs, with the customer each is linked to, Buy Care plan and Link. Only the fields listed
   in `Routed` are ever shown, so nothing else the server sends (an SNMP trap holds the community string) reaches the screen. */
import { RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdt } from '../../lib/api/base';
import { errMsg } from '../../lib/forms';
import { useLoad } from '../../lib/useLoad';
import { Select } from '../../ui/forms';
import { Button, Card, Chip, Pill, Row } from '../../ui/kit';
import { LocalList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors, radius } from '../../ui/theme';
import { PaySuccess } from '../payments/dialogs';

type Routed = {
  id: string; source?: string; serial: string | null; online: boolean | null; last_inform?: string | null; manufacturer?: string | null; model?: string | null;
  firmware?: string | null; wifi_ssid?: string | null; ip?: string | null; ont_name?: string | null; olt?: string | null; zone?: string | null; read_at?: string | null;
  linked_to: { id: number; ref_code: string; customer_name: string; care_plan_active: boolean } | null;
};
type Fetched = { mock?: boolean; total: number; zabbix_error?: string; items: Routed[] };
type Candidate = { id: string; serial_number: string | null; lead: { ref_code: string; customer_name: string; customer_phone: string } };

const ago = (iso?: string | null) => {
  if (!iso) return '—';
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

const Line = ({ label, value, raw = true }: { label: string; value: string; raw?: boolean }) => (
  <Row gap={4} style={{ maxWidth: '100%' }}>
    <T s={13.5} c={colors.muted}>{label}</T>
    <T s={13.5} w={700} raw={raw} style={{ flexShrink: 1 }}>{value}</T>
  </Row>
);

/** Admin: switch Care plan on for the linked customer (the same charge the Leads list uses), then read the list again. */
function BuyCare({ leadId, onDone }: { leadId: number; onDone: () => Promise<void> }) {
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
          const charge = await API.carePlanCharge(String(leadId));
          overlay.open(<PaySuccess charge={charge} />, 'pay-ok');
          await onDone();
        }, { timeout: 15 * 60 * 1000 })
      }
    />
  );
}

/** Admin: choose the customer this modem belongs to. */
function LinkDialog({ item, onDone }: { item: Routed; onDone: () => Promise<void> }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const [pick, setPick] = useState('');
  const cands = useLoad(async () => (await API.carePlanLinkCandidates()) as Candidate[], []);
  const name = [item.manufacturer, item.model].filter(Boolean).join(' ');
  const link = () =>
    guard(async () => {
      await API.carePlanLink(pick, { source: item.source, serial: item.serial || undefined, id: item.id, model: item.model || undefined });
      overlay.close();
      overlay.toast('Modem linked.');
      await onDone();
    });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Link modem" sub={`${name || 'Modem'} · ${item.serial || item.id}`} />
      {cands.loading ? (
        <T c={colors.muted}>Loading customers…</T>
      ) : cands.error ? (
        <T c={colors.bad}>{cands.error}</T>
      ) : !cands.data?.length ? (
        <T c={colors.muted}>No customer is waiting for a modem. A customer appears here after a TIP completes their installation with Care Plan.</T>
      ) : (
        <>
          <Select
            label="Customer"
            value={pick}
            onChange={setPick}
            options={[{ value: '', label: 'Choose a customer…' }, ...cands.data.map((x) => ({ value: String(x.id), label: `${x.lead.customer_name} · ${x.lead.ref_code} · ${x.lead.customer_phone}` }))]}
          />
          <Button label="Link modem" block busy={busy} disabled={!pick} onPress={link} />
        </>
      )}
    </View>
  );
}

/** Customer, Care plan and Link cells, the same on a Genie and a Zabbix card. */
function Cells({ d, onDone }: { d: Routed; onDone: () => Promise<void> }) {
  const overlay = useOverlay();
  const who = d.linked_to;
  return (
    <View style={{ gap: 8 }}>
      <Row>
        <T s={13.5} c={colors.muted}>Care plan</T>
        {!who ? <T s={13.5} c={colors.muted} raw>—</T> : who.care_plan_active ? <Pill label="Active" tone="ok" /> : (
          <>
            <Pill label="Not active" tone="bad" />
            <BuyCare leadId={who.id} onDone={onDone} />
          </>
        )}
      </Row>
      {who ? <Pill label="Linked" tone="ok" /> : d.source === 'zabbix' && !d.serial ? <Pill label="No serial" tone="grey" /> : (
        <Button small variant="soft" label="Link…" onPress={() => overlay.open(<LinkDialog item={d} onDone={onDone} />)} />
      )}
    </View>
  );
}

function Who({ d, status }: { d: Routed; status: 'online' | 'offline' | 'unknown' }) {
  return (
    <Row wrap={false} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap: 2 }}>
        {d.linked_to ? <T w={800} raw>{d.linked_to.customer_name}</T> : <T w={800}>Not linked yet</T>}
        {d.linked_to ? <T f="mono" s={13} c={colors.muted} raw>{d.linked_to.ref_code}</T> : <T s={13} c={colors.muted}>no customer</T>}
      </View>
      {status === 'online' ? <Pill label="Online" tone="ok" /> : status === 'unknown' ? <Pill label="Not reported" tone="grey" /> : <Pill label="Offline" tone="bad" />}
    </Row>
  );
}

const card = { borderRadius: radius.md } as const;

function GenieCard({ d, onDone }: { d: Routed; onDone: () => Promise<void> }) {
  return (
    <Card pad={14} gap={6} style={card}>
      <Who d={d} status={d.online ? 'online' : 'offline'} />
      <Line label="IP address" value={d.ip || '—'} />
      <Line label="Last seen" value={ago(d.last_inform)} raw={false} />
      <Line label="Model" value={[d.manufacturer, d.model].filter(Boolean).join(' ') || '—'} />
      <Line label="Serial number" value={d.serial || d.id} />
      <Line label="SSID" value={d.wifi_ssid || '—'} />
      <Line label="Firmware" value={d.firmware || '—'} />
      <Cells d={d} onDone={onDone} />
    </Card>
  );
}

function ZabbixCard({ d, onDone }: { d: Routed; onDone: () => Promise<void> }) {
  return (
    <Card pad={14} gap={6} style={card}>
      <Who d={d} status={d.online == null ? 'unknown' : d.online ? 'online' : 'offline'} />
      <Line label="OLT" value={d.olt || '—'} />
      <Line label="Zone" value={d.zone || '—'} />
      <Line label="Serial number" value={d.serial || '—'} />
      <Line label="ONT name" value={d.ont_name || '—'} />
      <Line label="Last read" value={fdt(d.read_at)} />
      <Cells d={d} onDone={onDone} />
    </Card>
  );
}

const words = (d: Routed) => [d.linked_to?.customer_name, d.linked_to?.ref_code, d.serial, d.model, d.manufacturer, d.wifi_ssid, d.ip, d.olt, d.zone, d.ont_name].filter(Boolean).join(' ');

export function FetchRouters({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<Fetched | null>(null);
  const [source, setSource] = useState<'genie' | 'zabbix'>('genie');
  const [error, setError] = useState('');
  const [busy, guard] = useGuard();
  // the linked modems are polled first, then everything the server knows is listed; a failure shows here and never throws
  const fetchAll = async () => {
    try {
      setData((await API.carePlanFetchAcs()) as unknown as Fetched);
      setError('');
      onChanged();
    } catch (e) {
      setError(errMsg(e) || 'Could not fetch routers.');
    }
  };
  const genie = data ? data.items.filter((d) => d.source !== 'zabbix') : [];
  const zbx = data ? data.items.filter((d) => d.source === 'zabbix') : [];
  return (
    <View style={{ gap: 12 }}>
      <Button label="Fetch routers" icon={<RefreshCw size={16} color={colors.white} />} busy={busy} onPress={() => guard(fetchAll, { timeout: 3 * 60 * 1000 })} />
      {error ? <T c={colors.bad} accessibilityRole="alert">{error}</T> : null}
      {data ? (
        <Card gap={12}>
          <T f="display" s={18} w={700}>{`Routers (${data.total})`}</T>
          {data.mock ? (
            <T c={colors.muted}>Genie is not connected on this server (mock mode), so there is nothing to list.</T>
          ) : (
            <>
              <Row>
                <Chip tab label={`Genie (${genie.length})`} selected={source === 'genie'} onPress={() => setSource('genie')} />
                <Chip tab label={`Zabbix (${zbx.length})`} selected={source === 'zabbix'} onPress={() => setSource('zabbix')} />
              </Row>
              {source === 'zabbix' ? (
                <>
                  {data.zabbix_error ? <T c={colors.bad}>{data.zabbix_error}</T> : null}
                  {zbx.length || !data.zabbix_error ? <LocalList key="zabbix" items={zbx} text={words} empty="Zabbix has no ONUs." render={(d) => <ZabbixCard key={d.id} d={d} onDone={fetchAll} />} /> : null}
                </>
              ) : (
                <LocalList key="genie" items={genie} text={words} empty="Genie has no modems yet. A modem appears here after it checks in." render={(d) => <GenieCard key={d.id} d={d} onDone={fetchAll} />} />
              )}
            </>
          )}
        </Card>
      ) : null}
    </View>
  );
}
