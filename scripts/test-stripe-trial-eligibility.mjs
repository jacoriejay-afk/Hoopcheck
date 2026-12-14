import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../lib/stripe-trial-eligibility.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { isEligibleForSevenDayTrial: eligible, isSupportedSubscriptionAccountType: supported } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const baseline = {
  rolloutEnabled: true,
  interval: "month",
  accountType: "player",
  hasPromoCode: false,
  hasExistingSubscription: false,
  hasVerifiedEmail: true,
  customerLookupComplete: true,
  hasPriorStripeSubscription: false,
};
assert.equal(eligible(baseline), true, "eligible first-time monthly user");
// Every supported account gets the same one-time monthly policy; plan
// restrictions (including Premium-only Coach/Manager) remain in the API.
for (const accountType of [
  "player", "fan", "coach", "manager", "agent", "scout", "club_admin",
]) {
  assert.equal(supported(accountType), true, `${accountType} is a supported billing role`);
  assert.equal(eligible({ ...baseline, accountType }), true,
    `${accountType} receives the first-time monthly trial policy`);
}
for (const accountType of ["", "  ", null, undefined, "admin", "creator", "future_account_type"]) {
  assert.equal(supported(accountType), false,
    "invalid or not-yet-billable account type is denied before Checkout");
  assert.equal(eligible({ ...baseline, accountType }), false,
    "unsupported role must not start an unfulfillable trial");
}
for (const [name, override] of [
  ["rollout disabled", { rolloutEnabled: false }],
  ["six month", { interval: "6_month" }],
  ["annual", { interval: "year" }],
  ["promotion code", { hasPromoCode: true }],
  ["existing subscription", { hasExistingSubscription: true }],
  ["unverified email", { hasVerifiedEmail: false }],
  ["incomplete lookup", { customerLookupComplete: false }],
  ["prior subscription", { hasPriorStripeSubscription: true }],
]) {
  assert.equal(eligible({ ...baseline, ...override }), false, name);
}
// The public activation switch must fail closed across all supported roles,
// regardless of preview flags or mixed production/test billing configuration.
const gateSource = readFileSync(new URL("../lib/stripe-trial-production-rollout.ts", import.meta.url), "utf8");
const gateJS = ts.transpileModule(gateSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { canEnableProductionSevenDayTrial: publicGate, matchesProductionSevenDayTrialConfiguration: configGate } =
  await import("data:text/javascript;base64," + Buffer.from(gateJS).toString("base64"));
const validProduction = {
  vercelEnvironment: "production",
  featureEnabled: "true",
  siteUrl: "https://hoopcheck.online",
  supabaseUrl: "https://ucbdceaieyenljcwlhnj.supabase.co",
  stripeCheckoutMode: "live",
  checkoutEnabled: true,
  stripeKeyMatches: true,
};
assert.equal(configGate(validProduction), true, "explicit matching production configuration");
assert.equal(publicGate(validProduction), false, "runtime HOLD overrides matching production flags");
for (const [name, override] of [
  ["flag absent", { featureEnabled: undefined }],
  ["flag false", { featureEnabled: "false" }],
  ["preview with production flag", { vercelEnvironment: "preview" }],
  ["development with production flag", { vercelEnvironment: "development" }],
  ["invalid site", { siteUrl: "https://other.example" }],
  ["wrong Supabase project", { supabaseUrl: "https://wrong-project.supabase.co" }],
  ["test Stripe mode", { stripeCheckoutMode: "test" }],
  ["checkout disabled", { checkoutEnabled: false }],
  ["wrong Stripe key mode", { stripeKeyMatches: false }],
]) {
  assert.equal(configGate({ ...validProduction, ...override }), false, name);
  assert.equal(publicGate({ ...validProduction, ...override }), false,
    "public trial must remain disabled: " + name);
}
console.log("Stripe seven-day trial role, eligibility, and production-gate checks passed.");

const sandboxSource = readFileSync(new URL("../lib/stripe-trial-sandbox-rollout.ts", import.meta.url), "utf8");
const sandboxJS = ts.transpileModule(sandboxSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { canEnableSandboxSevenDayTrial: sandboxGate } =
  await import("data:text/javascript;base64," + Buffer.from(sandboxJS).toString("base64"));
const alias = "hoopcheck-stripe-sandbox-git-fix-website-membe-b926cc-hoopcheck.vercel.app";
const sandboxTester = "11111111-1111-4111-8111-111111111111";
const isolated = {
  vercelEnvironment: "preview",
  vercelProjectId: "prj_TalEGlZgWszUAeot43ivOICtkbAZ",
  vercelBranch: "fix/website-membership-layout-20261121",
  vercelBranchUrl: alias,
  siteUrl: "https://" + alias,
  requestOrigin: "https://" + alias,
  supabaseUrl: "https://vcprqpjkyubzzcjatdpx.supabase.co",
  testSupabaseUrl: "https://vcprqpjkyubzzcjatdpx.supabase.co",
  stripeCheckoutMode: "test",
  stripeKeyMode: "test",
  checkoutEnabled: true,
  stripeKeyMatches: true,
  stripePriceLive: false,
  webhookSigningConfigured: true,
  featureEnabled: "true",
  testerId: sandboxTester,
  accountId: sandboxTester,
};
assert.equal(sandboxGate(isolated), true, "only exact sandbox and designated account can test");
assert.equal(eligible({ ...baseline, rolloutEnabled: sandboxGate(isolated), hasPriorStripeSubscription: true }), false,
  "sandbox has the same first-subscription policy as production");
const deniedSandbox = [
  { vercelEnvironment: "production" }, { vercelEnvironment: undefined },
  { vercelProjectId: "other" }, { vercelBranch: "main" }, { vercelBranchUrl: "different.vercel.app" },
  { siteUrl: "https://hoopcheck.online" }, { requestOrigin: "https://hoopcheck.online" },
  { supabaseUrl: validProduction.supabaseUrl }, { testSupabaseUrl: validProduction.supabaseUrl },
  { stripeCheckoutMode: "live" }, { stripeKeyMode: "live" }, { stripeKeyMode: null },
  { checkoutEnabled: false }, { stripeKeyMatches: false }, { stripePriceLive: true },
  { stripePriceLive: undefined }, { webhookSigningConfigured: false }, { featureEnabled: undefined },
  { testerId: undefined }, { testerId: "malformed", accountId: "malformed" },
  { accountId: "22222222-2222-4222-8222-222222222222" },
];
for (const override of deniedSandbox) assert.equal(sandboxGate({ ...isolated, ...override }), false, JSON.stringify(override));
assert.equal(publicGate({ ...validProduction, ...isolated }), false, "sandbox cannot enable public trial status");
console.log(`Stripe trial sandbox: ${deniedSandbox.length} fail-closed config cases and exact authenticated tester policy passed.`);
