import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/site";

export const metadata = pageMeta({ title: "Account Deletion", path: "/delete-account", description: "How to ask Connect Bhai to delete your account and personal data, and what happens to invoices and open requests." });

export default function Page() {
  return (
    <LegalPage title="Account Deletion" updated="Last updated: 14 November 2026">
      <p>You can ask us to delete your Connect Bhai account and personal data.</p>
      <h2>How to ask</h2>
      <ul>
        <li>In the Connect Bhai app: open the menu, choose My account, then Delete account. Confirm your mobile number and the code we send on WhatsApp, and the account is deleted at once.</li>
        <li>Call or WhatsApp +91 94799 35365 from the mobile number on your account, or write to support@connectbhai.in from your registered email.</li>
        <li>Tell us your name, mobile number and that you want the account deleted.</li>
        <li>We confirm it is you, delete the account and tell you on WhatsApp.</li>
      </ul>
      <h2>What happens</h2>
      <ul>
        <li>Your profile, messages and Care plan data are removed.</li>
        <li>Invoices and payment records we must keep by law stay, without your profile linked to them.</li>
        <li>Your connection requests are not cancelled. They stay with the partner handling them, without your name, mobile number, email or address.</li>
        <li>Open requests, dues and pending payouts do not stop the deletion. A DSA or TIP partner&apos;s payouts, charges, tickets and messages are deleted with the account.</li>
      </ul>
    </LegalPage>
  );
}
