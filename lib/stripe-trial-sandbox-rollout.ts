// Acceptance only. Public offer status never consumes this gate.
const sandboxProject = "prj_TalEGlZgWszUAeot43ivOICtkbAZ";
const sandboxBranch = "fix/website-membership-layout-20261121";
const sandboxOrigin = "https://hoopcheck-stripe-sandbox-git-fix-website-membe-b926cc-hoopcheck.vercel.app";
const sandboxDatabase = "https://vcprqpjkyubzzcjatdpx.supabase.co";
const sandboxTester = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function canEnableSandboxSevenDayTrial(input: {
  vercelEnvironment?: string;
  vercelProjectId?: string;
  vercelBranch?: string;
  vercelBranchUrl?: string;
  siteUrl?: string;
  requestOrigin: string;
  supabaseUrl?: string;
  testSupabaseUrl?: string;
  stripeCheckoutMode?: string;
  stripeKeyMode: "live" | "test" | null;
  checkoutEnabled: boolean;
  stripeKeyMatches: boolean;
  stripePriceLive: boolean;
  webhookSigningConfigured: boolean;
  featureEnabled?: string;
  testerId?: string;
  accountId: string;
}): boolean {
  return input.vercelEnvironment === "preview" &&
    input.vercelProjectId === sandboxProject &&
    input.vercelBranch === sandboxBranch &&
    input.vercelBranchUrl === sandboxOrigin.slice("https://".length) &&
    input.siteUrl === sandboxOrigin &&
    input.requestOrigin === sandboxOrigin &&
    input.supabaseUrl === sandboxDatabase &&
    input.testSupabaseUrl === sandboxDatabase &&
    input.stripeCheckoutMode === "test" &&
    input.stripeKeyMode === "test" &&
    input.checkoutEnabled === true &&
    input.stripeKeyMatches === true &&
    input.stripePriceLive === false &&
    input.webhookSigningConfigured === true &&
    input.featureEnabled === "true" &&
    typeof input.testerId === "string" && sandboxTester.test(input.testerId) && input.accountId === input.testerId;
}
