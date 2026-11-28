/* Live step-by-step progress of a restart, Wi-Fi change, line speed test or status refresh (STEPS and HEAD as on the
   website's Care plan list). A restart or Wi-Fi change follows the saved command until it is done or failed; a line test
   or refresh waits for its own request, which the screen passes in as `run`. */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { API } from '../../lib/api';
import { errMsg } from '../../lib/forms';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors, radius } from '../../ui/theme';

export type ActionKind = 'reboot' | 'wifi'; // saved modem commands (the kinds the customer screen already used)
export type JobKind = 'test' | 'refresh';
type Kind = ActionKind | JobKind;
const STEPS: Record<Kind, string[]> = {
  reboot: ['Command sent', 'Waiting for your modem to pick it up (about a minute)', 'Modem is restarting (about 2 minutes)', 'Modem is back online'],
  wifi: ['Command sent', 'Waiting for your modem to pick it up (about a minute)', 'Applying the new Wi-Fi settings', 'Wi-Fi is updated'],
  refresh: ['Asking the modem for its status', 'Modem answered', 'Status updated'],
  test: ['Command sent to the server', 'Modem is testing the line (up to 5 minutes)', 'Result ready'],
};
const HEAD: Record<Kind, [string, string]> = {
  reboot: ['Restarting your router', 'Restart finished'],
  wifi: ['Changing your Wi-Fi', 'Wi-Fi changed'],
  refresh: ['Refreshing status', 'Status refreshed'],
  test: ['Testing the line speed', 'Speed test finished'],
};
type State = 'queued' | 'sent' | 'done' | 'failed' | 'timeout';

/** A line test or refresh: `run` does the request, calls `accepted` once the server has taken it and returns the result text. */
export type JobRun = (accepted: () => void) => Promise<string>;
type Props = { onFinished: () => void } & ({ kind: ActionKind; bookingId: string; ssid?: string } | { kind: JobKind; run: JobRun });

export function Progress(props: Props) {
  const { kind, onFinished } = props;
  const bookingId = props.kind === 'reboot' || props.kind === 'wifi' ? props.bookingId : '';
  const ssid = props.kind === 'wifi' ? props.ssid : undefined;
  const [run] = useState(() => (props.kind === 'test' || props.kind === 'refresh' ? props.run : undefined)); // the screen keys one box per request, so it is read once
  const { toast } = useOverlay();
  const [state, setState] = useState<State>('queued');
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const [stage, setStage] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const finished = useRef(onFinished);
  const alive = useRef(true);
  const started = useRef(false);
  useEffect(() => {
    finished.current = onFinished;
  }, [onFinished]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // restart / Wi-Fi change: follow the saved command
  useEffect(() => {
    if (run) return;
    let off = false;
    let ticks = 0;
    const startedAt = Date.now();
    const timer = setInterval(async () => {
      ticks++;
      setSeconds(Math.round((Date.now() - startedAt) / 1000));
      if (Date.now() - startedAt > 25 * 60 * 1000) {
        clearInterval(timer);
        return setState('timeout');
      }
      if (ticks % 4) return;
      try {
        const a = (await API.deviceLog(bookingId)).find((x) => x.action === kind);
        if (off || !a) return;
        const next: State = a.status === 'done' ? 'done' : a.status === 'failed' ? 'failed' : a.status === 'sent' ? 'sent' : 'queued';
        setState(next);
        setError(a.error || '');
        if (next === 'done' || next === 'failed') {
          clearInterval(timer);
          finished.current();
          if (next === 'done') toast(kind === 'reboot' ? 'Restart finished. Your router is back.' : 'Wi-Fi changed.');
        }
      } catch {
        /* keep waiting; the next poll tries again */
      }
    }, 1000);
    return () => {
      off = true;
      clearInterval(timer);
    };
  }, [bookingId, kind, toast, run]);

  // line test / refresh: run the request once and count the seconds until it ends
  useEffect(() => {
    if (!run || started.current) return;
    started.current = true;
    run(() => alive.current && setStage(1))
      .then((text) => {
        if (!alive.current) return;
        setResult(text);
        setState('done');
        finished.current();
      })
      .catch((e) => {
        if (!alive.current) return;
        setError(errMsg(e));
        setState('failed');
        finished.current();
      });
  }, [run]);
  const over = state === 'done' || state === 'failed' || state === 'timeout';
  useEffect(() => {
    if (!run || over) return;
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [run, over]);

  const step = state === 'done' ? STEPS[kind].length : run ? stage : state === 'sent' ? 2 : 1;
  const bad = state === 'failed' || state === 'timeout';
  const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  const head = state === 'done' ? HEAD[kind][1] : state === 'failed' ? 'Could not finish' : state === 'timeout' ? 'Still waiting for the modem' : HEAD[kind][0];
  const note =
    state === 'done'
      ? run ? result : kind === 'wifi' ? ['Join ', ssid || 'your Wi-Fi', ' ', `on your phone or laptop${ssid ? ' with the new password' : ''}.`] : 'Your internet is back.'
      : state === 'failed' ? error || (run ? 'Could not reach the modem. Try again.' : 'The modem did not accept it. Please try again.')
      : state === 'timeout' ? 'The modem has not checked in. It will apply this when it is back online. Check that it is powered on.'
      : run ? kind === 'test' ? 'The router is downloading a test file. This can take 1–5 minutes.' : '' : kind === 'wifi' ? 'Phones and laptops on this Wi-Fi will disconnect. Reconnect after about a minute.' : 'Internet and Wi-Fi are off for about 2 minutes. You do not need to do anything.';

  return (
    <View accessibilityLiveRegion="polite" style={{ borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 16, paddingVertical: 14, gap: 8, borderColor: state === 'done' ? '#BFE6CC' : bad ? '#F3C6BE' : '#D6E0F5', backgroundColor: state === 'done' ? '#F0FBF4' : bad ? '#FFF4F2' : '#F4F7FF' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
        <T s={15} w={800} style={{ flex: 1 }}>{head}</T>
        {state === 'done' || bad ? null : <T s={13} c={colors.muted} raw>{clock}</T>}
      </View>
      {STEPS[kind].map((text, i) => {
        const ok = i < step;
        const current = !bad && state !== 'done' && i === step;
        const failed = bad && i === step;
        const tone = ok ? '#15803D' : failed ? '#B91C1C' : current ? colors.ink : colors.muted;
        return (
          <View key={text} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: current ? colors.blue : tone, backgroundColor: ok ? '#16A34A' : failed ? '#DC2626' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {current ? <ActivityIndicator size={12} color={colors.blue} /> : <T s={12} w={700} lh={16} c={ok || failed ? colors.white : tone} raw>{ok ? '✓' : failed ? '✕' : i + 1}</T>}
            </View>
            <T s={14} w={current || failed ? 700 : 400} c={tone} style={{ flex: 1 }}>{text}</T>
          </View>
        );
      })}
      {note.length ? <T s={13} c="#4A5876">{note}</T> : null}
    </View>
  );
}
