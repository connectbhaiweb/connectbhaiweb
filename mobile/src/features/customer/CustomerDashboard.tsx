/* The Customer dashboard: the dashboard frame plus the open tab. The tab is in the address (`/my?tab=payments`), so the
   Android Back button returns to the previous tab, like the website. */
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import CareScreen from '../care/CareScreen';
import ChatTab from '../chat/ChatTab';
import { Card, Section } from '../../ui/kit';
import { DashContext } from '../../ui/chrome';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { DashScreen } from '../dashboard/DashScreen';
import { activeTab, ROLES } from '../dashboard/nav';
import { PullRefreshProvider, usePullTarget } from '../dashboard/refresh';
import { useRoleCounts } from '../dashboard/useRoleCounts';
import Bookings from './Bookings';
import Payments from './Payments';
import Support from './Support';

const TABS = new Set(ROLES.customer.items.map((i) => i.tab));

function Body({ tab, refCode, go }: { tab: string; refCode?: string; go: (tab: string, params?: Record<string, string>) => void }) {
  if (tab === 'bookings') return <Bookings go={go} refCode={refCode} />;
  if (tab === 'support') return <Support />;
  if (tab === 'devices') return <CareScreen />;
  if (tab === 'payments') return <Payments />;
  if (tab === 'chat') return <ChatTab />;
  return (
    <Section top={28}>
      <Card>
        <T f="display" s={20} w={700} accessibilityRole="header">This page does not exist</T>
        <T c={colors.muted}>Use the menu below to open one of your pages.</T>
      </Card>
    </Section>
  );
}

function Frame() {
  const { tab: raw, ref } = useLocalSearchParams<{ tab?: string; ref?: string }>();
  const tab = raw || 'bookings';
  const { counts } = useRoleCounts('customer');
  const pull = usePullTarget();
  const go = (next: string, params?: Record<string, string>) => router.push({ pathname: '/my', params: { tab: next, ...(params || {}) } });
  return (
    <DashContext.Provider value>
      <DashScreen role="customer" current={TABS.has(tab) ? activeTab('customer', tab) : tab} counts={counts} onNavigate={(t) => go(t)} {...pull}>
        <View key={tab + (ref || '')} style={{ flex: 1 }}>
          <Body tab={tab} refCode={ref} go={go} />
        </View>
      </DashScreen>
    </DashContext.Provider>
  );
}

export default function CustomerDashboard() {
  return (
    <PullRefreshProvider>
      <Frame />
    </PullRefreshProvider>
  );
}
