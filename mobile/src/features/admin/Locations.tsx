/* Admin > Locations (M9): PIN codes and areas with the providers and TIPs that cover them. Add PIN / area (one at a time or from
   a .xlsx / .csv sheet, with a sample sheet), Add coverage, Rename, Delete, Remove coverage
   (frontend/src/lib/connectbhai/ui.js, tab "locations" and the location dialogs). */
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { errMsg, useForm } from '../../lib/forms';
import { readSheet, shareSheet } from '../../lib/sheet';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input, Select } from '../../ui/forms';
import { Button, Card, LinkButton, LoadError, Notice, Pill, Row, Section, Skeleton } from '../../ui/kit';
import { LocalList } from '../../ui/list';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { openConfirm } from './dialogs';

type Loc = Awaited<ReturnType<typeof API.adminLocations>>[number];
type Overlay = ReturnType<typeof useOverlay>;
const isPin = (v: string) => /^[1-9]\d{5}$/.test(v);

/* ---- one area ---- */
function CitySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useLoad(() => API.adminCities().catch(() => []), []);
  const list = data && data.length ? data : [{ id: '1', name: 'Indore' }];
  return <Select label="City" value={value} onChange={onChange} hint="Add PIN codes of a city before you launch it." options={list.map((c) => ({ value: String(c.id), label: c.name }))} />;
}

type SheetRow = { row: number; pin: string; area: string; err: string };

function AddArea({ onDone }: { onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ pincode: '', area: '', city: '1' });
  const [rows, setRows] = useState<SheetRow[] | null>(null);
  const [fileMsg, setFileMsg] = useState('');
  const ready = (rows || []).filter((r) => !r.err);

  const pick = async () => {
    setFileMsg('');
    setRows(null);
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (r.canceled || !r.assets[0]) return;
    const f = r.assets[0];
    if (!/\.(xlsx|csv)$/i.test(f.name)) {
      setFileMsg('Choose a .xlsx or .csv file.');
      return;
    }
    setFileMsg(`Reading ${f.name}…`);
    try {
      const grid = await readSheet(f.uri, f.name);
      const head = (grid[0] || []).map((c) => String(c ?? '').trim().toLowerCase());
      let ci = head.findIndex((h) => h === 'pincode' || h === 'pin code' || h === 'pin');
      let ai = head.findIndex((h) => h === 'area' || h === 'area name');
      if (ci < 0 || ai < 0) {
        ci = 0; // no recognisable heading: first column = PIN code, second = area
        ai = 1;
      }
      const seen = new Set<string>();
      const out: SheetRow[] = [];
      grid.slice(1).forEach((r2, i) => {
        const pin = String(r2[ci] ?? '').trim();
        const area = String(r2[ai] ?? '').trim().replace(/\s+/g, ' ');
        if (!pin && !area) return; // blank row
        if (/this is sample data/i.test(r2.map((c) => String(c ?? '')).join(' '))) return; // the sample row of the template
        const key = pin + '|' + area.toLowerCase();
        const err = !isPin(pin) ? 'PIN code must be 6 digits' : area.length < 2 ? 'Area name is missing' : area.length > 120 ? 'Area name is too long' : seen.has(key) ? 'Repeated in this sheet' : '';
        if (!err) seen.add(key);
        out.push({ row: i + 2, pin, area, err });
      });
      if (!out.length) setFileMsg('No rows found. Use the columns pincode and area, one area per row.');
      else if (out.filter((x) => !x.err).length > 500) setFileMsg(`At most 500 rows can be added at once. This sheet has ${out.filter((x) => !x.err).length}.`);
      else {
        setFileMsg('');
        setRows(out);
      }
    } catch (x) {
      setFileMsg(errMsg(x));
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Add PIN / area" sub="Type the PIN code and the area name yourself. Nothing is looked up or filled in for you." />
      <Input label="PIN code" value={v.pincode} onChangeText={(x) => set('pincode', x.replace(/\D/g, '').slice(0, 6))} error={e.pincode} keyboardType="number-pad" maxLength={6} />
      <Input label="Area name" value={v.area} onChangeText={(x) => set('area', x)} error={e.area} maxLength={120} hint="One area at a time. Add the same PIN again for another area." />
      <CitySelect value={v.city} onChange={(x) => set('city', x)} />
      <Button
        testID="area-add"
        label="Add area"
        busy={busy}
        block
        onPress={() => {
          if (!check({ pincode: isPin(v.pincode) ? '' : 'Enter a valid 6-digit PIN code.', area: v.area.trim().length < 2 ? 'Enter the area name.' : '' })) return;
          guard(async () => {
            await API.saveLocation({ city_id: v.city, area: v.area, pincode: v.pincode });
            overlay.close();
            overlay.toast('Area added.');
            onDone();
          });
        }}
      />
      <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 4 }} />
      <T f="display" s={16} w={700}>Or add many from a sheet</T>
      <T s={13} c={colors.muted}>A .xlsx or .csv with two columns: pincode and area, one area per row. The city above is used for every row.</T>
      <Row gap={8}>
        <Button
          small
          variant="ghost"
          label="Download sample sheet"
          onPress={() => shareSheet('connectbhai-areas-template.csv', ['pincode', 'area'], [['452010', 'Vijay Nagar'], ['452010', 'Scheme 54'], ['452016', 'This is sample data - delete these rows and add your own']]).catch((x) => overlay.toast(errMsg(x), true))}
        />
        <Button testID="area-pick" small variant="soft" label="Choose a sheet" onPress={pick} />
      </Row>
      {fileMsg ? <T s={13} c={colors.bad}>{fileMsg}</T> : null}
      {rows ? (
        <View style={{ gap: 8 }}>
          <Row>
            <Pill label={`${ready.length} ready`} tone="ok" />
            {rows.length - ready.length ? <Pill label={`${rows.length - ready.length} with errors (skipped)`} tone="bad" /> : null}
          </Row>
          {rows.map((r) => (
            <Row key={r.row} wrap={false} style={{ justifyContent: 'space-between', gap: 8 }}>
              <T s={13} c={colors.muted} raw>{`Row ${r.row}`}</T>
              <T s={13} raw style={{ flex: 1 }}>{`${r.pin} · ${r.area}`}</T>
              <T s={12.5} w={700} c={r.err ? colors.bad : colors.ok}>{r.err || 'OK'}</T>
            </Row>
          ))}
          <Button
            testID="areas-bulk"
            label={`Add ${ready.length} area${ready.length === 1 ? '' : 's'}`}
            busy={busy}
            disabled={!ready.length}
            block
            onPress={() =>
              guard(async () => {
                const r = (await API.addAreasBulk(v.city, ready.map((x) => ({ pincode: x.pin, name: x.area })))) as { added: number; skipped: number };
                overlay.close();
                overlay.toast(`${r.added} area${r.added === 1 ? '' : 's'} added.${r.skipped ? ` ${r.skipped} already existed.` : ''}`);
                onDone();
              })
            }
          />
        </View>
      ) : null}
    </View>
  );
}

function Rename({ l, onDone }: { l: Loc; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ area: l.area });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Rename area" sub={`PIN ${l.pincode}. The new name shows on every lead linked to this area. The PIN code itself cannot be changed here.`} />
      <Input label="Area name" value={v.area} onChangeText={(x) => set('area', x)} error={e.area} maxLength={120} />
      <Button
        testID="area-rename"
        label="Save"
        busy={busy}
        block
        onPress={() => {
          if (!check({ area: v.area.trim().length < 2 ? 'Enter the area name.' : '' })) return;
          guard(async () => {
            await API.updateLocation(l.id, v.area);
            overlay.close();
            overlay.toast('Saved.');
            onDone();
          });
        }}
      />
    </View>
  );
}

function AddCoverage({ locs, onDone }: { locs: Loc[]; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { data, error, reload } = useLoad(async () => {
    const [providers, tips] = await Promise.all([API.adminProviders(), API.pagePartners({ type: 'tip', status: 'active', limit: 100 })]);
    return { providers, tips: tips.items };
  }, []);
  const { values: v, errors: e, set, check } = useForm({ location: '', provider: '', tip: '', tech: 'ftth' });
  if (error || !data) return error ? <LoadError title="Could not load this page." message={error} onRetry={() => reload()} /> : <Skeleton height={220} />;
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Add coverage" />
      <Select label="PIN code / area" value={v.location} onChange={(x) => set('location', x)} error={e.location} options={[{ value: '', label: 'Choose' }, ...locs.map((l) => ({ value: l.id, label: `${l.pincode} · ${l.area}` }))]} />
      <Select label="Provider" value={v.provider} onChange={(x) => set('provider', x)} error={e.provider} options={[{ value: '', label: 'Choose' }, ...data.providers.map((p) => ({ value: p.id, label: p.name }))]} />
      <Select label="Installing TIP" value={v.tip} onChange={(x) => set('tip', x)} error={e.tip} options={[{ value: '', label: '— Choose a TIP —' }, ...data.tips.map((p) => ({ value: p.id, label: p.name }))]} />
      <Select label="Technology" value={v.tech} onChange={(x) => set('tech', x)} options={[{ value: 'ftth', label: 'FTTH (fiber)' }, { value: 'cable', label: 'Cable' }, { value: 'wireless', label: 'Wireless' }]} />
      <Button
        testID="coverage-save"
        label="Save coverage"
        busy={busy}
        block
        onPress={() => {
          if (!check({ location: v.location ? '' : 'Choose the area.', provider: v.provider ? '' : 'Choose the provider.', tip: v.tip ? '' : 'Choose the TIP partner.' })) return;
          guard(async () => {
            await API.saveCoverage({ location_id: v.location, tip_partner_id: v.tip });
            overlay.close();
            overlay.toast('Coverage saved.');
            onDone();
          });
        }}
      />
    </View>
  );
}

function RemoveCoverage({ id, onDone }: { id: string; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  return (
    <LinkButton
      label={busy ? '…' : '×'}
      s={18}
      c={colors.muted}
      onPress={() =>
        guard(async () => {
          await API.removeCoverage(id);
          overlay.toast('Coverage removed.');
          onDone();
        })
      }
    />
  );
}

const deleteArea = (overlay: Overlay, l: Loc, only: boolean, onDone: () => void) =>
  openConfirm(overlay, {
    title: `Delete ${l.pincode} · ${l.area}?`,
    text: `Leads linked to this area stay, they just lose the area (their PIN code is kept).${only ? ` This is the only area for PIN ${l.pincode}, so customers can no longer search or order there until you add it again. TIP coverage and plan settings for this PIN are kept and come back when you add it again.` : ''} This cannot be undone.`,
    label: 'Delete area',
    danger: true,
    done: 'Area deleted.',
    run: () => API.deleteLocation(l.id),
    onDone,
  });

export default function Locations() {
  const overlay = useOverlay();
  const { data, error, loading, reload, refresh, refreshing } = useLoad(() => API.adminLocations(), []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={80} /><Skeleton height={160} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;
  const done = () => reload(true);
  return (
    <Section top={20} bottom={28} style={{ gap: 12 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Locations</T>
      <Notice info text="Coverage decides which plans a PIN code shows, and which TIP installs there." />
      <Row gap={8}>
        <Button testID="location-add" small variant="ghost" label="Add PIN / area" onPress={() => overlay.open(<AddArea onDone={done} />, 'area-add')} />
        <Button testID="coverage-add" small label="Add coverage" onPress={() => overlay.open(<AddCoverage locs={data} onDone={done} />, 'coverage-add')} />
      </Row>
      <LocalList<Loc>
        items={data}
        text={(l) => `${l.pincode} ${l.area} ${l.city || ''}`}
        empty="No locations yet."
        render={(l) => (
          <Card key={l.id} gap={6} pad={14}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T w={800} raw style={{ flex: 1 }}>{`${l.pincode} · ${l.area}`}</T>
              <T s={12.5} c={colors.muted}>{`${l.coverage.length} provider${l.coverage.length === 1 ? '' : 's'}`}</T>
            </Row>
            <T s={12.5} c={colors.muted} raw>{l.city || ''}</T>
            {l.coverage.length ? (
              <Row gap={6}>
                {l.coverage.map((c) => (
                  <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.grey, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
                    <T s={12.5} raw>{`${c.provider ? c.provider.name : ''} · ${(c.technology || '').toUpperCase()}${c.tip ? ' · TIP ' + c.tip.name : ''}`}</T>
                    <RemoveCoverage id={c.id} onDone={done} />
                  </View>
                ))}
              </Row>
            ) : (
              <T s={13} c={colors.muted}>No provider coverage yet. Customers here can request a callback.</T>
            )}
            <Row gap={8}>
              <Button small variant="ghost" label="Edit" onPress={() => overlay.open(<Rename l={l} onDone={done} />, 'area-' + l.id)} />
              <Button small variant="danger" label="Delete" onPress={() => deleteArea(overlay, l, data.filter((x) => x.pincode === l.pincode).length <= 1, done)} />
            </Row>
          </Card>
        )}
      />
    </Section>
  );
}
