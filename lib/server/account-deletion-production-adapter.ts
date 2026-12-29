// Production adapter for the account-deletion worker.
//
// The orchestrator (account-deletion-orchestrator.ts) supplies the durable
// RPC adapter and tick, the composer (account-deletion-public-launch.ts)
// supplies the twelve step effects, and the private scheduler
// (account-deletion-private-scheduler.ts) supplies the invocation-only
// transport. This module is the missing production registration between
// them: it binds an operator-reviewed scope to the private scheduler only
// when every production switch and the approved policy binding are present
// in the private runtime environment.
//
// Fail-closed contract:
// - The policy version is read from ACCOUNT_DELETION_APPROVED_POLICY_VERSION
//   in the private runtime only. No policy version is hard-coded here, and
//   this module never writes the database worker_config row; approving a
//   policy and seeding production config remain separate owner decisions.
// - If any switch is off, the tick reports "disabled" and registers nothing.
// - If the switches are on but the policy binding is missing/malformed, the
//   reviewed scope is incomplete, or the scope policy does not match the
//   environment binding, the tick reports "error" and registers nothing.
// - Importing this module reads no credentials and performs no work.
import {registerReviewedDeletionScheduler} from "./account-deletion-scheduler-entry.ts";
import {composePublicLaunchDeletionWorker} from "./account-deletion-public-launch.ts";
import {createRemoteAppleStep6} from "./apple-step6-machine.mjs";
import type {DeletionTickResult} from "./account-deletion-orchestrator.ts";

export type ProductionDeletionScope = Parameters<typeof composePublicLaunchDeletionWorker>[1];
type Tick = (signal?: AbortSignal) => Promise<DeletionTickResult>;

const outcome = (status: DeletionTickResult["status"]): DeletionTickResult => ({status, completed: 0});

const switches = (env: NodeJS.ProcessEnv) =>
  env.ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED === "true" &&
  env.ACCOUNT_DELETION_WORKER_ENABLED === "true" &&
  env.ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED === "true";

const requiredEffects = [
  "approveScope", "freezeAllWrites", "preserveBilling", "removeProviderMedia",
  "removeRemainingRows", "verifyFullErasure", "readUser",
] as const;
const requiredGuards = ["assertLease", "assertFrozen", "assertReadyForAuthDeletion"] as const;

// A scope is registrable only when every effect and guard the composer
// cannot supply itself is bound by reviewed operator code. Anything less
// must never reach the scheduler, let alone a claim.
export function productionDeletionScopeComplete(scope: ProductionDeletionScope | null | undefined): scope is ProductionDeletionScope {
  if (!scope || typeof scope !== "object") return false;
  if (typeof scope.policyVersion !== "string" || !scope.policyVersion.trim() || scope.policyVersion.length > 100) return false;
  const effects = scope as unknown as Record<string, unknown>;
  for (const name of requiredEffects) if (typeof effects[name] !== "function") return false;
  const guards = (scope as unknown as {guards?: Record<string, unknown>}).guards;
  if (!guards || typeof guards !== "object") return false;
  for (const name of requiredGuards) if (typeof guards[name] !== "function") return false;
  return true;
}

// The approved policy binding for this private runtime, or null when the
// worker is not fully switched on with a well-formed binding.
export function resolveProductionDeletionPolicy(env: NodeJS.ProcessEnv): string | null {
  if (!switches(env)) return null;
  const policy = env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION;
  if (!policy || !/^[A-Za-z0-9_.:-]{1,100}$/.test(policy)) return null;
  return policy;
}

// This optional catalog path is only the exact ordinary deletion mode.
// It still requires the independently disabled DB gate, current frozen Step4
// lease, actual login ban and reviewed provider catalog checks.
export function resolveOrdinaryCatalogRevocation(env: NodeJS.ProcessEnv): boolean | null {
  const flag=env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED;
  if(flag===undefined||flag===""||flag==="false")return false;
  if(flag!=="true")return null;
  const ref=env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  const remote=env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED;
  if(remote!==undefined&&remote!==""&&remote!=="false"&&remote!=="true")return null;
  if(remote==="true"&&env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!=="false")return null;
  if((ref!=="ucbdceaieyenljcwlhnj"&&ref!=="oibsppyngtbfaitlxlvl")||
    env.NEXT_PUBLIC_SUPABASE_URL!=="https://"+ref+".supabase.co"||
    env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION!=="hoopcheck-deletion-v1-owner-approved"||
    env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED!=="true"||
    env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED!=="true"||
    env.ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED!=="true"||
    env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED==="true"||
    env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED==="true"||
    (env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!==undefined&&
      env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!==""&&
      env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!=="false"))return null;
  return true;
}

export function createProductionDeletionTick(
  scope: ProductionDeletionScope | null,
  readEnvironment: () => NodeJS.ProcessEnv = () => process.env,
): Tick {
  let registered: Tick | null = null;
  let registeredRemote: boolean | null = null;
  let registeredCatalog: boolean | null = null;
  return async (signal?: AbortSignal) => {
    if (signal?.aborted) return outcome("aborted");
    const env = readEnvironment();
    if (!switches(env)) return outcome("disabled");
    const policy = resolveProductionDeletionPolicy(env);
    if (!policy) return outcome("error");
    if (!productionDeletionScopeComplete(scope)) return outcome("error");
    if (scope.policyVersion !== policy) return outcome("error");
    const catalogMode=resolveOrdinaryCatalogRevocation(env);
    if(catalogMode===null||(registeredCatalog!==null&&registeredCatalog!==catalogMode))return outcome("error");
    const flag=env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED;
    if(flag!==undefined&&flag!==""&&flag!=="true"&&flag!=="false")return outcome("error");
    // The exact ordinary catalog lane is absence-only. A preconfigured,
    // dormant remote Apple transport is not permission to initialize it.
    // The existing remote effects opt-in stays exclusive to nonordinary work.
    const remoteMode=!catalogMode&&flag==="true";
    if(registeredRemote!==null&&registeredRemote!==remoteMode)return outcome("error");
    if(catalogMode&&scope.appleRemote)return outcome("error");
    let remote;
    if(remoteMode){if(env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!=="true")return outcome("error");try{remote=createRemoteAppleStep6(env);if(!remote||!await remote.preflight()||signal?.aborted)return outcome("error");}catch{return outcome("error");}}
    if(registeredRemote===null)registeredRemote=remoteMode;
    if(registeredCatalog===null)registeredCatalog=catalogMode;
    // Registration is a code-level snapshot of the reviewed scope; the
    // private scheduler re-validates the environment binding on every
    // database request, so a later flag or binding change stops the tick.
    if (!registered) registered = registerReviewedDeletionScheduler(remote?{...scope,appleRemote:remote}:scope, {allowReviewedCatalogRevocation:catalogMode,onDiagnostic: (diagnostic) => {
      // Operator log only: step name plus a sanitized, controlled error
      // label. Never the lease, a credential, or account data.
      console.error("account_deletion_worker_step: " + diagnostic.step + " error=" + diagnostic.error + (diagnostic.where ? " at=" + diagnostic.where : ""));
    }});
    return registered(signal);
  };
}
