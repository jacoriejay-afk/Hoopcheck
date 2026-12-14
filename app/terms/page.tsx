"use client";

import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="hc-legal-page hc-terms-page">
      <section className="hero">
        <div className="eyebrow">HoopCheck Legal</div>
        <h1>Terms of<br />Service.</h1>
        <p>These Terms govern your use of HoopCheck, including accounts, reviews, subscriptions, and community features.</p>
      </section>
      <section className="legal-content">
        <div className="legal-card">
          <p className="updated">Last updated: November 26, 2026</p>

          <h2>1. Agreement</h2>
          <p>By creating an account, purchasing a subscription, or using HoopCheck, you agree to these Terms and the Community Guidelines and Privacy Policy. If you do not agree, do not use HoopCheck.</p>

          <h2>2. HoopCheck</h2>
          <p>HoopCheck is a basketball research and community platform intended to help users research professional coaches, teams, leagues, players, and related basketball information.</p>
          <p>HoopCheck content may include information supplied by users, public information, and information from third-party services. HoopCheck does not guarantee that every item of information is complete, current, or accurate.</p>

          <h2>3. Eligibility and Accounts</h2>
          <p>You must be legally able to enter into these Terms to create an account. HoopCheck is intended for adults and professional basketball users. Do not create an account if you are under 18.</p>
          <p>You must provide information that is reasonably accurate, keep your credentials secure, and not impersonate another person. You are responsible for activity through your account and must promptly report suspected unauthorized access.</p>

          <h2>4. Reviews and Ratings</h2>
          <p>HoopCheck permits eligible users to share genuine experiences and opinions concerning coaches, professional teams, and leagues.</p>
          <p>Reviews should be based on the reviewer's own experience. You may express negative opinions and criticism. You may not knowingly submit fabricated or materially misleading claims, submit a review for another person, manipulate ratings, create duplicate accounts to influence results, or accept or provide compensation for a deceptive review.</p>
          <p>HoopCheck will not remove a review merely because a person or organization dislikes a negative opinion. Content may be moderated when it violates these Terms, the Community Guidelines, applicable law, or valid platform-safety requirements.</p>

          <h2>5. Prohibited Content and Conduct</h2>
          <p>You may not use HoopCheck for threats, extortion, harassment, stalking, hate or discriminatory abuse, doxxing, publication of private information, spam, impersonation, fraud, unlawful activity, malicious manipulation, or attempts to compromise the platform.</p>
          <p>Do not publish private phone numbers, home addresses, passwords, government identification numbers, financial account information, medical information, or other sensitive information about another person.</p>

          <h2>6. Reporting, Moderation, and Appeals</h2>
          <p>Users may report content that they reasonably believe violates the rules. Reports must be made in good faith and must not be used simply to silence an unfavorable opinion.</p>
          <p>HoopCheck may investigate reports and may approve, restrict, hide, reject, or remove content or suspend accounts when warranted. Where an appeal process is available, users may request reconsideration of eligible moderation decisions. HoopCheck may retain limited moderation records needed for safety, fraud prevention, dispute resolution, or legal compliance.</p>

          <h2>7. User Content License</h2>
          <p>You retain ownership of content you lawfully submit. By submitting content, you grant HoopCheck a non-exclusive, worldwide, royalty-free license to host, store, reproduce, display, adapt for formatting, and distribute that content as reasonably necessary to operate, secure, moderate, and improve HoopCheck.</p>
          <p>This license does not give HoopCheck ownership of your content and does not prevent you from using your content elsewhere.</p>

          <h2>8. Intellectual Property</h2>
          <p>HoopCheck's software, trademarks, logos, original designs, database structure, and original platform materials are owned by or licensed to HoopCheck and are protected by applicable intellectual-property laws.</p>
          <p>You may not copy, scrape, reproduce, sell, redistribute, reverse engineer, or commercially exploit protected HoopCheck materials except as permitted by law or with written permission.</p>

          <h2>9. Subscriptions, Billing, Cancellation, and Refunds</h2>
          <p>Paid plans, prices, billing intervals, discounts, and included features are shown before purchase. Monthly plans are billed upfront for one month and renew monthly. 6-month plans are billed upfront for six months and renew every six months. Annual plans are billed upfront for one year and renew annually, unless canceled before the next renewal date.</p>
          <p>Standard U.S. monthly reference pricing is $4.99 for Pro and $9.99 for Premium. The actual price, currency, billing interval and applicable taxes are disclosed at checkout before you confirm a purchase. Discounted 6-month and annual prices are displayed before checkout. A discounted term is charged as one upfront payment for the selected term.</p>
          <p>Subscriptions renew automatically until canceled. For web subscriptions billed through Stripe, use the HoopCheck membership controls or Stripe customer portal. For subscriptions purchased through the Apple App Store, manage or cancel the subscription in your Apple Account subscription settings (apps.apple.com/account/subscriptions/). Where Google Play subscriptions are available, manage or cancel them in Google Play subscriptions (play.google.com/store/account/subscriptions). Cancellation normally stops the next renewal while preserving paid access through the current paid period, subject to the applicable provider terms.</p>
          <p>Refund eligibility depends on applicable law and the billing provider. For Apple App Store purchases, refunds are governed by Apple's applicable terms and refund process; request a refund through Apple (reportaproblem.apple.com). For Google Play purchases, follow the applicable Google Play refund process or contact HoopCheck Support as appropriate. For Stripe-billed purchases or other account billing concerns, contact HoopCheck Support promptly.</p>
          <p>Payments are processed by Stripe, Apple, Google Play where enabled, or another displayed payment provider. HoopCheck does not intentionally store complete payment-card numbers in its application database.</p>

          <h2>10. Account Deletion</h2>
          <p>You may request account deletion through the available HoopCheck account controls or the Privacy Request Center. Account deletion and subscription cancellation are separate actions. Deleting your HoopCheck account does not automatically cancel subscriptions or stop renewal charges. Manage or cancel a Stripe-billed subscription through its billing controls, an Apple App Store subscription through your Apple Account subscription settings, or a Google Play subscription through Google Play subscriptions. Cancellation is not a condition for submitting an account deletion request. HoopCheck will communicate the status and completion of the deletion process; a request alone does not mean deletion has completed.</p>
          <p>Deletion does not necessarily require HoopCheck or its payment, security, fraud-prevention, or legal-service providers to immediately erase information they are legally permitted or required to retain.</p>

          <h2>11. Third-Party Services</h2>
          <p>HoopCheck relies on third-party services such as hosting, database/authentication, payments, identity verification, analytics, security, and other infrastructure providers. Their services may be governed by their own terms and privacy policies.</p>

          <h2>12. Professional Decisions</h2>
          <p>HoopCheck is a research and community platform, not a provider of legal, immigration, employment, financial, medical, tax, or other professional advice. Verify important information independently before signing a contract, accepting a job, traveling, paying money, or making another material decision.</p>

          <h2>13. Availability and Security</h2>
          <p>HoopCheck is provided on an evolving basis. We do not guarantee uninterrupted availability, error-free operation, or that every security threat can be prevented. We may modify, suspend, or discontinue features when reasonably necessary.</p>

          <h2>14. Suspension and Termination</h2>
          <p>HoopCheck may suspend or terminate an account for material violations of these Terms, repeated abuse, fraud, review manipulation, security threats, unlawful conduct, or other circumstances that make continued access inappropriate. Where appropriate, users may appeal eligible moderation or account actions.</p>

          <h2>15. Disclaimers</h2>
          <p>To the maximum extent permitted by applicable law, HoopCheck and its content are provided without guarantees that information will be accurate, complete, suitable for a particular decision, or continuously available.</p>

          <h2>16. Limitation of Liability</h2>
          <p>To the maximum extent permitted by applicable law, HoopCheck will not be liable for indirect, incidental, special, consequential, exemplary, or punitive damages, or for losses arising from reliance on user-generated content or third-party information. Nothing in these Terms excludes liability that cannot legally be excluded.</p>

          <h2>17. Indemnification</h2>
          <p>To the extent permitted by applicable law, you agree to be responsible for claims, losses, liabilities, and reasonable costs arising from your unlawful use of HoopCheck, your violation of these Terms, or content you submit that infringes another person's rights.</p>

          <h2>18. Copyright Complaints</h2>
          <p>HoopCheck respects intellectual-property rights. If you believe content on HoopCheck infringes your copyright, use the copyright-reporting process made available by HoopCheck. A valid notice should identify the protected work, the allegedly infringing material, sufficient contact information, and the statements required by applicable law.</p>

          <h2>19. Changes</h2>
          <p>We may update these Terms as HoopCheck, its features, or applicable legal requirements change. Material changes will be posted with a new effective date. Continued use after an updated effective date constitutes acceptance to the extent permitted by law.</p>

          <h2>20. Contact</h2>
          <p>For legal, privacy, account, copyright, or moderation questions, use the HoopCheck Support page. Do not send sensitive identity or payment information through an ordinary support message unless specifically requested through a secure process.</p>

          <div className="legal-footer">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/community-guidelines">Community Guidelines</Link>
            <Link href="/copyright">Copyright</Link>
            <Link href="/support">Support</Link>
            <Link href="/membership">Membership</Link>
          </div>
        </div>
      </section>
    </main>
  );
}