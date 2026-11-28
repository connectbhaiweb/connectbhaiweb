/* Admin dialogs for DSA and TIP accounts: Edit (details, KYC facts and documents), Activate / Suspend, Delete. Add DSA / TIP is
   not in the app (the live API refuses it: partners join through the public form and are approved in the list). */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import type { Partner } from '../../lib/api/mappers';
import { inr } from '../../lib/api/base';
import { useForm } from '../../lib/forms';
import { openUrl } from '../../lib/links';
import { useLoad } from '../../lib/useLoad';
import { Input } from '../../ui/forms';
import { Button, Facts, LoadError, Notice, Skeleton } from '../../ui/kit';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { openConfirm } from './dialogs';

type Overlay = ReturnType<typeof useOverlay>;
type Doc = { label: string; url: string; format?: string };

export const openEditPartner = (overlay: Overlay, id: string, onDone?: () => void) => overlay.open(<EditPartner id={id} onDone={onDone} />, 'partner-' + id);

function Docs({ id }: { id: string }) {
  const [state, setState] = useState<{ configured?: boolean; documents?: Doc[]; error?: boolean }>({});
  useEffect(() => {
    let off = false;
    API.partnerDocs(id)
      .then((r) => !off && setState({ configured: r.configured, documents: r.documents }))
      .catch(() => !off && setState({ error: true }));
    return () => {
      off = true;
    };
  }, [id]);
  return (
    <View style={{ gap: 6 }}>
      <T f="display" s={16} w={700}>KYC documents</T>
      {state.error ? (
        <T s={13} c={colors.muted}>Could not load the documents.</T>
      ) : state.configured === undefined ? (
        <T s={13} c={colors.muted}>Loading…</T>
      ) : !state.configured ? (
        <T s={13} c={colors.muted}>File uploads are not configured on the server yet (Cloudinary keys).</T>
      ) : state.documents && state.documents.length ? (
        <>
          {state.documents.map((d) => (
            <Button key={d.label + d.url} small variant="ghost" label={`Open ${d.label}${d.format ? ' (' + String(d.format).toUpperCase() + ')' : ''}`} onPress={() => openUrl(d.url)} />
          ))}
          <T s={12.5} c={colors.muted}>Links work for 10 minutes. Files are private in Cloudinary.</T>
        </>
      ) : (
        <T s={13} c={colors.muted}>No documents uploaded.</T>
      )}
    </View>
  );
}

function EditPartner({ id, onDone }: { id: string; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { data: p, error, reload } = useLoad(() => API.getPartner(id) as Promise<Partner>, [id]);
  const { values: v, errors: e, set, check, setValues } = useForm({ name: '', firm: '', phone: '', email: '', address: '', pincode: '', pins: '' });
  const [seeded, setSeeded] = useState(false);
  if (p && !seeded) {
    setSeeded(true);
    setValues({ name: p.name || '', firm: p.firm || '', phone: p.phone || '', email: p.email || '', address: p.address || '', pincode: p.pincode || '', pins: p.service_pincodes || '' });
  }
  if (error || !p) return error ? <LoadError title="Could not load this page." message={error} onRetry={() => reload()} /> : <Skeleton height={260} />;
  const dsa = p.type === 'dsa';
  const save = () => {
    const phone = v.phone.replace(/\D/g, '').slice(-10);
    if (!check({ name: v.name.trim().length < 2 ? 'Enter the name.' : '', phone: /^[6-9]\d{9}$/.test(phone) ? '' : 'Enter a valid 10-digit mobile.', pincode: v.pincode && !/^[1-9]\d{5}$/.test(v.pincode) ? 'Enter a valid 6-digit PIN code.' : '' })) return;
    guard(async () => {
      await API.savePartner({ id, type: p.type, name: v.name, firm: v.firm, phone, email: v.email, address: v.address, pincode: v.pincode, service_pincodes: v.pins });
      overlay.close();
      overlay.toast('Saved.');
      onDone?.();
    });
  };
  const kyc: [string, string, boolean][] = [];
  if (p.aadhaar_last4 || p.pan_last4 || p.bank_name || p.upi_id) {
    kyc.push(['Aadhaar', p.aadhaar_last4 ? '•••• ' + p.aadhaar_last4 : '—', true], ['PAN', p.pan_last4 ? '••••• ' + p.pan_last4 : '—', true], ['Bank', p.bank_name || '—', true], ['Account', p.bank_account_last4 ? '•••• ' + p.bank_account_last4 : '—', true], ['IFSC', p.bank_ifsc || '—', true], ['UPI', p.upi_id || '—', true]);
  }
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="DSA / TIP details" />
      <Input label="Type" value={p.type.toUpperCase()} editable={false} />
      <Input label="Name" value={v.name} onChangeText={(x) => set('name', x)} error={e.name} />
      <Input label="Firm" value={v.firm} onChangeText={(x) => set('firm', x)} />
      <Input label="Mobile" value={v.phone} onChangeText={(x) => set('phone', x)} error={e.phone} keyboardType="phone-pad" maxLength={16} />
      <Input label="Email" value={v.email} onChangeText={(x) => set('email', x)} autoCapitalize="none" keyboardType="email-address" />
      <Input label="Address" value={v.address} onChangeText={(x) => set('address', x)} maxLength={255} />
      <Input label="PIN code" value={v.pincode} onChangeText={(x) => set('pincode', x.replace(/\D/g, '').slice(0, 6))} error={e.pincode} keyboardType="number-pad" maxLength={6} />
      {dsa ? <Input label="Service PIN codes" value={v.pins} onChangeText={(x) => set('pins', x)} placeholder="Enter PIN codes, e.g. 452010, 452016" hint="New leads in these PIN codes go to this DSA. When several DSAs serve a PIN code, the one with the fewest open leads gets the next lead." /> : null}
      <Notice info text={`Works in any status: pending, active or suspended. Status is changed with Approve / Suspend / Activate. Per installation, ${dsa ? 'a DSA earns' : 'a TIP pays'} ${inr(p.commission_per_install)}${dsa ? '' : ' + GST'}. This amount and the monthly lead promise are the same for every ${dsa ? 'DSA' : 'TIP'} and are set in Settings.`} />
      {kyc.length ? <Facts rows={kyc} /> : null}
      <Docs id={id} />
      <Button testID="partner-save" label="Save" busy={busy} block onPress={save} />
    </View>
  );
}

export const openPartnerStatus = (overlay: Overlay, p: { id: string; name: string }, status: 'active' | 'suspended', onDone?: () => void) => {
  const on = status === 'active';
  openConfirm(overlay, {
    title: on ? `Activate ${p.name}?` : `Suspend ${p.name}?`,
    text: on ? 'They will be able to log in and receive leads again.' : "They will not be able to log in until you activate them again. A TIP's PIN-code coverage is also switched off.",
    label: on ? 'Activate' : 'Suspend',
    danger: !on,
    done: on ? 'Account activated.' : 'Account suspended.',
    run: () => API.setPartnerStatus(p.id, status),
    onDone,
  });
};

export const openDeletePartner = (overlay: Overlay, p: { id: string; name: string }, onDone?: () => void) =>
  openConfirm(overlay, {
    title: `Delete ${p.name}?`,
    text: 'Their leads stay, but lose this DSA / TIP. Their installations, payouts, payments, support tickets and messages are deleted too. This cannot be undone. To only stop access, use Suspend instead.',
    label: 'Delete',
    danger: true,
    done: 'DSA / TIP deleted.',
    run: () => API.deletePartner(p.id),
    onDone,
  });
