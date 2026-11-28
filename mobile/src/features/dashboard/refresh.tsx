/* Pull to refresh for a dashboard tab: the open tab hands its refresh function to the frame (usePullRefresh) and the frame
   wires it to the page's pull gesture (usePullTarget). */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type Fn = () => Promise<void> | void;
type Ctx = { register: (fn: Fn | null, busy: boolean) => void; run: () => void; busy: boolean };
const Context = createContext<Ctx>({ register: () => {}, run: () => {}, busy: false });

export function PullRefreshProvider({ children }: { children: ReactNode }) {
  const fn = useRef<Fn | null>(null);
  const [busy, setBusy] = useState(false);
  const register = useCallback((f: Fn | null, b: boolean) => {
    fn.current = f;
    setBusy(b);
  }, []);
  const run = useCallback(() => void fn.current?.(), []);
  const value = useMemo(() => ({ register, run, busy }), [register, run, busy]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** For the frame: what the pull gesture calls, and whether to show the spinner. */
export function usePullTarget() {
  const { run, busy } = useContext(Context);
  return { onRefresh: run, refreshing: busy };
}

/** For a tab: `refresh` is what a pull should do, `busy` shows the spinner. */
export function usePullRefresh(refresh: Fn, busy: boolean) {
  const { register } = useContext(Context);
  useEffect(() => {
    register(refresh, busy);
    return () => register(null, false);
  }, [register, refresh, busy]);
}
