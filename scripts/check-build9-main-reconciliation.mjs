import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path,"utf8");

// Production's legacy installed iPhone profile contract currently lacks the
// protected owner RPC, so all web owner surfaces must use the compatibility
// reader while keeping Build 9's provider-aware membership authorization.
for (const path of [
  "app/account/page.tsx","app/dashboard/page.tsx","app/profile/page.tsx",
  "app/players/[id]/page.tsx","app/settings/page.tsx"
]) {
  const source=read(path);
  assert.match(source,/readOwnProfile/,path+": missing safe owner adapter");
  assert.doesNotMatch(source,/getOwnProfile\(supabase/,path+": direct unavailable owner RPC");
}
for (const path of ["app/account/page.tsx","app/dashboard/page.tsx","app/players/[id]/page.tsx"])
  assert.match(read(path),/getEffectiveMembership\(/,path+": lost provider-aware entitlements");

const search=read("app/search/page.tsx");
assert.match(search,/supabase\.rpc\("search_public_players_by_username"/,
  "Exact username results must use consent-filtering server RPC");
assert.doesNotMatch(search.slice(search.indexOf("wantsPlayers && username && page === 1"),search.indexOf("wantsPlayers && username && page === 1")+750),/\.from\("profiles"\)/,
  "Username exact match must not fall back to raw private-table search");

const checkout=read("app/api/stripe/webhook/create-checkout/route.ts");
for(const required of [
  "applePreventsStripeCheckout","AppleBillingError",
  "isSupportedSubscriptionAccountType(checkoutProfile.account_type)",
  "moderation_status", "account_deletion_requests",
  "const trialRolloutEnabled = canEnableProductionSevenDayTrial({", "reserve_stripe_trial",
  "bind_stripe_trial_session"
]) assert.ok(checkout.includes(required),"Checkout lost protected rule: "+required);
assert.match(read("lib/stripe-trial-production-rollout.ts"), /STRIPE_TRIAL_RUNTIME_ACCEPTED: boolean = false;/,
  "Stripe trials stay held behind shared runtime acceptance");
const webhook=read("app/api/stripe/webhook/route.ts");
for(const required of [
  "isSupportedSubscriptionAccountType(ownerProfile.account_type)",
  "redeem_stripe_trial","mark_expired_stripe_trial"
]) assert.ok(webhook.includes(required),"Stripe webhook lost lifecycle check: "+required);
const membership=read("app/membership/page.tsx");
for(const required of [
  "getEffectiveMembership(user.id)","apple_memberships","subscription?.provider === \"apple\"",
  "Paid fan products have not been priced","not currently available at public checkout",
  "Stripe invoices and cancellation affect Stripe billing only."
]) assert.ok(membership.includes(required),"Membership lost provider/role protection: "+required);

const feed=read("apps/mobile/app/feed.tsx");
for(const required of [
  "OrangeIdentityHeader","HoopCheckLoading","MediaPostComposer","publishFeedPoll","deleteOwnedFeedPost",
  "blockAccount(","hideCreator(","hideReel(","blockedCreators.failed",
  "hoopcheck:reels:hidden:","hoopcheck:reels:muted-creators:"
]) assert.ok(feed.includes(required),"Arena HoopFeed lost UI/moderation feature: "+required);
assert.match(read("apps/mobile/components/OrangeIdentityHeader.tsx"), /<GlassSurface navigation branded fixedBackdrop clearChrome/);
const feedCopy=read("lib/mobile-copy/feed-accessibility-copy.ts");
assert.match(feedCopy,/en:\["Create HoopFeed post","Report this Reel","Block this HoopCheck account"/);
assert.match(feed,/accessibilityLabel=\{feedLabel\("reportReel"\)\} onPress=\{\(\) => router.push\(\{pathname:"\/account\/support",params:\{reportReel:post.id\}\}\)\}/);
assert.match(feed,/accessibilityLabel=\{feedLabel\("blockAccount"\)\}[^>]*onPress=\{\(\) => void blockAccount\(post.author_id\)\}/);
assert.match(feed,/blockedCreators\.owner === uid && blockedCreators\.ready && !blockedCreators\.failed/,
  "Blocked-account lookup must fail closed before Reels appear");

const pkg=JSON.parse(read("apps/mobile/package.json"));
const lock=JSON.parse(read("apps/mobile/package-lock.json"));
assert.equal(pkg.devDependencies.sharp,lock.packages[""].devDependencies.sharp,
  "Do not import an unmatched mobile dependency manifest");
console.log("PASS: Build 9 main reconciliation preserves web owner access, provider billing and native Reel safety");
