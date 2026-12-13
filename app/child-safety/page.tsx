import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "HoopCheck Child Safety Standards",
  description: "HoopCheck standards prohibiting child sexual abuse and exploitation and how to report safety concerns.",
};

export default function ChildSafetyPage() {
  return <main className="hc-legal-page hc-community-guidelines-page">
    <section className="hero"><div className="eyebrow">HoopCheck Safety</div><h1>Child safety standards.</h1><p>HoopCheck is an adult basketball community. Child safety applies to everyone on the platform.</p></section>
    <section className="legal-content"><div className="legal-card">
      <h2>Prohibited conduct</h2>
      <p>HoopCheck prohibits child sexual abuse and exploitation (CSAE), including child sexual abuse material (CSAM), grooming, sexual solicitation of minors, sexual exploitation or trafficking of children, and attempts to arrange or facilitate such conduct. This applies to posts, reviews, profiles, images, videos, groups and private messages.</p>
      <p>Users under 18 may not create HoopCheck accounts. Do not share, solicit, forward, or download suspected child sexual abuse material.</p>
      <h2>Report a concern</h2>
      <p>Use the report controls available on the relevant content or account. Signed-in users can also <Link href="/support?childSafety=1">submit a child safety report</Link>. If you cannot sign in, contact <a href="mailto:HoopCheck@outlook.com?subject=HoopCheck%20child%20safety%20concern">HoopCheck@outlook.com</a>.</p>
      <p>Provide a content link or account identifier if available and a brief description. Do not attach or reproduce suspected abuse material. If a child is in immediate danger, contact local emergency services.</p>
      <h2>Enforcement</h2>
      <p>HoopCheck prohibits this content and may remove it, restrict or terminate accounts, preserve necessary evidence securely where lawful, and report confirmed material to the appropriate authorities as required by law. Reports must be handled with appropriate confidentiality and access controls.</p>
      <div className="legal-footer"><Link href="/community-guidelines">Community Guidelines</Link><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of Service</Link></div>
    </div></section>
  </main>;
}
