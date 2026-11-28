/* Admin > Settings (M17): the 7 fee and payout settings and the auto-assign switch (frontend/src/lib/connectbhai/ui.js, adminSettings).
   Every money setting is a row in the database; changes apply to new charges only. */
import { View } from 'react-native';

import { API } from '../../lib/api';
import { useForm } from '../../lib/forms';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input } from '../../ui/forms';
import { Button, Card, LoadError, Section, Skeleton } from '../../ui/kit';
import { useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';

const FIELDS: [string, string, string, string][] = [
  ['registration_fee_tip', 'TIP registration fee (₹, before GST)', 'Paid by a TIP when registering', 'st-tip'],
  ['tip_install_fee', 'TIP install fee per installed lead (₹, before GST)', 'Charged to the TIP when an installation is completed', 'st-inst'],
  ['care_plan_fee_per_lead', 'Care Plan fee per lead (₹, before GST)', 'Paid by the TIP to turn Care Plan on for a customer', 'st-cp'],
  ['dsa_payout_per_lead', 'DSA payout per installed lead (₹)', 'Paid to the DSA only when the lead is installed', 'st-pay'],
  ['tip_job_earning', 'TIP earning per installed job (₹)', 'Amount shown in the “job completed” WhatsApp to the TIP', 'st-job'],
  ['lead_target_default', 'Leads promised per DSA / TIP per month', 'Same for every DSA and TIP; shown as their monthly target', 'st-target'],
  ['gst_percent', 'GST (%)', 'Added to all TIP charges', 'st-gst'],
];

function FeesForm({ start, onSaved }: { start: Record<string, string>; onSaved: () => void }) {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { values: v, errors: e, set, check } = useForm(start);
  const save = () => {
    const next: Record<string, string> = {};
    FIELDS.forEach(([k]) => {
      const n = Number(v[k]);
      next[k] = v[k] === '' || !(n >= 0) || (k === 'gst_percent' && n > 100) ? (k === 'gst_percent' ? 'Enter 0 to 100.' : 'Enter 0 or more.') : '';
    });
    if (!check(next)) return;
    guard(async () => {
      await API.saveSettings(Object.fromEntries(FIELDS.map(([k]) => [k, v[k]])));
      overlay.toast('Settings saved.');
      onSaved();
    });
  };
  return (
    <Card gap={12}>
      <T f="display" s={17} w={700}>Fees & payouts</T>
      <T s={13} c={colors.muted}>Saved in the database. Changes apply to new charges only; amounts already charged do not change.</T>
      {FIELDS.map(([k, label, hint]) => (
        <Input key={k} label={label} hint={hint} value={v[k]} onChangeText={(x) => set(k, x.replace(/[^\d.]/g, ''))} error={e[k]} keyboardType="decimal-pad" />
      ))}
      <Button testID="settings-save" label="Save settings" busy={busy} block onPress={save} />
    </Card>
  );
}

export default function Settings() {
  const overlay = useOverlay();
  const [busy, guard] = useGuard();
  const { data: st, error, loading, reload, refresh, refreshing } = useLoad(() => API.getSettings(), []);
  useAutoRefresh(() => reload(true));
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={300} /></Section>;
  if (error || !st) return <Section top={20}><LoadError title="Could not load this page." message={error || ''} onRetry={() => reload()} /></Section>;
  const auto = Number(st.auto_assign) === 1;
  const start = Object.fromEntries(FIELDS.map(([k]) => [k, String((st as unknown as Record<string, number | undefined>)[k] ?? (k === 'lead_target_default' ? 20 : ''))]));
  return (
    <Section top={20} bottom={28} style={{ gap: 14 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Settings</T>
      <FeesForm start={start} onSaved={() => reload(true)} />
      <Card gap={8}>
        <T f="display" s={17} w={700}>Lead assignment</T>
        <T w={800}>{`Auto-assign new leads by PIN code is ${auto ? 'ON' : 'OFF'}`}</T>
        <T s={13} c={colors.muted}>
          {auto
            ? 'Each new request goes to the DSA serving that PIN code with the fewest open leads. The DSA calls, follows up and books it; then admin or the DSA assigns the TIP who installs it.'
            : 'Every new request waits in Leads for you to assign it.'}
        </T>
        <View>
          <Button
            testID="settings-auto"
            small
            variant={auto ? 'ghost' : 'primary'}
            label={`Turn ${auto ? 'off' : 'on'}`}
            busy={busy}
            onPress={() =>
              guard(async () => {
                await API.setAutoAssign(!auto);
                overlay.toast('Auto-assign turned ' + (!auto ? 'on.' : 'off.'));
                reload(true);
              })
            }
          />
        </View>
      </Card>
    </Section>
  );
}
