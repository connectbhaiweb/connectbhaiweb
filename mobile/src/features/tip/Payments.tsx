/* TIP > Payments (T5, T6): the registration fee and the platform fee per installation payable to Connect Bhai, what is due
   and paid, and every fee with Pay. Also the activation card for an account that is not active yet
   (frontend/src/lib/connectbhai/ui.js, tab "payments" and activationCard). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { inr } from '../../lib/api/base';
import type { Partner } from '../../lib/api/mappers';
import type { Charge } from '../../lib/api/types';
import { errMsg } from '../../lib/forms';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Button, Card, Facts, LoadError, Section, Skeleton } from '../../ui/kit';
import { ServerList } from '../../ui/list';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { ChargeRow } from '../customer/Payments';
import { openPay } from '../customer/pay';
import { usePullRefresh } from '../dashboard/refresh';

type Stats = { charges: Record<string, number>; charges_count: Record<string, number> };

export function Activation({ partner }: { partner: Partner }) {
  const overlay = useOverlay();
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload } = useLoad(() => API.myCharges(), [tick]);
  if (partner.status === 'suspended')
    return (
      <Section top={20}>
        <Card gap={6}>
          <T f="display" s={20} w={700} accessibilityRole="header">Your account is suspended.</T>
          <T c={colors.muted}>Please contact Connect Bhai admin.</T>
        </Card>
      </Section>
    );
  if (loading) return <Section top={20}><Skeleton height={180} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const fee = data.find((c) => c.kind === 'registration_fee' && ['due', 'failed'].includes(c.status));
  return (
    <Section top={20} bottom={28}>
      <Card gap={10} style={{ borderLeftWidth: 4, borderLeftColor: colors.blue }}>
        <T s={12.5} w={800} c={colors.blue}>Activate your account</T>
        <T f="display" s={22} w={700} accessibilityRole="header">{partner.approved_at ? "You're approved. Pay the registration fee to start getting leads." : 'Your application is under review.'}</T>
        <T c={colors.muted}>{partner.approved_at ? 'Leads, bookings and payouts open as soon as the payment is confirmed.' : "Admin is verifying your KYC and agreement. You'll get a WhatsApp message when approved."}</T>
        {fee ? (
          <>
            <Facts rows={[[fee.description, inr(fee.base_amount)], ['GST', inr(fee.gst_amount)], ['Total', inr(fee.amount)]]} />
            <Button testID="pay-registration" label={`Pay ${inr(fee.amount)} now`} block onPress={() => openPay(overlay, fee.id, () => setTick((n) => n + 1))} />
            <T s={12.5} c={colors.muted}>UPI, cards, net banking via Razorpay</T>
          </>
        ) : null}
      </Card>
    </Section>
  );
}

export default function Payments({ partner }: { partner: Partner }) {
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(async () => (await API.dashboard({ months: 1 })) as unknown as Stats, []);
  useAutoRefresh(() => {
    reload(true);
    setTick((n) => n + 1);
  });
  usePullRefresh(refresh, refreshing);
  if (loading && !data) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={140} /></Section>;
  if (!data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  const c = data.charges || {};
  const cc = data.charges_count || {};
  const dueN = (cc.pending || 0) + (cc.due || 0) + (cc.failed || 0);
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
      <T f="display" s={24} w={700} accessibilityRole="header">Payments to Connect Bhai</T>
      <T s={14} c={colors.muted}>{`Registration fee and the platform fee of ${inr(partner.commission_per_install)} per installation (plus GST), payable to Connect Bhai.`}</T>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        {kpi('Due now', inr((c.pending || 0) + (c.due || 0) + (c.failed || 0)), `${dueN} payment${dueN === 1 ? '' : 's'}`)}
        {kpi('Paid', inr(c.paid || 0))}
      </View>
      <ServerList<Charge>
        label="Search payments"
        depsKey={`ch|${tick}`}
        empty="Nothing due to Connect Bhai."
        load={(page, limit, q) => API.pageCharges({ page, limit, q })}
        render={(x) => <ChargeRow key={x.id} c={x} onDone={() => setTick((n) => n + 1)} />}
      />
    </Section>
  );
}
