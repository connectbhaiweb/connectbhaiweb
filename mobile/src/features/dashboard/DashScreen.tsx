/* The frame of all four dashboards on a phone: dark top bar (logo, search, WhatsApp, EN / हिं, bell, account menu), the page,
   and the bottom bar with the first 4 tabs and "More" (frontend/src/components/dashboard/{Topbar,BottomNav}.jsx). */
import { Bell, ChevronDown, Ellipsis, Search, Store, UserRound, X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLanguage } from '../../i18n/LanguageProvider';
import { initials, ROLE_NAME, type Role } from '../../lib/api/base';
import { SUPPORT_PHONE_WA } from '../../lib/contact';
import { openUrl } from '../../lib/links';
import { useSession } from '../../lib/session';
import { LangToggle, Logo } from '../../ui/brand';
import { Input } from '../../ui/forms';
import { goHome } from '../../ui/nav';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors, radius } from '../../ui/theme';
import { openAccount } from '../account/dialogs';
import { TAB_ICONS } from './icons';
import { badgeText, FEES, ROLES, type BadgeKind } from './nav';
import { search, type Hit } from './search';
import type { Counts } from './useRoleCounts';

const BAR = '#071539';
const RED = '#F43F4A';

function Bubble({ n }: { n: number }) {
  return (
    <View style={{ position: 'absolute', top: 0, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: RED, borderWidth: 2, borderColor: BAR, alignItems: 'center', justifyContent: 'center' }}>
      <T s={10} w={800} lh={14} c={colors.white} raw>{n > 9 ? '9+' : n}</T>
    </View>
  );
}

function RoundButton({ label, onPress, children, testID, bg }: { label: string; onPress: () => void; children: ReactNode; testID?: string; bg?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Pressable>
  );
}

function WhatsAppGlyph() {
  return <T s={17} w={800} c={colors.white} raw>W</T>;
}

type Props = {
  role: Role;
  current: string;
  counts: Counts;
  onNavigate: (tab: string) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  children: ReactNode;
};

export function DashScreen({ role, current, counts, onNavigate, onRefresh, refreshing, children }: Props) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const overlay = useOverlay();
  const { user, signOut } = useSession();
  const cfg = ROLES[role];
  const [more, setMore] = useState(false);
  const [acct, setAcct] = useState(false);
  const [find, setFind] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ q: string; list: Hit[] }>({ q: '', list: [] });

  useEffect(() => {
    const text = q.trim();
    if (!text) return;
    let off = false;
    const timer = setTimeout(() => search(role, text).then((list) => !off && setHits({ q: text, list })), 160);
    return () => {
      off = true;
      clearTimeout(timer);
    };
  }, [q, role]);
  useEffect(() => {
    if (!more && !acct && !find) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setMore(false);
      setAcct(false);
      setFind(false);
      return true;
    });
    return () => sub.remove();
  }, [more, acct, find]);

  const many = cfg.items.length > 5;
  const shown = many ? cfg.items.slice(0, 4) : cfg.items;
  const inMore = many && !shown.some((i) => i.tab === current);
  const list = q.trim() && hits.q === q.trim() ? hits.list : [];
  const go = (tab: string) => {
    setMore(false);
    setAcct(false);
    setFind(false);
    setQ('');
    onNavigate(tab);
  };
  const chat = counts.chat || 0;
  const fee = FEES[role];
  const dot = (kind: BadgeKind | undefined, n: number | undefined) => !!kind && !!n;

  return (
    <View style={{ flex: 1, backgroundColor: BAR }}>
      <View style={{ height: insets.top, backgroundColor: BAR }} />
      <View style={{ height: 62, backgroundColor: BAR, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
        <Logo height={28} onPress={() => goHome()} />
        <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <RoundButton testID="dash-search" label={t('Search')} onPress={() => setFind((v) => !v)}>
            <Search size={22} color={colors.white} />
          </RoundButton>
          <RoundButton testID="dash-wa" label={t('WhatsApp support')} bg="#048A3C" onPress={() => openUrl(`https://wa.me/${SUPPORT_PHONE_WA}`)}>
            <WhatsAppGlyph />
          </RoundButton>
          <LangToggle />
          <Pressable testID="dash-bell" accessibilityRole="button" accessibilityLabel={chat ? t(`Messages, ${chat} unread`) : t('Messages')} onPress={() => go('chat')} hitSlop={4} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Bell size={24} color={colors.white} />
            {chat ? <Bubble n={chat} /> : null}
          </Pressable>
          <Pressable testID="dash-account" accessibilityRole="button" accessibilityLabel={t('Account menu')} accessibilityState={{ expanded: acct }} onPress={() => setAcct((v) => !v)} hitSlop={4} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#DCE7FF', alignItems: 'center', justifyContent: 'center' }}>
              {role === 'tip' ? <Store size={18} color={colors.ink} /> : role === 'admin' ? <UserRound size={18} color={colors.ink} /> : <T f="display" s={14} w={800} raw>{initials(user?.full_name)}</T>}
            </View>
            <ChevronDown size={16} color={colors.white} />
          </Pressable>
        </View>
      </View>

      {find ? (
        <View style={{ backgroundColor: BAR, paddingHorizontal: 12, paddingBottom: 10 }}>
          <Input label="Search" noLabel autoFocus placeholder={SEARCH_HINT[role]} value={q} onChangeText={setQ} autoCapitalize="none" returnKeyType="search" />
          {list.length ? (
            <View style={{ marginTop: 6, backgroundColor: colors.surface, borderRadius: radius.md, overflow: 'hidden' }}>
              {list.map((h) => (
                <Pressable key={h.kind + h.tab + h.title} accessibilityRole="button" onPress={() => go(h.tab)} style={{ paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.line }}>
                  <T s={11} w={800} c={colors.blue} caps={1}>{h.kind}</T>
                  <T s={14.5} w={700} raw>{h.title}</T>
                  <T s={13} c={colors.muted} raw>{h.sub}</T>
                </Pressable>
              ))}
            </View>
          ) : q.trim() && hits.q === q.trim() ? (
            <T s={13} c={colors.heroText} style={{ marginTop: 6 }}>{`Nothing found for "${q.trim()}".`}</T>
          ) : null}
        </View>
      ) : null}

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[colors.blue]} /> : undefined}>
          {children}
        </ScrollView>
        {acct ? (
          <>
            <Pressable accessibilityLabel={t('Close')} onPress={() => setAcct(false)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
            <View testID="dash-menu" accessibilityRole="menu" style={{ position: 'absolute', top: 6, right: 8, minWidth: 210, backgroundColor: colors.surface, borderRadius: 14, padding: 8, gap: 2, boxShadow: '0 24px 40px -16px rgba(0,0,0,0.5)' }}>
              <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.line, marginBottom: 4 }}>
                <T s={14} w={800} raw>{user?.full_name}</T>
                <T s={12} c={colors.muted}>{ROLE_NAME[role]}</T>
              </View>
              {fee ? <MenuItem label={fee[1]} onPress={() => go(fee[0])} /> : null}
              <MenuItem label="My account" onPress={() => { setAcct(false); openAccount(overlay); }} />
              <MenuItem label="Go to website" onPress={() => { setAcct(false); goHome(); }} />
              <MenuItem testID="dash-logout" label="Log out" onPress={() => { setAcct(false); signOut().then(() => goHome()); }} />
            </View>
          </>
        ) : null}
      </KeyboardAvoidingView>

      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 2, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8 + insets.bottom, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line }}>
        {shown.map(({ tab, label, short, badge }) => {
          const Icon = TAB_ICONS[role][tab];
          const on = current === tab;
          return (
            <Pressable key={tab} testID={`tab-${tab}`} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => go(tab)} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 2, borderRadius: 14, backgroundColor: on ? '#EBF1FD' : undefined }}>
              <View>
                <Icon size={26} strokeWidth={1.7} color={on ? '#0855D9' : '#152052'} />
                {dot(badge, counts[tab]) ? <View accessibilityLabel={t(`${counts[tab]} new`)} style={{ position: 'absolute', top: -1, right: -3, width: 9, height: 9, borderRadius: 5, backgroundColor: '#FF4D4F', borderWidth: 2, borderColor: colors.white }} /> : null}
              </View>
              <T s={12.5} w={on ? 700 : 500} c={on ? '#0855D9' : '#152052'} lh={16} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{short || label}</T>
            </Pressable>
          );
        })}
        {many ? (
          <Pressable testID="tab-more" accessibilityRole="tab" accessibilityState={{ selected: inMore, expanded: more }} onPress={() => setMore(true)} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 2, borderRadius: 14, backgroundColor: inMore ? '#EBF1FD' : undefined }}>
            <Ellipsis size={26} strokeWidth={1.7} color={inMore ? '#0855D9' : '#152052'} />
            <T s={12.5} w={inMore ? 700 : 500} c={inMore ? '#0855D9' : '#152052'} lh={16}>More</T>
          </Pressable>
        ) : null}
      </View>

      <Modal visible={more} transparent animationType="slide" onRequestClose={() => setMore(false)} statusBarTranslucent navigationBarTranslucent>
        <View style={{ flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end' }}>
          <Pressable accessibilityLabel={t('Close menu')} onPress={() => setMore(false)} style={{ flex: 1 }} />
          <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 14, paddingTop: 14, maxHeight: '80%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <T f="display" s={18} w={700} accessibilityRole="header">Menu</T>
              <Pressable testID="more-close" accessibilityRole="button" accessibilityLabel={t('Close menu')} onPress={() => setMore(false)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#EEF3FF', alignItems: 'center', justifyContent: 'center' }}>
                <X size={20} color={colors.ink} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 14 }}>
              {cfg.items.map(({ tab, label, badge }) => {
                const Icon = TAB_ICONS[role][tab];
                const on = current === tab;
                const n = counts[tab];
                return (
                  <Pressable key={tab} testID={`more-${tab}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => go(tab)} style={{ width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: on ? '#EBF1FD' : '#F3F6FD' }}>
                    <Icon size={20} color="#0A52F8" />
                    <T s={14.5} w={700} style={{ flex: 1 }} numberOfLines={1}>{label}</T>
                    {badge && n ? <T s={11} w={800} c={colors.white} style={{ backgroundColor: '#FF4D4F', borderRadius: radius.pill, paddingHorizontal: 6 }} raw>{badgeText(badge, n)}</T> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

function MenuItem({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="menuitem" onPress={onPress} style={{ paddingHorizontal: 10, paddingVertical: 11, borderRadius: 10 }}>
      <T s={14.5} w={700}>{label}</T>
    </Pressable>
  );
}

const SEARCH_HINT: Record<Role, string> = {
  customer: 'Search plans, bookings or help (e.g. Airtel, 452010)...',
  dsa: 'Search leads, customers, bookings (e.g. CB-104B2, mobile)...',
  tip: 'Search leads, installations, customers or tickets...',
  admin: 'Search leads, DSAs, TIPs, plans, locations, tickets (e.g. CB-104B2, 452010)...',
};
