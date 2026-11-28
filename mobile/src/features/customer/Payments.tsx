/* Customer > Payments (U6 and U7): pay a plan, what is due and paid, and every payment with its Razorpay receipt
   (frontend/src/lib/connectbhai/ui.js, customerPayCard and chargeList). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { fdate, inr } from '../../lib/api/base';
import type { Charge } from '../../lib/api/types';
import { errMsg } from '../../lib/forms';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Select } from '../../ui/forms';
import { Button, Card, Empty, LoadError, Pill, Row, Section, Skeleton, type Tone } from '../../ui/kit';
import { useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';
import { isDue } from './data';
import { planTitle } from './format';
import { openPay, openPayAgain, payPlan } from './pay';

const KIND_NAME: Record<string, string> = { registration_fee: 'Registration fee', platform_fee: 'Platform fee', customer_payment: 'Customer payment', other: 'Other' };
const TONE: Record<string, Tone> = { due: 'warn', paid: 'ok', failed: 'bad', cancelled: 'grey', waived: 'grey' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function PayPlanCard({ leads, onDone }: { leads: { id: string; ref_code: string; paid: boolean; plan: { name: string; price_monthly: number } }[]; onDone: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const [chosen, setWhat] = useState(leads[0]?.id || '');
  const what = leads.some((l) => l.id === chosen) ? chosen : leads[0]?.id || '';   // a refresh can drop the plan that was chosen
  if (!leads.length)
    return (
      <Card gap={6} style={{ borderLeftWidth: 4, borderLeftColor: colors.blue }}>
        <T f="display" s={17} w={700}>Pay your plan</T>
        <T s={13.5} c={colors.muted}>There is no plan amount to pay yet.</T>
      </Card>
    );
  return (
    <Card gap={10} style={{ borderLeftWidth: 4, borderLeftColor: colors.blue }}>
      <T f="display" s={17} w={700}>Pay your plan</T>
      <T s={13.5} c={colors.muted}>Pay your plan price directly to Connect Bhai, any day. The amount is the plan price and includes GST.</T>
      <Select label="Which plan" value={what} onChange={setWhat} options={leads.map((l) => ({ value: l.id, label: `${l.plan.name} (${l.ref_code}) · ${inr(l.plan.price_monthly)}` }))} />
      <T s={12.5} c={colors.muted}>UPI · GPay, PhonePe, Paytm, BHIM · Debit / credit card · Net banking · Wallets</T>
      <Button testID="cust-pay" label="Continue to pay" block busy={busy} onPress={() => (leads.find((l) => l.id === what)?.paid ? openPayAgain(overlay, what, onDone) : guard(() => payPlan(overlay, what, onDone)))} />
      <T s={12.5} c={colors.muted} center>Secure checkout by Razorpay</T>
    </Card>
  );
}

export function ChargeRow({ c, onDone }: { c: Charge; onDone: () => void }) {
  const overlay = useOverlay();
  return (
    <Card gap={5} pad={14}>
      <Row wrap={false} style={{ justifyContent: 'space-between' }}>
        <T w={800} raw style={{ flex: 1 }}>{c.description}</T>
        <Pill label={cap(c.status)} tone={TONE[c.status] || 'grey'} />
      </Row>
      <T f="mono" s={12.5} c={colors.muted} raw>{c.ref_code}</T>
      <T s={13} c={colors.muted}>{KIND_NAME[c.kind] || c.kind}</T>
      <T s={13.5}>{`${inr(c.base_amount)} + GST ${inr(c.gst_amount)} = `}<T s={13.5} w={800} raw>{inr(c.amount)}</T></T>
      <T s={13} c={colors.muted} raw>{c.status === 'paid' ? `Paid ${fdate(c.paid_at)}${c.gateway_payment_id ? ' · ' + c.gateway_payment_id : ''}` : `Raised ${fdate(c.created_at)}`}</T>
      {isDue(c) ? (
        <View style={{ gap: 4, marginTop: 4 }}>
          <Button testID={`pay-${c.id}`} small label={`Pay ${inr(c.amount)}`} onPress={() => openPay(overlay, c.id, onDone)} />
          <T s={12.5} c={colors.muted}>UPI, cards, net banking via Razorpay</T>
        </View>
      ) : null}
    </Card>
  );
}

export default function Payments() {
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => {
    const [leads, charges] = await Promise.all([API.myLeads(), API.myCharges()]);
    return { leads, charges };
  }, []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={200} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const { leads, charges } = data;
  const payable = leads.filter((l) => l.status !== 'lost' && l.plan && Number(l.plan.price_monthly) > 0).map((l) => ({ id: l.id, ref_code: l.ref_code, paid: !!l.payment, plan: { name: planTitle(l.plan), price_monthly: l.plan!.price_monthly } }));
  const due = charges.filter(isDue);
  const sum = (a: Charge[]) => a.reduce((t, c) => t + Number(c.amount), 0);
  const again = () => reload(true);
  const kpi = (label: string, value: string, sub?: string) => (
    <View style={{ width: '48.5%' }}>
      <Card pad={14} gap={2}>
        <T s={12.5} c={colors.muted} w={600}>{label}</T>
        <T f="display" s={22} w={800} c={colors.blue} raw>{value}</T>
        {sub ? <T s={12} c={colors.muted}>{sub}</T> : null}
      </Card>
    </View>
  );
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Payments</T>
      <PayPlanCard leads={payable} onDone={again} />
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        {kpi('Due now', inr(sum(due)), `${due.length} payment${due.length === 1 ? '' : 's'}`)}
        {kpi('Paid', inr(sum(charges.filter((c) => c.status === 'paid'))))}
      </Row>
      {charges.length ? charges.map((c) => <ChargeRow key={c.id} c={c} onDone={again} />) : <Empty><T w={800} center>No payments yet. Use Make a payment above.</T></Empty>}
    </Section>
  );
}
