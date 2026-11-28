import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/site";

export const metadata = pageMeta({ title: "Privacy Policy", path: "/privacy", description: "How Connect Bhai collects, uses and protects your personal data when you compare plans and request a broadband connection in Indore." });

export default function Page() {
  return (
    <LegalPage title="Privacy Policy" updated="Last updated: 14 November 2026">
      <p>Connect Bhai helps you compare broadband plans by PIN code in Indore and request a connection. This page explains what we collect and why.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Your name, mobile number, email, address and PIN code when you request a connection or create an account.</li>
        <li>For DSA and TIP partners: KYC and bank details. These are stored encrypted and only the last 4 digits are shown.</li>
        <li>Messages, tickets and Care plan readings (modem status, Wi-Fi name and speed tests) linked to your connection.</li>
        <li>Location: only when you tap Use my current location, the website or app reads the location of your phone once, to find your PIN code or to pin your home so the installer can find it. It is kept only if you save it with a request.</li>
        <li>Camera and photos: DSA and TIP partners can take a photo or choose a file as a KYC document. It goes to private storage and only Connect Bhai admin can open it.</li>
        <li>Payment and network details: Razorpay may use device and network details to prevent fraud. The speed test reads your network type, speed and delay.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To show plans for your area, pass your request to the DSA and TIP who serve your PIN code, and book the installation.</li>
        <li>To send WhatsApp, SMS and email messages about your request, payments and support.</li>
        <li>To take payments online through Razorpay (UPI, cards and net banking). We do not store your card details.</li>
      </ul>
      <h2>Sharing</h2>
      <p>We share your details only with the DSA, TIP and provider handling your connection, and with payment and messaging services needed to serve you. We do not sell your data.</p>
      <h2>Your choices</h2>
      <p>You can ask us to correct your details or delete your account at any time. In the app, open the menu, choose My account and then Delete account. You can also see the Account Deletion page, or call or WhatsApp +91 94799 35365.</p>
      <h2>How long we keep it</h2>
      <p>Invoices and payment records stay for as long as the law requires, without your profile linked to them. Everything else is deleted when you delete your account. For any request about your data, write to support@connectbhai.in.</p>
    </LegalPage>
  );
}
