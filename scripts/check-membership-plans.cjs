/* eslint-disable @typescript-eslint/no-require-imports -- Register a TypeScript require hook for this standalone Node test. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    module._compile(output, filename);
  };
}

const Comparison = require("../components/MembershipComparison.tsx").default;
const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const render = (props = {}) => renderToStaticMarkup(React.createElement(Comparison, {
  audience: "player", currentTier: "free", billingTerm: "month", onSelect: () => {}, ...props,
}));

test("coach and manager comparison offers Premium, not Pro", () => {
  const html = render({ premiumOnly: true });
  assert.match(html, /Choose Premium/);
  assert.doesNotMatch(html, /Choose Pro/);
  assert.match(html, /coaches and team managers/i);
});

test("Player prices and clearly labeled standard references preserve unavailable fan checkout", () => {
  const player = render({ audience: "player", billingTerm: "year" });
  assert.match(player, /Choose Pro/);
  assert.match(player, /Choose Premium/);
  assert.match(player, /USD\s*50\.90/);
  assert.match(player, /USD\s*101\.90/);
  const fan = render({ audience: "fan", billingTerm: "year" });
  assert.match(fan, /Standard plan reference only; new fan purchases are unavailable/);
  assert.match(fan, /USD\s*50\.90/);
  assert.match(fan, /USD\s*101\.90/);
  assert.match(fan, /Fan membership comparison/);
  assert.doesNotMatch(fan, /\$50\.90|\$101\.90|\$4\.99|\$9\.99/);
  assert.doesNotMatch(fan, /Choose Pro|Choose Premium/);
});

test("checkout choices are disabled during loading", () => {
  const html = render({ premiumOnly: true, purchaseDisabled: true });
  assert.match(html, /<button[^>]*disabled[^>]*>Choose Premium/);
});

test("role selection, server enforcement, and profile constraint remain aligned", () => {
  const page = read("app/membership/page.tsx");
  assert.match(page, /accountType === "coach" \|\| accountType === "manager"/);
  assert.match(page, /premiumOnly=\{premiumOnlyAccount\}/);
  const checkout = read("app/api/stripe/webhook/create-checkout/route.ts");
  assert.match(checkout, /\["coach", "manager"\]\.includes\(checkoutProfile\.account_type\) && plan !== "premium"/);
  const migration = read("supabase/migrations/20261031120000_allow_manager_profile_account_type.sql");
  for (const role of ["player", "coach", "manager", "scout", "agent", "fan"]) {
    assert.match(migration, new RegExp(`'${role}'::text`));
  }
});

test("membership page uses approved shared prices instead of stale hardcoded totals", () => {
  const page = read("app/membership/page.tsx");
  const prices = read("lib/plan-comparison.ts");
  assert.match(page, /PLAN_PRICES\.pro\[billingInterval\]/);
  assert.match(page, /PLAN_PRICES\.premium\[billingInterval\]/);
  for (const amount of ["$26.95", "$53.95", "$50.90", "$101.90"]) {
    assert.ok(prices.includes(amount), `Approved price missing: ${amount}`);
  }
  for (const obsolete of ["$25.45", "$50.95", "$53.89", "$107.89"]) {
    assert.ok(!page.includes(obsolete), `Obsolete display price remains: ${obsolete}`);
  }
});


test("current Pro and Premium plans are labeled and cannot be repurchased in comparison", () => {
  for (const currentTier of ["pro", "premium"]) {
    const html = render({ currentTier, audience: "player" });
    assert.match(html, /CURRENT/);
    assert.doesNotMatch(html, new RegExp(`Choose ${currentTier === "pro" ? "Pro" : "Premium"}<`));
  }
});

test("active non-Stripe memberships use the shared tier and do not render checkout cards", () => {
  const page = read("app/membership/page.tsx");
  assert.match(page, /getActiveMembershipTier\(subscription\)/);
  if (page.includes("getEffectiveMembership(user.id)")) {
    assert.match(page, /isActive && subscription/, "Show managed provider access only when entitlement is active");
    assert.match(page, /subscription\.provider === "apple"/, "Apple membership must have Apple-only management");
    assert.match(page, /subscription\.provider === "manual"/, "Manual memberships need accurate support instructions");
    assert.match(page, /!stripeOngoing && !appleOngoing/, "Never offer a second provider checkout");
    assert.match(page, /disabled=\{!canBuy \|\| Boolean\(busy\)\}/, "Loading or existing access must disable checkout");
  } else {
    assert.ok(page.includes("showMembershipManagement && subscription ? ("), "Billing management remains available behind a stable loading state");
    assert.ok(page.includes("subscription.stripe_subscription_id ? ("), "Stripe and manual grants must use different honest cancellation controls");
  }
});


test("team directory list and map send session bearer token for trust scores", () => {
  const page = read("app/teams/page.tsx");
  assert.match(page, /const trustHeaders: Record<string, string> = session\?\.access_token \? \{ Authorization: `Bearer \$\{session\.access_token\}` \} : \{\};/);
  assert.match(page, /fetch\(`\/api\/trust-score\?entityType=team&entityIds=\$\{batch\.map\(encodeURIComponent\)\.join\(","\)\}`, \{ headers: trustHeaders, cache: "no-store" \}\)/);
  assert.match(page, /headers: session\?\.access_token \? \{ Authorization: `Bearer \$\{session\.access_token\}` \} : \{\}, cache: "no-store"/);
});

test("trial notice covers currently supported eligible roles and monthly terms only", () => {
  const page = read("app/membership/page.tsx");
  if (page.includes("getEffectiveMembership(user.id)")) {
    assert.ok(page.includes('accountType !== "fan" && billingInterval === "month"'),
      "Keep unpriced fan products unavailable while displaying monthly trial planning to eligible roles");
    assert.ok(page.includes('Paid fan products have not been priced'),
      "Fan paid products remain held rather than silently sold");
  } else {
    assert.ok(page.includes('{billingInterval === "month" && ('), "All priced account types should see the monthly trial notice");
  }
  assert.ok(page.includes('<p className="hc-trial-note"'), "Trial note must remain visible");
  assert.ok(!page.includes('accountType === "player" && billingInterval === "month"'),
    "Trial notice must not be Player-only");
  assert.ok(page.includes("not currently available at public checkout"),
    "No unverified live trial promise");
  assert.ok(page.includes("all supported HoopCheck account types"), "Describe supported role coverage");
});


test("public trial disclosure and Checkout share the held production acceptance gate", () => {
  const page = read("app/membership/page.tsx");
  const checkout = read("app/api/stripe/webhook/create-checkout/route.ts");
  const statusEndpoint = read("app/api/membership/trial-status/route.ts");
  const gate = read("lib/stripe-trial-production-rollout.ts");
  assert.ok(gate.includes("STRIPE_TRIAL_RUNTIME_ACCEPTED: boolean = false;"),
    "A branch deployment or feature flag alone cannot activate trials");
  assert.ok(page.includes("not currently available at public checkout"),
    "Held checkout must not advertise a live trial");
  assert.ok(checkout.includes("const trialRolloutEnabled = canEnableProductionSevenDayTrial({"),
    "Checkout must use the shared gate");
  assert.ok(checkout.includes("rolloutEnabled: trialRolloutEnabled,"),
    "Final trial eligibility must consume the shared gate result");
  assert.ok(!page.includes('trialPubliclyAvailable ? ('),
    "Do not display a live trial based on an unrelated feature flag");
  assert.ok(statusEndpoint.includes("canEnableProductionSevenDayTrial({"),
    "Future activation must use canonical production gate");
  assert.ok(statusEndpoint.includes("Cache-Control") && statusEndpoint.includes("no-store"),
    "Offer status must be uncacheable across rollout changes");
  assert.ok(statusEndpoint.includes("stripeMatchesDeployment(process.env.STRIPE_SECRET_KEY)"),
    "Server must verify Stripe environment match");
});


test("checkout rejects equal and lower active tiers even without a Stripe subscription ID", () => {
  const checkout = fs.readFileSync("app/api/stripe/webhook/create-checkout/route.ts", "utf8");
  const tiers = fs.readFileSync("lib/membership-tier.ts", "utf8");
  assert.match(checkout, /stripe_subscription_id, status, plan, current_period_end/);
  assert.match(checkout, /const currentTier = getActiveMembershipTier\(existingSubscription\)/);
  assert.match(checkout, /if \(hasStripeSubscription \|\| !canStartNewMembershipCheckout\(currentTier, plan\)\)/);
  assert.match(tiers, /return !isAtLeastTier\(currentTier, requestedTier\)/);
});


test("Stripe cancellation is visible for active, trialing and overdue membership states", () => {
  const page = read("app/membership/page.tsx");
  const cancelApi = read("app/api/stripe/cancel-subscription/route.ts");
  if (page.includes("getEffectiveMembership(user.id)")) {
    assert.ok(page.includes('["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]'),
      "Stripe renewal controls must handle active/trialing/delinquent states");
    assert.ok(page.includes('subscription?.provider === "apple"'),
      "Apple subscriptions must never be cancelled through Stripe");
    assert.ok(page.includes('billingAction("cancel", "/api/stripe/cancel-subscription"'),
      "Cancellation must use authenticated server action");
    assert.ok(page.includes('Cancel Stripe renewal at the end of your current billing period?'),
      "Renewal cancellation must be explicit and period-end");
  } else {
    assert.match(page, /hasManageableSubscription = Boolean\(subscription\?\.stripe_subscription_id/);
    assert.match(page, /"active", "trialing", "past_due", "unpaid"/);
    assert.match(page, /showMembershipManagement && subscription/);
    assert.ok(page.includes('"Cancel Subscription"'));
    assert.ok(page.includes("onClick={cancelMembership}"));
    assert.ok(page.includes('data?.cancel_at_period_end !== true'));
    assert.ok(page.includes("Automatic renewal is off"));
  }
  assert.ok(cancelApi.includes("stripe.subscriptions.update(subscription.stripe_subscription_id"),
    "Cancellation must target owner-bound Stripe subscription");
  assert.ok(cancelApi.includes('cancel_at_period_end: action === "cancel"'),
    "Stripe cancellation must occur at period end");
});


test("non-Stripe memberships have a clearly explained billing support path", () => {
  const page = read("app/membership/page.tsx");
  const support = read("app/support/page.tsx");
  assert.ok(page.includes('/support?membershipCancellation=1'),
    "Manual-grant subscriptions need a real support route");
  assert.ok(page.includes("no linked Stripe subscription"),
    "Manual memberships must not pretend they have a Stripe renewal");
  assert.ok(page.includes('subscription.provider === "manual"') || page.includes("showMembershipManagement"),
    "Only manual memberships should use the manual billing path");
  assert.ok(support.includes('get("membershipCancellation") === "1"'),
    "Support tickets must identify cancellation requests");
  assert.ok(support.includes('setCategory("billing")'),
    "Cancellation requests must enter billing queue");
});


test("membership and shared cards use contained borders, equal radii and responsive controls", () => {
  const css = read("app/globals.css");
  const comparison = read("components/MembershipComparison.tsx");
  assert.ok(!comparison.includes('style={{border:currentTier'),
    "Current plans may not use inline extra-width borders");
  assert.ok(css.includes(".hc-membership-page .hc-membership-plan.is-current"),
    "Plan comparison must follow shared border styling");
  assert.ok(css.includes("outline-offset: -3px"), "Membership keyboard focus stays inside borders");
  assert.ok(css.includes(".hc-membership-page .hc-membership-actions"), "Actions need the shared responsive layout");
  assert.ok(css.includes(".dashboard-card::after { content: none; }"), "Decorative overflow must be removed");
  assert.ok(css.includes(".hc-membership-page .plan-top"), "Mobile price and title must wrap");
});


test("membership loading does not flash purchase choices during subscription refresh", () => {
  const page = read("app/membership/page.tsx");
  const css = read("app/globals.css");
  if (page.includes("getEffectiveMembership(user.id)")) {
    assert.ok(page.includes("const current = ++generation.current;"),
      "Account switching and async refreshes must invalidate older loads");
    assert.ok(page.includes("setLoading(true);") && page.includes("setSubscription(null);"),
      "Refresh must clear stale purchasable entitlements");
    assert.ok(page.includes('!loading && (!error || error === "billingUnconfirmed") && userId && !isActive && pricedAccount'),
      "Only the verified account and billing-recovery state may display plan cards");
    assert.match(page, /const canBuy = !loading && !error && Boolean\(userId && pricedAccount\) && !stripeOngoing && !appleOngoing/,
      "Billing recovery must never allow a purchase before a successful refresh");
    assert.ok(page.includes('disabled={!canBuy || Boolean(busy)}'),
      "Pending actions must disable checkout buttons");
    assert.ok(page.includes('disabled={loading || Boolean(busy)}'),
      "Loading state must disable refresh actions");
  } else {
    assert.ok(page.includes("async function loadSubscription(silent = false)"), "Polling must support quiet refresh");
    assert.ok(page.includes("await loadSubscription(true)"), "Checkout return polling must keep cancellation controls");
    assert.ok(page.includes("{loading ? ("), "Initial state must not show premature purchase cards");
    assert.ok(page.includes('className="hc-membership-loading"'), "Loading state must have stable layout");
    assert.ok(css.includes(".hc-membership-page .hc-membership-loading {"), "Loading state must use shared card styling");
  }
});

test("plan fit derives from the existing listed perks, never fabricates a match", () => {
  const {getListedPlanFit, PLAN_PERKS} = require("../lib/plan-comparison.ts");
  for (const audience of ["player", "fan"]) {
    assert.equal(getListedPlanFit(audience, ""), null);
    assert.equal(getListedPlanFit(audience, "unknown benefit"), null);
    assert.equal(getListedPlanFit(audience, "free"), "free");
    for (const perk of PLAN_PERKS[audience]) {
      assert.equal(getListedPlanFit(audience, perk.label), perk.minimum);
      assert.equal(getListedPlanFit(audience, perk.label, true), "premium");
    }
  }
});
test("plan fit is informational and does not expose unavailable fan checkout", () => {
  const html = render({audience:"fan", showPlanFit:true});
  assert.match(html, /Find your plan fit/);
  assert.match(html, /Which listed benefit matters most to you/);
  assert.match(html, /I do not need paid features right now/);
  assert.match(html, /Nothing is purchased or changed here/);
  assert.doesNotMatch(html, /Choose Pro|Choose Premium/);
  assert.doesNotMatch(render({showPlanFit:true, blockedFeature:"Team research"}), /Find your plan fit/);
  const page=read("app/membership/page.tsx");
  assert.match(page, /!loading && !error && userId && accountType/);
  assert.ok(page.includes('key={userId + ":" + accountType}'));
});

test("Player Premium names its web extras without selling future recruiting or mixing roles", () => {
  const html = render({ currentTier: "pro", showPlanFit: true });
  assert.match(html, /Everything in Pro, plus Career Passport editing and export and contract reminder export on the website/);
  const rows = html.match(/<article[\s\S]*?<\/article>/g);
  assert.match(rows[1], /aria-label="Not included"[^>]*>[^<]*<\/span><span>Career Passport editing and export/);
  assert.match(rows[2], /aria-label="Included"[^>]*>[^<]*<\/span><span>Career Passport editing and export/);
  assert.doesNotMatch(html, /Get Recruited|Recruiting Network/i);
  assert.doesNotMatch(render({ premiumOnly: true }), /Career Passport|contract reminder/i);
  const professional = render({ showPlayerPerks: false });
  assert.doesNotMatch(professional, /Career Passport|contract reminder|contract countdown|Player HoopFeed/i);
  assert.match(professional, /No additional Premium-only benefits/);
  assert.match(rows[2], /Private contract countdown in the mobile app/);
  const fan = render({ audience: "fan" });
  assert.match(fan, /Everything in Pro, plus full team ratings and reviews/);
  assert.doesNotMatch(fan, /Career Passport|Choose Premium/);
  assert.match(fan, /Full coach and league reviews, plus Trust Scores where available/);
});
