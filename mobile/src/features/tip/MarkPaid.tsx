/* "Mark plan payment received": the customer paid the plan price to the TIP (or admin) directly, with an optional reference
   (frontend/src/lib/connectbhai/ui.js, "mark-paid"). */
import { View } from 'react-native';

import { API } from '../../lib/api';
import { useForm } from '../../lib/forms';
import { Input } from '../../ui/forms';
import { Button } from '../../ui/kit';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';

function MarkPaid({ id, onDone }: { id: string; onDone?: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, set } = useForm({ reference: '' });
  return (
    <View style={{ gap: 12 }}>
      <DialogTitle title="Mark payment received" />
      <T c={colors.muted} style={{ marginTop: -8 }}>Use this when the customer paid the plan price to you directly (cash or UPI). The customer gets a payment receipt.</T>
      <Input label="Reference (optional)" value={v.reference} onChangeText={(x) => set('reference', x)} maxLength={80} placeholder="Cash, UPI reference…" />
      <Button
        testID="mark-paid-save"
        label="Mark as paid"
        busy={busy}
        block
        onPress={() =>
          guard(async () => {
            await API.markLeadPaid(id, v.reference);
            overlay.close();
            overlay.toast('Payment marked as received.');
            onDone?.();
          })
        }
      />
    </View>
  );
}

export const openMarkPaid = (overlay: ReturnType<typeof useOverlay>, id: string, onDone?: () => void) => overlay.open(<MarkPaid id={id} onDone={onDone} />, 'mark-paid-' + id);
