"use client";

import { accountStatusText, type AccountStatusKey } from "../../lib/mobile-copy/account-status-copy";
import { membershipAccessText } from "../../lib/mobile-copy/membership-access-copy";
import { billingNoticeText, type BillingNotice } from "../../lib/mobile-copy/billing-status-copy";
import { alertDirection } from "../../lib/alerts/localized-copy";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import HoopLoading from "../../components/HoopLoading";
import { HoopIcon } from "../../components/HoopCheckUI";
import MembershipExitFeedback from "../../components/MembershipExitFeedback";
import MembershipComparison from "../../components/MembershipComparison";
import { RoleBundleWorkspace } from "../../components/RoleBundleWorkspace";
import { VOLUME01_MEMBERSHIP_COPY } from "../../lib/rewards/volume01-membership-copy";
import { useLanguage } from "../../components/LanguageProvider";
import { billingDisclosure, formatUsdReference } from "../../lib/billing/regional-display";
import { BILLING_LABELS, PLAN_PRICES } from "../../lib/plan-comparison";
import { getActiveMembershipTier } from "../../lib/membership-tier";
import { readDeadline } from "../../lib/billing/client-membership-core";
import { getEffectiveMembership } from "../../lib/billing/client-membership";
import type { EffectiveMembership } from "../../lib/billing/membership";
import { supabase } from "../../lib/supabase";
import { finishSignupMembership, viewingSignupMembership } from "../../lib/billing/signup-membership-offer";
import { classifyMembershipAuth } from "../../lib/auth/membership-session";
type Plan = "pro" | "premium";
type BillingInterval = "month" | "6_month" | "year";
type StripeBilling = { plan: Plan | null; status: string; current_period_end: string | null; cancel_at_period_end: boolean; stripe_subscription_id: string | null; stripe_customer_id: string | null };
function MembershipContent() {
  const {language,formatDate}=useLanguage();
  const searchParams = useSearchParams();
  const [subscription, setSubscription] = useState<EffectiveMembership | null>(null);
  const [appleBillingKnown, setAppleBillingKnown] = useState(false);
  const [signupOfferOwner, setSignupOfferOwner] = useState("");
  const [billing, setBilling] = useState<StripeBilling | null>(null);
  const [accountType, setAccountType] = useState<string | null>(null), [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState("");
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("month");
  const [message, setMessage] = useState<BillingNotice>(""), [error, setError] = useState<AccountStatusKey | "">("");
  const [authRevision, setAuthRevision] = useState(0);
  const generation = useRef(0), acting = useRef(false), authEpoch = useRef(0);
  const invalidate = useCallback(() => { generation.current++; authEpoch.current++; }, []);
  const loadSubscription = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true); setError(""); setSubscription(null); setBilling(null); setAppleBillingKnown(false); setAccountType(null); setUserId(""); setSignupOfferOwner("");
    const controller = new AbortController(); let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([(async () => {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (current !== generation.current || controller.signal.aborted) return;
        const decision = classifyMembershipAuth(user, authError);
        if (decision === "signed-out") return;
        if (decision === "expired") {
          setMessage("Your sign-in session has expired. Sign in to continue.");
          return;
        }
        if (decision !== "verified" || !user) throw Error("Unconfirmed membership session.");
        try {
          if (viewingSignupMembership(window.sessionStorage, user.id)) setSignupOfferOwner(user.id);
        } catch { /* Browser storage is not required to manage billing. */ }
        const [profile, effective, stripe, apple] = await Promise.all([
          supabase.from("profiles").select("account_type").eq("id", user.id).abortSignal(controller.signal).maybeSingle(),
          getEffectiveMembership(user.id),
          supabase.from("subscriptions").select("plan,status,current_period_end,cancel_at_period_end,stripe_subscription_id,stripe_customer_id").eq("user_id", user.id).abortSignal(controller.signal).maybeSingle(),
          supabase.from("apple_memberships").select("status").eq("user_id", user.id).limit(1).abortSignal(controller.signal).maybeSingle(),
        ]);
        if (current !== generation.current || controller.signal.aborted) return;
        if (profile.error || effective.error || stripe.error || apple.error || !profile.data) throw Error("We couldn't verify your membership and billing. Refresh before making changes.");
        setUserId(user.id); setAccountType(profile.data.account_type); setSubscription(effective.data); setBilling(stripe.data); setAppleBillingKnown(Boolean(apple.data));
        return effective.data?.provider==="stripe" && getActiveMembershipTier(effective.data)!=="free";
      })(), new Promise<never>((_, reject) => { deadline = setTimeout(() => { controller.abort(); reject(Error("Membership verification timed out. Please try again.")); }, 30000); })]);
    } catch { if (current === generation.current) setError("membershipUnconfirmed"); }
    finally { clearTimeout(deadline); controller.abort(); if (current === generation.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(event => {
      if (event === "INITIAL_SESSION") return;
      invalidate(); setSubscription(null); setBilling(null); setAppleBillingKnown(false); setAccountType(null); setUserId(""); setSignupOfferOwner(""); setMessage(""); setAuthRevision(value => value + 1);
    });
    return () => { data.subscription.unsubscribe(); invalidate(); };
  }, [invalidate]);
  useEffect(() => {
    if (searchParams.get("canceled") === "true") setMessage({ key: "checkoutCancelled" });
    if (searchParams.get("success") !== "true") { void loadSubscription(); return; }
    setMessage({ key: "checkoutVerifying" });
    // Do not invalidate an in-flight verification every two seconds. Allow
    // each bounded read to settle before scheduling the next provider check.
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async (attempt: number) => {
      const verifiedStripeAccess=await loadSubscription();
      if (stopped) return;
      if(verifiedStripeAccess){
        // This confirms access from the server, not the specific browser
        // checkout transaction. A URL parameter alone never grants anything.
        setMessage("Your current Stripe membership access is verified below.");
        return;
      }
      if (attempt >= 6) {
        setMessage({ key: "checkoutRefresh" });
        return;
      }
      timer = setTimeout(() => { void poll(attempt + 1); }, 2000);
    };
    void poll(1);
    return () => { stopped = true; clearTimeout(timer); };
  }, [loadSubscription, searchParams, authRevision]);
  async function billingAction(action: string, path: string, body?: Record<string, unknown>) {
    if (acting.current || loading || !userId) return;
    acting.current = true; setBusy(action); setError(""); setMessage("");
    const captured = authEpoch.current;
    try {
      const { data: { session }, error: sessionError } = await readDeadline(() => supabase.auth.getSession(), 10000);
      if (sessionError || session?.user.id !== userId || captured !== authEpoch.current) throw Error("Your account changed. Refresh before managing billing.");
      const controller = new AbortController();
      let value;
      try {
      value = await readDeadline(async () => {
      const response = await fetch(path, { method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store", redirect: "error", signal: controller.signal });
      const payload = await response.json();
      if (!response.ok) throw Error("Unconfirmed billing action.");
      return payload;
      }, 30000);
      } finally { controller.abort(); }
      if (captured !== authEpoch.current) return;
      if (value.url) {
        const target = new URL(value.url);
        if (target.protocol !== "https:" || !["checkout.stripe.com", "billing.stripe.com"].includes(target.hostname) || target.username || target.password || target.port) throw Error("The secure billing destination could not be verified.");
        window.location.assign(target.toString());
      } else { await loadSubscription(); if (captured === authEpoch.current) setMessage("Billing updated. Your current access is verified separately above."); }
    } catch { if (captured === authEpoch.current) setError("billingUnconfirmed"); }
    finally { acting.current = false; setBusy(""); }
  }
  const currentTier = getActiveMembershipTier(subscription), isActive = currentTier !== "free";
  const premiumOnlyAccount = accountType === "coach" || accountType === "manager";
  const stripeOngoing = Boolean(billing?.stripe_subscription_id && ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"].includes(billing.status));
  const managementReady = !loading && Boolean(userId);
  const googleBilling = subscription?.provider === "google_play";
  const appleOngoing = subscription?.provider === "apple" && isActive;
  const pricedAccount = accountType && ["player", "coach", "manager", "scout", "agent", "club_admin"].includes(accountType);
  const canBuy = !loading && !error && Boolean(userId && pricedAccount) && !stripeOngoing && !appleOngoing;
  const checkout = (plan: Plan, interval = billingInterval, code?: string) => {
    if (!canBuy || premiumOnlyAccount && plan !== "premium") return;
    void billingAction("checkout", "/api/stripe/webhook/create-checkout", { plan, interval, ...(code?.trim() ? { promoCode: code.trim() } : {}) });
  };
  return <main className="hc-membership-page" dir={alertDirection(language)}>
    <section className="hero membership-hero"><div className="hc-remodel-membership-mark" aria-hidden="true"><HoopIcon name="shield-check" size={56}/></div><div className="eyebrow">HoopCheck Membership</div><h1>Membership</h1><p>Research teams, coaches and leagues through first-hand basketball experiences. Existing role, verification and moderation rules apply to every membership.</p><p><strong>{VOLUME01_MEMBERSHIP_COPY.title}:</strong> {VOLUME01_MEMBERSHIP_COPY.teaser} {VOLUME01_MEMBERSHIP_COPY.terms}</p><div className="hero-links">{managementReady ? <a href="#membership-controls">Manage my membership ↓</a> : null}<Link href="/search">Global Research Search →</Link></div></section>
    {signupOfferOwner ? <section className="dashboard-card" aria-labelledby="signup-membership-title">
      <div className="eyebrow">OPTIONAL STEP</div>
      <h2 id="signup-membership-title">Choose how you want to use HoopCheck</h2>
      <p>Explore the plans available for your account, or continue setup without choosing a plan. You can come back to Membership any time.</p>
      <Link href="/onboarding/teams" className="btn dark" onClick={() => {
        try { finishSignupMembership(window.sessionStorage, signupOfferOwner); } catch { /* Navigation is always available. */ }
      }}>{isActive ? "Continue setup" : "Continue without choosing a plan"}</Link>
    </section> : null}
    {loading ? <HoopLoading label="Verifying membership and billing…" /> : null}
    {error ? <div className="status error" role="alert">{accountStatusText(language, error)}</div> : null}
    {message ? <div className="status success" role="status">{billingNoticeText(language, message)}</div> : null}
    <section className="membership-section" id="membership-controls" aria-label="Membership and provider controls">
      {isActive && subscription && <div className="active-card" id="manage-subscription"><div className="eyebrow">CURRENT MEMBERSHIP</div><h2>HoopCheck {currentTier === "premium" ? "Premium" : "Pro"}</h2><p>Verified access: <strong>{subscription.status}</strong> · {subscription.provider === "apple" ? "Apple" : subscription.provider === "stripe" ? "Stripe" : subscription.provider === "google_play" ? "Google Play" : "HoopCheck"}</p>{subscription.current_period_end ? <p>Current period ends: <strong>{formatDate(subscription.current_period_end)}</strong></p> : null}{subscription.cancel_at_period_end ? <p className="cancel-warning">Renewal is cancelled. Access continues until the verified period ends.</p> : null}
        {subscription.provider === "apple" ? <><p>Manage, change or cancel Apple billing in Apple subscriptions. Restore purchases from Membership in the HoopCheck iPhone app. Stripe controls cannot change Apple billing.</p><a className="btn" href="https://apps.apple.com/account/subscriptions" target="_blank" rel="noreferrer">Manage Apple subscription</a><p className="legal-note">Deleting HoopCheck or signing out does not cancel an Apple subscription.</p></> : subscription.provider === "manual" ? <p>Your existing membership is active and has no linked Stripe subscription. <Link href="/support?membershipCancellation=1">Contact billing support</Link> to request a reviewed change or cancellation; this does not cancel Apple subscriptions.</p> : null}
      </div>}
      {appleBillingKnown && subscription?.provider !== "apple" ? <div className="dashboard-card"><h2>Apple billing and restoration</h2><p>You also have Apple purchase history. Manage any Apple renewal with Apple, even when your current HoopCheck access comes from another provider. Restore purchases in the HoopCheck iPhone app.</p><a className="btn" href="https://apps.apple.com/account/subscriptions" target="_blank" rel="noreferrer">Manage Apple subscription</a></div> : null}
      {subscription?.provider === "apple" && !isActive ? <div className="dashboard-card"><h2>Apple billing and restoration</h2><p>Current access is inactive or needs verification. Manage Apple billing or restore purchases in the HoopCheck iPhone app before changing billing providers.</p><a className="btn" href="https://apps.apple.com/account/subscriptions" target="_blank" rel="noreferrer">Manage Apple subscription</a></div> : null}
      {managementReady && googleBilling ? <div className="dashboard-card">
        <h2>Manage Google Play membership</h2><p>Manage, change, or cancel your plan in Google Play. Use Membership in the HoopCheck Android app to restore purchases.</p>
        <a className="btn" href="https://play.google.com/store/account/subscriptions?package=online.hoopcheck.app" target="_blank" rel="noreferrer">Manage Google Play subscription</a>
      </div> : null}
      {billing?.stripe_customer_id || billing?.stripe_subscription_id ? <div className="dashboard-card" id="stripe-billing"><div className="eyebrow">STRIPE BILLING</div><h2>{subscription?.provider === "apple" ? "Separate Stripe billing" : "Manage Stripe membership"}</h2><p>Status: {billing.status}. Stripe invoices and cancellation affect Stripe billing only.</p><div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><button className="btn" disabled={Boolean(busy) || loading} onClick={() => void billingAction("portal", "/api/stripe/create-portal")}>{busy === "portal" ? "Opening billing…" : "Manage / Upgrade Plan"}</button>{stripeOngoing ? <button className="btn dark" disabled={Boolean(busy) || loading} onClick={() => {
        if (!billing.cancel_at_period_end && !window.confirm("Cancel Stripe renewal at the end of your current billing period? This does not cancel Apple billing.")) return;
        void billingAction("cancel", "/api/stripe/cancel-subscription", { action: billing.cancel_at_period_end ? "resume" : "cancel" });
      }}>{busy === "cancel" ? "Updating…" : billing.cancel_at_period_end ? "Keep Membership" : "Cancel Membership"}</button> : null}</div></div> : null}
      {accountType === "fan" ? <div className="dashboard-card"><h2>Fan membership status</h2><p>Paid fan products have not been priced separately and new fan purchases are unavailable. Standard membership reference prices appear below; existing access and billing management are unchanged.</p><Link className="btn" href="/team-hub/groups">Explore HoopGroups</Link></div> : null}
      {!loading && !error && userId && accountType && (pricedAccount || accountType === "fan") && (isActive || accountType === "fan") ? <div className="hc-billing-options" role="group" aria-label="Choose reference billing term">{(["month","6_month","year"] as const).map(term=><button key={term} type="button" aria-pressed={billingInterval===term} className="hc-billing-option" onClick={()=>setBillingInterval(term)}>{term==="month"?"Monthly":term==="6_month"?"6 months":"Annual"}</button>)}</div>:null}
      {!loading && !error && userId && accountType && (pricedAccount || accountType === "fan") && <MembershipComparison key={userId + ":" + accountType} audience={accountType === "fan" ? "fan" : "player"} currentTier={currentTier} billingTerm={billingInterval} premiumOnly={premiumOnlyAccount} showPlayerPerks={accountType === "player"} showPlanFit={["player", "fan", "coach", "manager"].includes(accountType)} />}
      {!loading && !error && userId && accountType && !pricedAccount && accountType !== "fan" ? <p className="legal-note">{membershipAccessText(language, "roleNotMembership")}</p> : null}
      {!loading && !error && userId && accountType ? <RoleBundleWorkspace role={accountType} tier={currentTier} owner={userId} /> : null}
      {!loading && (!error || error === "billingUnconfirmed") && userId && !isActive && pricedAccount ? <><div className="section-heading"><div className="eyebrow">CHOOSE YOUR ACCESS</div><h2>{premiumOnlyAccount ? "Premium for coaches and team managers." : "Built for basketball professionals."}</h2><p>Choose a billing period. New purchases are available after your account and current billing are verified.</p></div><div className="hc-billing-options" role="group" aria-label="Choose billing term">{(["month", "6_month", "year"] as const).map(term => <button key={term} type="button" aria-pressed={billingInterval === term} className="hc-billing-option" onClick={() => setBillingInterval(term)}><span>{term === "month" ? "Monthly" : term === "6_month" ? "6 months" : "Annual"}</span><small>{BILLING_LABELS[term]}</small></button>)}</div>
        {accountType !== "fan" && billingInterval === "month" ? <p className="hc-trial-note" role="note"><strong>one-time seven-day free trial:</strong> HoopCheck is preparing an eligible first-time monthly Pro/Premium offer for all supported HoopCheck account types, but it is not currently available at public checkout. New fan purchases are currently unavailable. Your actual recurring price, taxes, and payment date are confirmed before payment.</p> : null}
        <p className="legal-note">{billingDisclosure(language,"reference")}</p><div className="plans">{!premiumOnlyAccount ? <div className="plan-card"><div className="hc-remodel-plan-symbol hc-remodel-plan-pro" aria-hidden="true"><HoopIcon name="shield-check" size={30}/></div><div className="eyebrow">HOOPCHECK PRO</div><h3 className="hc-owner-tier hc-owner-tier--pro">Pro</h3><div className="price"><strong>{formatUsdReference(language,PLAN_PRICES.pro[billingInterval])}</strong><span>{BILLING_LABELS[billingInterval]}</span></div><p>{accountType === "player" ? membershipAccessText(language, "playerPro") : "Full coach, team and league reviews and eligible research tools."}</p><button className="btn plan-button" disabled={!canBuy || Boolean(busy)} onClick={() => checkout("pro")}>Get Pro — {billingInterval === "month" ? "Monthly" : billingInterval === "6_month" ? "6 Months" : "1 Year"}</button></div> : null}<div className="plan-card featured"><div className="hc-remodel-plan-symbol hc-remodel-plan-premium" aria-hidden="true"><HoopIcon name="star" size={30}/></div><div className="eyebrow">HOOPCHECK PREMIUM</div><h3 className="hc-owner-tier hc-owner-tier--premium">Premium</h3><div className="price"><strong>{formatUsdReference(language,PLAN_PRICES.premium[billingInterval])}</strong><span>{BILLING_LABELS[billingInterval]}</span></div><p>{accountType === "player" ? membershipAccessText(language, "playerPremium") : premiumOnlyAccount ? membershipAccessText(language, "coachPremium") : membershipAccessText(language, "noPremiumExtra")}</p><button className="btn plan-button" disabled={!canBuy || Boolean(busy)} onClick={() => checkout("premium")}>Get Premium — {billingInterval === "month" ? "Monthly" : billingInterval === "6_month" ? "6 Months" : "1 Year"}</button></div></div>

      </> : null}
      {!loading && !userId && !error ? <Link href="/login?returnTo=%2Fmembership" className="btn">Sign in to verify membership</Link> : null}
      <button className="btn dark" disabled={loading || Boolean(busy)} onClick={() => void loadSubscription()}>Refresh membership</button>
      {process.env.NEXT_PUBLIC_HOOPCHECK_EXIT_FEEDBACK_ENABLED === "true" && !loading && !error && userId && (isActive || billing || appleBillingKnown) ? <MembershipExitFeedback key={userId} uid={userId} /> : null}
      <div className="subscription-legal"><p>Subscriptions renew for the displayed billing period until cancelled through the original provider. Apple purchase and trial terms are confirmed separately in the iPhone app. Taxes may apply.</p><p>By purchasing, you agree to our <Link href="/terms">Terms of Service</Link>, <Link href="/privacy">Privacy Policy</Link> and <Link href="/community-guidelines">Community Guidelines</Link>.</p></div>
    </section>
  </main>;
}
export default function MembershipPage() {
  return <Suspense fallback={<main><HoopLoading label="Loading membership…" /></main>}><MembershipContent /></Suspense>;
}
