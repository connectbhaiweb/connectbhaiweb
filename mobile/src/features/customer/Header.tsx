/* The top of the Customer dashboard's Complaints, Payments and Chat pages: quick buttons and the contact cards (you, your agent,
   your installer, Connect Bhai admin), as on the website (frontend/src/lib/connectbhai/ui.js, renderCustomer). The admin card is
   how a customer starts a support chat. */
import { View } from 'react-native';

import { API } from '../../lib/api';
import { callPhone, whatsApp } from '../../lib/links';
import { SUPPORT } from '../../lib/contact';
import { useSession } from '../../lib/session';
import { useLoad } from '../../lib/useLoad';
import { openAccount } from '../account/dialogs';
import { openChat } from '../chat/ChatTab';
import { Button, Card, Row } from '../../ui/kit';
import { goHome, goTo } from '../../ui/nav';
import { useOverlay } from '../../ui/overlay';
import { T } from '../../ui/text';
import { colors } from '../../ui/theme';

const fmtPh = (p: string) => (p ? String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2') : '');

function Contact({ label, name, phone, extra, actions }: { label: string; name?: string; phone?: string; extra?: string; actions?: React.ReactNode }) {
  return (
    <Card gap={4} pad={14}>
      <T s={12.5} w={800} c={colors.blue}>{label}</T>
      {name ? <T w={800} raw>{name}</T> : <T c={colors.muted}>Their name and number show here once assigned</T>}
      {phone ? <T s={13} c={colors.muted} raw>{fmtPh(phone)}</T> : null}
      {extra ? <T s={13} c={colors.muted} raw>{extra}</T> : null}
      <Row gap={8}>
        {phone ? <Button small variant="soft" label="Call" onPress={() => callPhone(phone)} /> : null}
        {phone ? <Button small variant="ghost" label="WhatsApp" onPress={() => whatsApp(phone)} /> : null}
        {actions}
      </Row>
    </Card>
  );
}

export default function Header({ go }: { go: (tab: string) => void }) {
  const overlay = useOverlay();
  const { user } = useSession();
  const { data: leads } = useLoad(() => API.myLeads(), []);
  if (!user) return null;
  const act = leads ? leads.find((l) => l.status !== 'lost') || leads[0] : undefined;
  return (
    <View style={{ gap: 10, paddingHorizontal: 16, paddingTop: 20 }}>
      <Row gap={8}>
        <Button testID="hd-care" small variant="ghost" label="Care plan" onPress={() => go('devices')} />
        <Button testID="hd-speed" small variant="ghost" label="Speed test" onPress={() => goTo('/speed')} />
        <Button testID="hd-pay" small variant="ghost" label="Pay now" onPress={() => go('payments')} />
        <Button testID="hd-new" small label="New connection" onPress={() => goHome('search')} />
      </Row>
      <Contact label="You (customer)" name={user.full_name || 'Customer'} phone={user.phone} extra={user.email} actions={<Button small variant="ghost" label="Edit name / email" onPress={() => openAccount(overlay)} />} />
      {act && act.dsa ? <Contact label="Your agent (DSA)" name={act.dsa.name} phone={act.dsa.phone} /> : null}
      <Contact label="TIP (installer)" name={act && act.tip ? act.tip.firm || act.tip.name : undefined} phone={act && act.tip ? act.tip.phone : undefined} />
      <Contact label="Connect Bhai admin" name={SUPPORT.name} phone={SUPPORT.phone} actions={<Button testID="hd-admin-chat" small variant="soft" label="Chat" onPress={() => openChat(overlay, 'sup:' + user.id)} />} />
    </View>
  );
}
