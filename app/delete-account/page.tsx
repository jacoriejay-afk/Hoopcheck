import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Delete your HoopCheck account",
  description: "How to request deletion of your HoopCheck account and associated personal data without reinstalling the app.",
};

export default function AccountDeletionPage() {
  return <main className="hc-legal-page hc-privacy-page">
    <section className="hero">
      <div className="eyebrow">HoopCheck Privacy</div>
      <h1>Delete your account.</h1>
      <p>Request deletion of your HoopCheck account and associated personal data from the website. You do not need to reinstall the mobile app.</p>
    </section>
    <section className="legal-content"><div className="legal-card">
      <h2>Request account deletion</h2>
      <p>Sign in with your original HoopCheck sign-in method and submit an account deletion request in the Privacy Request Center. This helps us verify that the request belongs to you.</p>
      <p><Link className="btn" href="/privacy-center?request=deletion">Request account deletion</Link></p>
      <p>If you cannot access your account, contact <a href="mailto:HoopCheck@outlook.com?subject=HoopCheck%20account%20deletion">HoopCheck@outlook.com</a> for assistance verifying your account. Never send passwords, codes, payment details or identity documents by email.</p>
      <h2>What happens next</h2>
      <p>A submitted request is not a completed deletion. The Privacy Request Center shows request status. Account data and user-uploaded files are removed or de-identified when deletion is fulfilled, subject to applicable law and lawful retention exceptions.</p>
      <p>Limited payment, security, fraud-prevention, dispute or legal records may be retained where permitted or required. The minimum necessary billing, tax, commission and dispute records are kept for seven years after the close of the financial period of the transaction, stored separately from your deleted account identity. See the Privacy Policy for details.</p>
      <h2>Subscriptions</h2>
      <p>Account deletion and subscription cancellation are separate. Cancellation is not a condition for requesting deletion. Manage Stripe subscriptions through HoopCheck billing controls, Apple subscriptions through Apple, and Google Play subscriptions through Google Play where applicable.</p>
      <div className="legal-footer">
        <Link href="/privacy">Privacy Policy</Link>
        <Link href="/terms">Terms of Service</Link>
        <Link href="/privacy-center?request=deletion">Privacy Request Center</Link>
      </div>
    </div></section>
  </main>;
}
