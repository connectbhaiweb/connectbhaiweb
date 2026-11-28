/* The TIP dashboard: the dashboard frame plus the open tab (`/tip?tab=leads`). Until the account is active, every tab except
   Payments and Chat shows the activation card (registration fee). The TIP Plans tab and the plan upload card are not in the
   app (the live API refuses plan uploads). */
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { API } from '../../lib/api';
import { errMsg } from '../../lib/forms';
import { useLoad } from '../../lib/useLoad';
import CareScreen from '../care/CareScreen';
import ChatTab from '../chat/ChatTab';
import { Button, Card, LoadError, Section, Skeleton } from '../../ui/kit';
import { DashContext } from '../../ui/chrome';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { DashScreen } from '../dashboard/DashScreen';
import { activeTab, ROLES } from '../dashboard/nav';
import { PullRefreshProvider, usePullTarget } from '../dashboard/refresh';
import { useRoleCounts } from '../dashboard/useRoleCounts';
import Home from './Home';
import Leads from './Leads';
import Payments, { Activation } from './Payments';
import Tickets from './Tickets';

const TABS = new Set(ROLES.tip.items.flatMap((i) => [i.tab, ...(i.also || [])]));
const FILTER_OF: Record<string, string> = { bookings: 'booked', customers: 'installed' };

function Frame() {
  const { tab: raw, filter } = useLocalSearchParams<{ tab?: string; filter?: string }>();
  const tab = raw || 'home';
  const { counts } = useRoleCounts('tip');
  const pull = usePullTarget();
  const partner = useLoad(() => API.myPartner(), []);
  const go = (next: string, params?: Record<string, string>) => router.push({ pathname: '/tip', params: { tab: next, ...(params || {}) } });
  const p = partner.data;
  const body = () => {
    if (partner.loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={160} /></Section>;
    if (partner.error || !p) return <Section top={20}><LoadError title="Could not load your dashboard." message={errMsg(partner.error || '')} onRetry={() => partner.reload()} /></Section>;
    if (tab === 'chat') return <ChatTab />;
    if (tab === 'payments') return <Payments partner={p} />;
    if (p.status !== 'active') return <Activation partner={p} />;
    if (tab === 'home') return <Home partner={p} go={go} />;
    if (tab === 'careplan') return <CareScreen />;
    if (tab === 'leads' || tab === 'bookings' || tab === 'customers') return <Leads pins={p.service_pincodes} initialFilter={filter || FILTER_OF[tab]} go={go} />;
    if (tab === 'tickets') return <Tickets />;
    return (
      <Section top={28}>
        <Card>
          <T f="display" s={20} w={700} accessibilityRole="header">This page does not exist.</T>
          <T c={colors.muted}>The link may be old or mistyped.</T>
          <Button small label={'Go to ' + ROLES.tip.items[0].label} onPress={() => go(ROLES.tip.items[0].tab)} />
        </Card>
      </Section>
    );
  };
  return (
    <DashContext.Provider value>
      <DashScreen role="tip" current={TABS.has(tab) ? activeTab('tip', tab) : tab} counts={counts} onNavigate={(t) => go(t)} {...pull}>
        <View key={tab + (filter || '')} style={{ flex: 1 }}>{body()}</View>
      </DashScreen>
    </DashContext.Provider>
  );
}

export default function TipDashboard() {
  return (
    <PullRefreshProvider>
      <Frame />
    </PullRefreshProvider>
  );
}
