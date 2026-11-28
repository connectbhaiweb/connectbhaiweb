/* Chat for all four roles: the list of chats, one conversation (messages every 10 s, send), and the "group chat" dialog opened
   from a lead (frontend/src/lib/connectbhai/ui.js: chatTab, convoHtml, openChat). */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';

import { API } from '../../lib/api';
import { fdt } from '../../lib/api/base';
import { errMsg } from '../../lib/forms';
import { callPhone, whatsApp } from '../../lib/links';
import { useSession } from '../../lib/session';
import { useAutoRefresh } from '../../lib/useAutoRefresh';
import { useLoad } from '../../lib/useLoad';
import { Input } from '../../ui/forms';
import { Button, Card, Empty, LoadError, Row, Section, Skeleton } from '../../ui/kit';
import { DialogTitle, useGuard, useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors, radius } from '../../ui/theme';
import { usePullRefresh } from '../dashboard/refresh';

const ROLE_SHORT: Record<string, string> = { customer: 'Customer', dsa: 'Agent', tip: 'Installer', admin: 'Admin' };
const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');
const NOTE = 'WhatsApp opens the chat in the WhatsApp app. Tap the call icon in that chat for a WhatsApp voice or video call. Chat works here any time and keeps one record for the customer, agent, installer and admin.';

export function Conversation({ id, height = 380 }: { id: string; height?: number }) {
  const { user } = useSession();
  const [busy, guard] = useGuard();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const box = useRef<ScrollViewInstance>(null);
  const { data, error: loadError, reload } = useLoad(() => API.threadMessages(id), [id]);
  useAutoRefresh(() => reload(true), 10000);
  const count = data ? data.messages.length : 0;
  useEffect(() => {
    const t = setTimeout(() => box.current?.scrollToEnd({ animated: false }), 60);
    return () => clearTimeout(t);
  }, [count]);
  if (loadError && !data) return <LoadError title="Could not load this page." message={loadError} onRetry={() => reload()} />;
  if (!data) return <Skeleton height={height} />;
  const t = data.thread;
  const send = () => {
    const body = text.trim();
    if (!body) return;
    setError('');
    guard(
      async () => {
        await API.sendMessage(id, body);
        setText('');
        await reload(true);
      },
      { onError: (m) => setError(m) },
    );
  };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 4 }}>
        <T f="display" s={18} w={700} raw>{t.title}</T>
        <T s={13} c={colors.muted} raw>{t.sub}</T>
        {t.people
          .filter((p) => p.phone !== user?.phone)
          .map((p) => (
            <Row key={p.role + p.phone} gap={8}>
              <T s={13}>{`${ROLE_SHORT[p.role] || ''}: `}<T s={13} w={700} raw>{`${p.name || ''} ${fmtPh(p.phone)}`}</T></T>
              <Button small variant="soft" label="Call" onPress={() => callPhone(p.phone)} />
              <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(p.phone)} />
            </Row>
          ))}
      </View>
      <ScrollView ref={box} style={{ height, backgroundColor: colors.bg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line }} contentContainerStyle={{ padding: 10, gap: 8, flexGrow: 1 }} nestedScrollEnabled>
        {data.messages.length ? (
          data.messages.map((m) => {
            const mine = m.sender_id === user?.id;
            return (
              <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', backgroundColor: mine ? colors.blue : colors.surface, borderRadius: radius.md, borderWidth: mine ? 0 : 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 8, gap: 2 }}>
                {mine ? null : <T s={11.5} w={800} c={colors.blue} raw>{`${m.sender_name} · ${ROLE_SHORT[m.sender_role] || ''}`}</T>}
                <T s={14.5} c={mine ? colors.white : colors.ink} raw>{m.body}</T>
                <T s={10.5} c={mine ? colors.heroText : colors.muted} raw>{fdt(m.created_at)}</T>
              </View>
            );
          })
        ) : (
          <T s={13} c={colors.muted} center style={{ marginVertical: 'auto' }}>No messages yet. Write the first one below.</T>
        )}
      </ScrollView>
      <Input label="Message" noLabel value={text} onChangeText={setText} placeholder="Type a message…" maxLength={1000} returnKeyType="send" onSubmitEditing={send} error={error} />
      <Button testID="chat-send" label="Send" busy={busy} disabled={!text.trim()} block onPress={send} />
    </View>
  );
}

/** The group chat of a lead (or any thread) in a dialog. */
export const openChat = (overlay: ReturnType<typeof useOverlay>, thread: string) => overlay.open(<ChatDialog id={thread} />, 'chat-' + thread);

function ChatDialog({ id }: { id: string }) {
  return (
    <View style={{ gap: 10 }}>
      <DialogTitle title="Chat" />
      <Conversation id={id} height={300} />
      <T s={12} c={colors.muted}>{NOTE}</T>
    </View>
  );
}

export default function ChatTab({ initial }: { initial?: string }) {
  const { user } = useSession();
  const [sel, setSel] = useState<string | null>(initial || null);
  const { data, error, loading, reload, refresh, refreshing } = useLoad(() => API.myThreads(), []);
  useAutoRefresh(() => reload(true), 10000);
  usePullRefresh(refresh, refreshing);
  if (loading) return <Section top={20} style={{ gap: 12 }}><Skeleton height={70} /><Skeleton height={70} /></Section>;
  if (error || !data) return <Section top={20}><LoadError title="Could not load this page." message={errMsg(error || '')} onRetry={() => reload()} /></Section>;
  if (!data.length)
    return (
      <Section top={20}>
        <T f="display" s={24} w={700} accessibilityRole="header" style={{ marginBottom: 12 }}>Chat</T>
        <Empty>
          <T w={800} center>No chats yet.</T>
          <T c={colors.muted} center>Chats open for every connection request you are part of.</T>
        </Empty>
      </Section>
    );
  if (sel && data.some((t) => t.id === sel))
    return (
      <Section top={20} bottom={28} style={{ gap: 12 }}>
        <Button testID="chat-back" small variant="ghost" label="All chats" onPress={() => setSel(null)} />
        <Conversation id={sel} height={360} />
      </Section>
    );
  return (
    <Section top={20} bottom={28} style={{ gap: 10 }}>
      <T f="display" s={24} w={700} accessibilityRole="header">Chat</T>
      <T s={13} c={colors.muted}>{NOTE}</T>
      {data.map((t) => (
        <Pressable key={t.id} testID={`thread-${t.id}`} accessibilityRole="button" onPress={() => setSel(t.id)}>
          <Card gap={3} pad={14}>
            <Row wrap={false} style={{ justifyContent: 'space-between' }}>
              <T w={800} raw style={{ flex: 1 }}>{t.title}</T>
              {t.unread ? (
                <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.blue, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }}>
                  <T s={11} w={800} c={colors.white} raw>{t.unread}</T>
                </View>
              ) : null}
            </Row>
            <T s={13} c={colors.muted} raw numberOfLines={2}>{t.last ? `${t.last.sender_id === user?.id ? 'You' : t.last.sender_name}: ${t.last.body}` : t.sub}</T>
          </Card>
        </Pressable>
      ))}
    </Section>
  );
}
