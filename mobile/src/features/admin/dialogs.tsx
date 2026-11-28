/* Admin dialogs shared by several tabs. Assign: a DSA for a new lead, a TIP (with telephone and order no.) for a booked lead,
   as in the website's openAssign. The DSA-first lead flow stays exactly as in CLAUDE.md. */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { LEAD } from '../../lib/api/base';
import type { Lead } from '../../lib/api/types';
import { useForm } from '../../lib/forms';
import { Input, Select } from '../../ui/forms';
import { Button, Skeleton } from '../../ui/kit';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';

type Overlay = ReturnType<typeof useOverlay>;
export type LeadLike = Pick<Lead, 'id' | 'ref_code' | 'name' | 'pincode' | 'plan' | 'status' | 'dsa' | 'tip' | 'assigned_dsa_id' | 'assigned_tip_id' | 'telephone_no' | 'order_no'>;

export const planLine = (p: Lead['plan']) => (p ? [p.provider && p.provider.name, p.name, p.speed_mbps ? p.speed_mbps + ' Mbps' : ''].filter(Boolean).join(' ') : 'Callback, no plan');

export const openAssign = (overlay: Overlay, lead: LeadLike, onDone?: () => void) =>
  overlay.open(<AssignDialog lead={lead} onDone={onDone} />, 'assign-' + lead.id);

type Choice = { id: string; name: string; firm?: string; mark: boolean };

function AssignDialog({ lead, onDone }: { lead: LeadLike; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const tipMode = lead.status === 'booked'; // booked: the TIP who installs; before that: the DSA who works the lead
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [error, setError] = useState('');
  const { values: v, errors: e, set, check } = useForm({ who: String((tipMode ? lead.assigned_tip_id : lead.assigned_dsa_id) || ''), tel: lead.telephone_no || '', order: lead.order_no || '' });

  useEffect(() => {
    let off = false;
    (async () => {
      if (tipMode) {
        const tips = await API.tipOptions(lead.id);
        return tips.map((t) => ({ id: t.id, name: t.name, firm: t.firm, mark: t.covers_pin }));
      }
      const got: Choice[] = [];
      for (let page = 1; page <= 20; page++) {
        const r = await API.pagePartners({ type: 'dsa', status: 'active', page, limit: 100 });
        r.items.forEach((p) => got.push({ id: p.id, name: p.name, mark: String(p.service_pincodes || '').split(/[,\s]+/).includes(lead.pincode) }));
        if (got.length >= r.total || !r.items.length) break;
      }
      return got;
    })()
      .then((list) => {
        if (off) return;
        if (!list.length) setError(tipMode ? 'There is no active TIP to assign.' : 'There is no active DSA to assign.');
        else {
          setChoices(list);
          if (!v.who && !tipMode) set('who', (list.find((c) => c.mark) || { id: '' }).id); // the DSA serving this PIN code is preselected
        }
      })
      .catch(() => !off && setError('Could not load the list. Try again.'));
    return () => {
      off = true;
    };
    // loads once for this lead
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = () => {
    const tel = v.tel.trim();
    const order = v.order.trim();
    const next: Record<string, string> = { who: v.who ? '' : tipMode ? 'Choose a TIP (installer).' : 'Choose a DSA.' };
    if (tipMode) {
      next.tel = /^\d{1,11}$/.test(tel) ? '' : tel ? 'Digits only, up to 11.' : 'Enter the telephone number.';
      next.order = /^[A-Za-z0-9-]{1,11}$/.test(order) ? '' : order ? 'Letters, digits or dash, up to 11.' : 'Enter the order number.';
    }
    if (!check(next)) return;
    guard(async () => {
      if (tipMode) await API.assignLead(lead.id, null, v.who, { telephone_no: tel, order_no: order });
      else await API.assignLead(lead.id, v.who, null);
      overlay.close();
      overlay.toast(tipMode ? 'TIP assigned.' : 'DSA assigned.');
      onDone?.();
    });
  };

  const title = tipMode ? (lead.tip ? 'Change TIP' : 'Assign TIP') : lead.dsa ? 'Reassign DSA' : 'Assign DSA';
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title={title} />
      <View style={{ gap: 2 }}>
        <T s={13} c={colors.muted} raw>{`${lead.ref_code} · ${lead.name} · PIN ${lead.pincode}`}</T>
        <T s={14} raw>{planLine(lead.plan)}</T>
        <T s={13} c={colors.muted}>{`Status: ${LEAD[lead.status] || lead.status}`}</T>
      </View>
      {error ? (
        <T c={colors.bad}>{error}</T>
      ) : !choices ? (
        <Skeleton height={48} />
      ) : (
        <>
          <Select
            label={tipMode ? 'TIP (installer)' : 'DSA'}
            value={v.who}
            onChange={(x) => set('who', x)}
            error={e.who}
            hint={tipMode ? 'TIPs covering this PIN code are listed first. The TIP only installs.' : 'The DSA calls the customer, follows up and books the installation. DSAs serving this PIN code are marked.'}
            options={[{ value: '', label: tipMode ? '— Choose a TIP —' : '— Choose a DSA —' }, ...choices.map((c) => ({ value: c.id, label: `${c.name}${c.firm ? ' · ' + c.firm : ''}${c.mark ? ` (${tipMode ? 'covers' : 'serves'} ${lead.pincode})` : ''}` }))]}
          />
          {tipMode ? (
            <>
              <Input label="Telephone no." value={v.tel} onChangeText={(x) => set('tel', x.replace(/\D/g, ''))} error={e.tel} keyboardType="number-pad" maxLength={11} placeholder="Up to 11 digits" />
              <Input label="Order no." value={v.order} onChangeText={(x) => set('order', x)} error={e.order} maxLength={11} autoCapitalize="none" placeholder="Up to 11 characters" />
            </>
          ) : null}
          <Button testID="assign-submit" label={title} busy={busy} block onPress={submit} />
        </>
      )}
    </View>
  );
}

/** A yes / no question before a risky action (the website's browser confirm box). */
export const openConfirm = (overlay: Overlay, o: { title: string; text?: string; label: string; danger?: boolean; done: string; run: () => Promise<unknown>; onDone?: () => void }) =>
  overlay.open(<ConfirmDialog {...o} />, 'confirm');

function ConfirmDialog({ title, text, label, danger, done, run, onDone }: { title: string; text?: string; label: string; danger?: boolean; done: string; run: () => Promise<unknown>; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title={title} />
      {text ? <T c={colors.muted}>{text}</T> : null}
      <Button
        testID="confirm-yes"
        label={label}
        variant={danger ? 'danger' : 'primary'}
        busy={busy}
        block
        onPress={() =>
          guard(async () => {
            await run();
            overlay.close();
            overlay.toast(done);
            onDone?.();
          })
        }
      />
      <Button label="Cancel" variant="ghost" block onPress={() => overlay.close()} />
    </View>
  );
}
