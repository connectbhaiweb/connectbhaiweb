/* Lead dialogs used by Admin now, and by DSA and TIP in later stages: the lead (details, contacts, status update, history),
   Schedule booking, Update installation, Edit lead (admin), Delete lead (admin). Same fields, rules and wording as the
   website (frontend/src/lib/connectbhai/ui.js: openLead, openBook, openBookingStatus, edit-lead, delete-lead). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { addDays, BOOK, BOOK_NEXT, fdate, fdt, inr, LEAD, LEAD_NEXT, LEAD_TONE, todayISO } from '../../lib/api/base';
import { useForm } from '../../lib/forms';
import { callPhone, openMaps, whatsApp } from '../../lib/links';
import { useSession } from '../../lib/session';
import { useLoad } from '../../lib/useLoad';
import { DateInput, Input, Select } from '../../ui/forms';
import { Button, Facts, LoadError, Notice, Pill, Row, Skeleton, type Tone } from '../../ui/kit';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { openAssign, openConfirm, planLine } from '../admin/dialogs';
import { openMarkPaid } from '../tip/MarkPaid';
import { openChat } from '../chat/ChatTab';

type Overlay = ReturnType<typeof useOverlay>;
const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');

export const leadTone = (s: string) => (LEAD_TONE[s] || 'grey') as Tone;

export function Contact({ label, name, phone }: { label: string; name?: string; phone?: string }) {
  if (!phone) return null;
  return (
    <View style={{ gap: 4 }}>
      <T s={13} c={colors.muted}>{`${label}: `}<T s={13} w={700} raw>{`${name || ''} · ${fmtPh(phone)}`}</T></T>
      <Row gap={8}>
        <Button small variant="soft" label="Call" onPress={() => callPhone(phone)} />
        <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(phone)} />
      </Row>
    </View>
  );
}

/* ---- the lead ---- */
export const openLead = (overlay: Overlay, id: string, onDone?: () => void) => overlay.open(<LeadDialog id={id} onDone={onDone} />, 'lead-' + id);

function LeadDialog({ id, onDone }: { id: string; onDone?: () => void }) {
  const overlay = useOverlay();
  const { user } = useSession();
  const [busy, guard] = useGuard();
  const { data: l, error, reload } = useLoad(() => API.leadDetail(id), [id]);
  const { values: v, set } = useForm({ status: '', next: '', note: '' });
  if (error || !l) return error ? <LoadError title="Could not load this page." message={error} onRetry={() => reload()} /> : <Skeleton height={220} />;
  const role = user?.role;
  const next = LEAD_NEXT[l.status] || [];
  const open = ['assigned', 'contacted', 'follow_up'].includes(l.status);
  const refresh = () => {
    reload(true);
    onDone?.();
  };
  const chosen = v.status || next[0] || '';
  const address = [l.address, l.area, l.pincode].filter(Boolean).join(', ');
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title={l.name} />
      <Row gap={8}>
        <T f="mono" s={12} c={colors.muted} raw>{l.ref_code}</T>
        <Pill label={LEAD[l.status] || l.status} tone={leadTone(l.status)} />
      </Row>
      <Facts
        rows={[
          ['Mobile', fmtPh(l.phone), true],
          ['Email', l.email || '—', true],
          ['Address', address || '—', true],
          ['Plan', planLine(l.plan), true],
          ['DSA (agent)', l.dsa ? l.dsa.name : 'Not assigned yet', true],
          ['TIP (installer)', l.tip ? l.tip.firm || l.tip.name : 'Not assigned yet', true],
          ...(l.telephone_no || l.order_no ? ([['Telephone no.', l.telephone_no || '—', true], ['Order no.', l.order_no || '—', true]] as [string, string, boolean][]) : []),
          ...(l.next_follow_up ? ([['Next follow-up', fdate(l.next_follow_up)]] as [string, string][]) : []),
        ]}
      />
      <Button small variant="ghost" label="Open in Maps" onPress={() => openMaps(address)} />
      <Button testID="lead-chat" small variant="soft" label="Open group chat" onPress={() => openChat(overlay, 'lead:' + id)} />
      <View style={{ gap: 8 }}>
        <Contact label="Customer" name={l.name} phone={l.phone} />
        {role !== 'dsa' ? <Contact label="Agent" name={l.dsa?.name} phone={l.dsa?.phone} /> : null}
        {role !== 'tip' ? <Contact label="Installer" name={l.tip?.name} phone={l.tip?.phone} /> : null}
      </View>
      {next.length ? (
        <View style={{ gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 12 }}>
          <Select label="Update status" value={chosen} onChange={(x) => set('status', x)} options={next.map((s) => ({ value: s, label: LEAD[s] }))} />
          <DateInput label="Next follow-up" value={v.next} onChange={(x) => set('next', x)} min={todayISO()} />
          <T s={12.5} c={colors.muted}>Required for Follow-up</T>
          <Input label="Note" value={v.note} onChangeText={(x) => set('note', x)} placeholder="What did the customer say?" multiline />
          <Button
            testID="lead-status-save"
            label="Save update"
            busy={busy}
            onPress={() =>
              guard(async () => {
                await API.updateLeadStatus(id, chosen, v.note.trim(), v.next);
                overlay.toast('Lead updated.');
                set('note', '');
                set('status', '');
                set('next', '');
                refresh();
              })
            }
          />
        </View>
      ) : (
        <Notice info text={l.status === 'booked' ? (role === 'tip' ? 'Booked. Update the installation when you are on site.' : l.tip ? 'Booked. The installer completes the installation.' : 'Booked. Choose the TIP who will install it.') : l.status === 'installed' ? 'Installed. No further lead updates needed.' : 'Waiting for admin assignment.'} />
      )}
      {open && role && ['tip', 'dsa', 'admin'].includes(role) ? <Button label="Schedule booking" variant="soft" block onPress={() => openBook(overlay, id, onDone)} /> : null}
      {role && ['dsa', 'admin'].includes(role) && l.status === 'booked' ? <Button label={l.tip ? 'Change TIP' : 'Assign TIP'} variant="soft" block onPress={() => openAssign(overlay, l, onDone)} /> : null}
      {l.plan && Number(l.plan.price_monthly) > 0 ? (
        l.payment ? (
          <Notice info text={`Plan payment received: ${inr(l.payment.amount)}${l.payment.paid_at ? ' on ' + fdate(l.payment.paid_at) : ''}${l.payment.via === 'offline' ? ' (marked by admin / TIP)' : ''}.`} />
        ) : (
          <T s={13} c={colors.muted}>{`Plan payment not received yet (${inr(l.plan.price_monthly)}).`}</T>
        )
      ) : null}
      {role && ['admin', 'tip'].includes(role) && !l.payment && l.plan && Number(l.plan.price_monthly) > 0 && l.status !== 'lost' ? (
        <Button label="Mark plan payment received" variant="soft" block onPress={() => openMarkPaid(overlay, id, onDone)} />
      ) : null}
      <T f="display" s={16} w={700} style={{ marginTop: 8 }}>History</T>
      <View style={{ gap: 8 }}>
        {l.events
          .slice()
          .reverse()
          .map((e) => (
            <View key={e.id} style={{ borderLeftWidth: 2, borderLeftColor: colors.line, paddingLeft: 10, gap: 2 }}>
              <T s={14} raw>{`${e.to_status ? LEAD[e.to_status] || e.to_status : 'Update'}${e.note ? ' · ' + e.note : ''}`}</T>
              <T s={12} c={colors.muted} raw>{fdt(e.created_at)}</T>
            </View>
          ))}
      </View>
    </View>
  );
}

/* ---- schedule booking ---- */
export const openBook = (overlay: Overlay, leadId: string, onDone?: () => void) => overlay.open(<BookDialog leadId={leadId} onDone={onDone} />, 'book-' + leadId);

function BookDialog({ leadId, onDone }: { leadId: string; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm({ date: addDays(1) });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Schedule booking" />
      <DateInput label="Installation date" value={v.date} onChange={(x) => set('date', x)} min={todayISO()} error={e.date} />
      <Button
        testID="book-save"
        label="Schedule booking"
        busy={busy}
        block
        onPress={() => {
          if (!check({ date: !v.date || v.date < todayISO() ? 'Choose today or a future date.' : '' })) return;
          guard(async () => {
            const ref = await API.createBooking(leadId, v.date);
            overlay.close();
            overlay.toast(`Booking ${ref} created.`);
            onDone?.();
          });
        }}
      />
    </View>
  );
}

/* ---- update installation ---- */
export const openInstall = (overlay: Overlay, bookingId: string, onDone?: () => void) => overlay.open(<InstallDialog id={bookingId} onDone={onDone} />, 'install-' + bookingId);

function InstallDialog({ id, onDone }: { id: string; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { data: b, error, reload } = useLoad(() => API.getBooking(id), [id]);
  const { values: v, errors: er, set, check, setValues } = useForm({ status: '', ref: '', ont: '' });
  const [seeded, setSeeded] = useState(false);
  if (b && !seeded) {
    setSeeded(true);
    setValues({ status: '', ref: b.connection_ref || '', ont: b.ont_serial || '' });
  }
  if (error || !b) return error ? <LoadError title="Could not load this page." message={error} onRetry={() => reload()} /> : <Skeleton height={200} />;
  const next = b.status === 'scheduled' ? ['installed', 'in_progress', 'cancelled'] : BOOK_NEXT[b.status] || [];
  const status = v.status || next[0] || '';
  const save = () => {
    const ref = v.ref.trim();
    const ont = v.ont.trim();
    if (!check({ ref: status === 'installed' && !ref ? 'Enter the connection reference.' : '', ont: ont && !/^[A-Za-z0-9-]{6,32}$/.test(ont) ? 'Serial should be 6 to 32 letters or digits.' : '' })) return;
    guard(async () => {
      await API.updateBookingStatus(id, status, ref, ont);
      overlay.close();
      overlay.toast(status === 'installed' ? 'Installed. Commissions created for approval.' : `Booking updated to ${BOOK[status]}.`);
      onDone?.();
    });
  };
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Update installation" sub={`${b.ref_code} · ${b.lead.name} · ${BOOK[b.status] || b.status}`} />
      {next.length ? (
        <>
          <Select label="New status" value={status} onChange={(x) => set('status', x)} options={next.map((s) => ({ value: s, label: BOOK[s] }))} />
          <Input label="Connection reference" value={v.ref} onChangeText={(x) => set('ref', x)} error={er.ref} placeholder="Provider account / FTTH ID" hint="Required to mark Installed. Marking installed also marks the connection authorised and creates commissions." />
          <Input label="ONT / modem serial number (Genie)" value={v.ont} onChangeText={(x) => set('ont', x)} error={er.ont} autoCapitalize="characters" placeholder="e.g. ZTEGC8A1B2C3" hint="Printed on the modem label. Links the modem to Genie for live status, Wi-Fi change, restart and line speed tests." />
          <Button testID="install-save" label="Save" busy={busy} block onPress={save} />
        </>
      ) : (
        <Notice info text="This booking cannot change any more." />
      )}
    </View>
  );
}

/* ---- edit lead (admin) ---- */
export const openEditLead = (overlay: Overlay, id: string, onDone?: () => void) => overlay.open(<EditLeadDialog id={id} onDone={onDone} />, 'edit-lead-' + id);

function EditLeadDialog({ id, onDone }: { id: string; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { data, error, reload } = useLoad(async () => {
    const l = await API.leadDetail(id);
    const locs = await API.adminLocations().catch(() => []);
    return { l, areas: locs.filter((x) => x.pincode === l.pincode) };
  }, [id]);
  const { values: v, errors: er, set, check, setValues } = useForm({ name: '', phone: '', email: '', pincode: '', area_id: '', address: '', ref: '', ont: '', notes: '' });
  const [seeded, setSeeded] = useState(false);
  if (data && !seeded) {
    const { l } = data;
    setSeeded(true);
    setValues({ name: l.name || '', phone: l.phone || '', email: l.email || '', pincode: l.pincode || '', area_id: String(l.area_id || ''), address: l.address || '', ref: l.booking?.connection_ref || '', ont: l.booking?.ont_serial || '', notes: l.notes || '' });
  }
  if (error || !data) return error ? <LoadError title="Could not load this page." message={error} onRetry={() => reload()} /> : <Skeleton height={260} />;
  const { l, areas } = data;
  const save = () => {
    const digits = v.phone.replace(/\D/g, '').slice(-10);
    if (!check({ name: v.name.trim().length < 2 ? 'Enter the customer name.' : '', phone: /^[6-9]\d{9}$/.test(digits) ? '' : 'Enter a valid 10-digit mobile.', pincode: /^[1-9]\d{5}$/.test(v.pincode) ? '' : 'Enter a valid 6-digit PIN code.' })) return;
    guard(async () => {
      await API.updateLead(id, {
        name: v.name, phone: digits, email: v.email, address: v.address, pincode: v.pincode, notes: v.notes,
        ...(l.status === 'installed' && l.booking ? { connection_ref: v.ref, ont_serial: v.ont } : {}),
        area_id: v.pincode === l.pincode ? v.area_id || null : null, // changing the PIN code clears the area
      });
      overlay.close();
      overlay.toast('Saved.');
      onDone?.();
    });
  };
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Edit lead" sub={`${l.ref_code} · ${LEAD[l.status] || l.status} · works in any status. Status, DSA and TIP change with their own buttons.`} />
      <Input label="Customer name" value={v.name} onChangeText={(x) => set('name', x)} error={er.name} />
      <Input label="Mobile" value={v.phone} onChangeText={(x) => set('phone', x)} error={er.phone} keyboardType="phone-pad" maxLength={16} />
      <Input label="Email" value={v.email} onChangeText={(x) => set('email', x)} autoCapitalize="none" keyboardType="email-address" />
      <Input label="PIN code" value={v.pincode} onChangeText={(x) => set('pincode', x.replace(/\D/g, '').slice(0, 6))} error={er.pincode} keyboardType="number-pad" maxLength={6} />
      {areas.length ? <Select label="Area" value={v.area_id} onChange={(x) => set('area_id', x)} hint="Changing the PIN code clears the area." options={[{ value: '', label: '— None —' }, ...areas.map((a) => ({ value: String(a.id), label: a.area }))]} /> : null}
      <Input label="Address" value={v.address} onChangeText={(x) => set('address', x)} maxLength={255} />
      {l.status === 'installed' && l.booking ? (
        <>
          <Input label="FTTH number" value={v.ref} onChangeText={(x) => set('ref', x)} maxLength={60} />
          <Input label="Modem serial number" value={v.ont} onChangeText={(x) => set('ont', x)} maxLength={60} autoCapitalize="characters" />
        </>
      ) : null}
      <Input label="Notes" value={v.notes} onChangeText={(x) => set('notes', x)} maxLength={1000} multiline />
      <Button testID="lead-edit-save" label="Save" busy={busy} block onPress={save} />
    </View>
  );
}

/* ---- delete lead (admin) ---- */
export const openDeleteLead = (overlay: Overlay, l: { id: string; ref_code: string; name: string }, onDone?: () => void) =>
  openConfirm(overlay, {
    title: `Delete lead ${l.ref_code}?`,
    text: `${l.name}: its booking, payout, modem record, chat and history are deleted too. Invoices and payments stay as records, unlinked from the lead. This cannot be undone.`,
    label: 'Delete lead',
    danger: true,
    done: 'Lead deleted.',
    run: () => API.deleteLead(l.id),
    onDone,
  });
