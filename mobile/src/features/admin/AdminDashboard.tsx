/* The Admin dashboard: the dashboard frame plus the open tab. The tab is in the address (`/admin?tab=leads`), so the Android
   Back button returns to the previous tab, like the website.  */
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import CareScreen from '../care/CareScreen';
import ChatTab from '../chat/ChatTab';
import { Button, Card, Section } from '../../ui/kit';
import { DashContext } from '../../ui/chrome';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';
import { DashScreen } from '../dashboard/DashScreen';
import { activeTab, ROLES } from '../dashboard/nav';
import { PullRefreshProvider, usePullTarget } from '../dashboard/refresh';
import { useRoleCounts } from '../dashboard/useRoleCounts';
import Billing from './Billing';
import Cities from './Cities';
import Customers from './Customers';
import Leads from './Leads';
import Locations from './Locations';
import Messages from './Messages';
import Overview from './Overview';
import Partners from './Partners';
import Reports from './Reports';
import { PayoutHistory, Payouts } from './Payouts';
import Plans from './Plans';
import Providers from './Providers';
import Settings from './Settings';
import Team from './Team';

const TABS = new Set(ROLES.admin.items.map((i) => i.tab));

function Body({ tab, filter, go }: { tab: string; filter?: string; go: (tab: string, params?: Record<string, string>) => void }) {
  if (tab === 'overview') return <Overview go={go} />;
  if (tab === 'careplan') return <CareScreen />;
  if (tab === 'leads') return <Leads initialFilter={filter} />;
  if (tab === 'customers') return <Customers />;
  if (tab === 'partners') return <Partners />;
  if (tab === 'team') return <Team />;
  if (tab === 'cities') return <Cities />;
  if (tab === 'locations') return <Locations />;
  if (tab === 'billing') return <Billing go={go} />;
  if (tab === 'commissions') return <Payouts />;
  if (tab === 'payments') return <PayoutHistory />;
  if (tab === 'messages') return <Messages />;
  if (tab === 'chat') return <ChatTab />;
  if (tab === 'reports') return <Reports />;
  if (tab === 'plans') return <Plans />;
  if (tab === 'providers') return <Providers />;
  if (tab === 'settings') return <Settings />;
  if (!TABS.has(tab))
    return (
      <Section top={28}>
        <Card>
          <T f="display" s={20} w={700} accessibilityRole="header">This page does not exist.</T>
          <T c={colors.muted}>The link may be old or mistyped.</T>
          <Button small label={'Go to ' + ROLES.admin.items[0].label} onPress={() => go(ROLES.admin.items[0].tab)} />
        </Card>
      </Section>
    );
  return null;
}

function Frame() {
  const { tab: raw, filter } = useLocalSearchParams<{ tab?: string; filter?: string }>();
  const tab = raw || 'overview';
  const { counts } = useRoleCounts('admin');
  const pull = usePullTarget();
  const go = (next: string, params?: Record<string, string>) => router.push({ pathname: '/admin', params: { tab: next, ...(params || {}) } });
  return (
    <DashContext.Provider value>
      <DashScreen role="admin" current={activeTab('admin', tab)} counts={counts} onNavigate={(t) => go(t)} {...pull}>
        <View key={tab + (filter || '')} style={{ flex: 1 }}>
          <Body tab={tab} filter={filter} go={go} />
        </View>
      </DashScreen>
    </DashContext.Provider>
  );
}

export default function AdminDashboard() {
  return (
    <PullRefreshProvider>
      <Frame />
    </PullRefreshProvider>
  );
}
