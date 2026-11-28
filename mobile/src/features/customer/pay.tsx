/* Paying a charge from the Customer dashboard: the plan price of a request, or any open charge. The server prices every
   charge; Razorpay opens from API.payCharge (web: payPlan and openPay in ui.js). */
import { useState } from 'react';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { inr } from '../../lib/api/base';
import type { Charge } from '../../lib/api/types';
import { errMsg } from '../../lib/forms';
import { PaySuccess } from '../payments/dialogs';
import { Button, Facts, Row } from '../../ui/kit';
import { DialogTitle, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';

type Overlay = ReturnType<typeof useOverlay>;

function PayDialog({ charge: c, onDone }: { charge: Charge; onDone: () => void }) {
  const overlay = useOverlay();
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready');
  const pay = async () => {
    setState('busy');
    try {
      const paid = await API.payCharge(c.id);
      onDone();
      overlay.open(<PaySuccess charge={paid} />, 'paid-' + c.id);
    } catch (e) {
      setState('failed');
      overlay.toast(errMsg(e), true);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title={`Pay ${inr(c.amount)}`} />
      <Facts rows={[[c.description, inr(c.base_amount)], ['GST', inr(c.gst_amount)], ['Total', inr(c.amount)], ['Reference', c.ref_code, true]]} />
      <Button testID="pay-now" label={state === 'busy' ? 'Processing payment…' : state === 'failed' ? 'Try again' : `Pay ${inr(c.amount)}`} block disabled={state === 'busy'} onPress={pay} />
      <T s={14} c={colors.muted} center>🔒 Secure payment by Razorpay. You choose UPI, card, net banking or wallet on the next screen.</T>
    </View>
  );
}

function PayAgain({ leadId, onDone }: { leadId: string; onDone: () => void }) {
  const overlay = useOverlay();
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Pay again?" />
      <T c={colors.muted}>You already paid this plan. Pay again?</T>
      <Row>
        <Button testID="pay-again-yes" label="Pay again" onPress={() => { overlay.close(); payPlan(overlay, leadId, onDone); }} />
        <Button label="Cancel" variant="ghost" onPress={overlay.close} />
      </Row>
    </View>
  );
}

/** A plan that already shows Paid asks before a second payment. */
export const openPayAgain = (overlay: Overlay, leadId: string, onDone: () => void) => overlay.open(<PayAgain leadId={leadId} onDone={onDone} />, 'pay-again-' + leadId);

/** Opens the secure payment of one open charge. */
export async function openPay(overlay: Overlay, id: string, onDone: () => void) {
  try {
    const c = (await API.myCharges()).find((x) => x.id === id);
    if (!c) return overlay.toast('Payment not found.', true);
    overlay.open(<PayDialog charge={c} onDone={onDone} />, 'pay-' + id);
  } catch (e) {
    overlay.toast(errMsg(e), true);
  }
}

/** The customer pays the plan price of one request: the server makes (or reuses) the charge, then the payment opens. */
export async function payPlan(overlay: Overlay, leadId: string, onDone: () => void) {
  try {
    const c = await API.customerPay({ lead_id: leadId });
    await openPay(overlay, c.id, onDone);
  } catch (e) {
    overlay.toast(errMsg(e), true);
  }
}
