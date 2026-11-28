/* The DSA dashboard: the dashboard frame plus the open tab (`/dsa?tab=leads`). A DSA whose account is still under review or
   suspended sees only a status card (and Chat). A DSA never installs and never pays anything. */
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
import { CommissionTab, Customers, Installs, Tickets } from './Lists';

const TABS = new Set(ROLES.dsa.items.map((i) => i.tab));

function Status({ suspended }: { suspended: boolean }) {
  return (
    <Section top={20}>
      <Card gap={8} style={{ borderLeftWidth: 4, borderLeftColor: colors.blue }}>
        {suspended ? (
          <>
            <T f="display" s={20} w={700} accessibilityRole="header">Your account is suspended.</T>
            <T c={colors.muted}>Please contact Connect Bhai admin.</T>
          </>
        ) : (
          <>
            <T s={12.5} w={800} c={colors.blue}>Activate your account</T>
            <T f="display" s={22} w={700} accessibilityRole="header">Your application is under review.</T>
            <T c={colors.muted}>{"Admin is verifying your KYC and agreement. You'll get a WhatsApp message when approved. DSA registration is free."}</T>
          </>
        )}
      </Card>
    </Section>
  );
}

function Frame() {
  const { tab: raw, filter } = useLocalSearchParams<{ tab?: string; filter?: string }>();
  const tab = raw || 'home';
  const { counts } = useRoleCounts('dsa');
  const pull = usePullTarget();
  const partner = useLoad(() => API.myPartner(), []);
  const go = (next: string, params?: Record<string, string>) => router.push({ pathname: '/dsa', params: { tab: next, ...(params || {}) } });
  const p = partner.data;
  const active = !!p && p.status === 'active';
  const body = () => {
    if (partner.loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={160} /></Section>;
    if (partner.error || !p) return <Section top={20}><LoadError title="Could not load your dashboard." message={errMsg(partner.error || '')} onRetry={() => partner.reload()} /></Section>;
    if (tab === 'chat') return <ChatTab />;
    if (!active) return <Status suspended={p.status === 'suspended'} />;
    if (tab === 'home') return <Home partner={p} go={go} />;
    if (tab === 'careplan') return <CareScreen />;
    if (tab === 'leads') return <Leads pins={p.service_pincodes} initialFilter={filter} />;
    if (tab === 'installs') return <Installs />;
    if (tab === 'customers') return <Customers pins={p.service_pincodes} />;
    if (tab === 'commission') return <CommissionTab />;
    if (tab === 'tickets') return <Tickets />;
    return (
      <Section top={28}>
        <Card>
          <T f="display" s={20} w={700} accessibilityRole="header">This page does not exist.</T>
          <T c={colors.muted}>The link may be old or mistyped.</T>
          <Button small label={'Go to ' + ROLES.dsa.items[0].label} onPress={() => go(ROLES.dsa.items[0].tab)} />
        </Card>
      </Section>
    );
  };
  return (
    <DashContext.Provider value>
      <DashScreen role="dsa" current={TABS.has(tab) ? activeTab('dsa', tab) : tab} counts={counts} onNavigate={(t) => go(t)} {...pull}>
        <View key={tab + (filter || '')} style={{ flex: 1 }}>{body()}</View>
      </DashScreen>
    </DashContext.Provider>
  );
}

export default function DsaDashboard() {
  return (
    <PullRefreshProvider>
      <Frame />
    </PullRefreshProvider>
  );
}
