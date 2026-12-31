import { createAppleReviewContext, requireImmutableReviewOrigin, REVIEW_SUPABASE_ORIGIN, type ReviewContext } from "../../../../lib/auth/apple-review-context.ts";

type RawNativeConfig = Readonly<{ supabaseUrl?: string; supabaseKey?: string; apiOrigin?: string }>;
export type NativeRuntimeEnvironment = Readonly<RawNativeConfig & { mode: "ordinary" | "apple-review"; review: ReviewContext | null }>;
type ReviewConfig = Readonly<{
  database: unknown; api: unknown; approvedApi: unknown;
  publishableKey: unknown; approvedPublishableKey: unknown;
}>;

// Source-owned independent review pin. Deliberately absent until the actual
// new deployment has an independently cleared, canonical v2 final attestation.
// Filling it is a separate review of the exact native source/build, not a
// runtime option. No environment input, URL, config or caller can supply it.
type ReviewedNativeOriginPin=Readonly<{
  version:2; database:string; origin:string; deploymentId:string;
  finalAttestationSha256:string; publishableKey:string;
}>;
function readReviewedNativeOriginPin():ReviewedNativeOriginPin|null {
  return Object.freeze({"version":2,"database":"https://oibsppyngtbfaitlxlvl.supabase.co","origin":"https://hoopcheck-app-review-isolated-ozsl7f9hw-hoopcheck.vercel.app","deploymentId":"dpl_CkkskzKABgjUdDpSyerZBtY2ZDZ3","finalAttestationSha256":"64abce8fd0593aa9725f011bdc92afda44f6dfbfabb2cec633dee47ce4476d77","publishableKey":"sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz"});
}
function requireReviewedNativeOriginPin():ReviewedNativeOriginPin {
  const pin=readReviewedNativeOriginPin();
  if(!pin || pin.version!==2 || pin.database!==REVIEW_SUPABASE_ORIGIN ||
     requireImmutableReviewOrigin(pin.origin)!==pin.origin ||
     !/^dpl_[A-Za-z0-9]{12,64}$/.test(pin.deploymentId) ||
     ["dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8","dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt"].includes(pin.deploymentId) ||
     !/^[a-f0-9]{64}$/.test(pin.finalAttestationSha256) || pin.finalAttestationSha256==="0".repeat(64) ||
     typeof pin.publishableKey!=="string" || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(pin.publishableKey) ||
     pin.publishableKey.length<16 || pin.publishableKey.length>4096)
    throw Error("Independent Review origin pin unavailable.");
  return Object.freeze({...pin});
}

// This pure bootstrap latch allows one context for the lifetime of one JS
// instance. Reading any endpoint or storage key freezes the selection. The
// app's current entry uses the ordinary path only; a future reviewed entry can
// choose the pre-pinned isolated context before importing any route/singleton.
export function createNativeRuntimeLatch(defaults: RawNativeConfig, reviewConfig?: ReviewConfig) {
  const pinnedReview=reviewConfig?Object.freeze({...reviewConfig}):null;
  let selected: NativeRuntimeEnvironment = Object.freeze({ ...defaults, mode: "ordinary", review: null });
  let locked = false, blocked = false;
  return Object.freeze({
    read() { if(blocked)throw Error("Review context unavailable; restart is required."); locked = true; return selected; },
    selectReviewBeforeImport() {
      if (locked || selected.mode !== "ordinary" || blocked) throw Error("Review must start in a separate approved app context.");
      // If explicit review setup fails before bootstrap, permanently block
      // this JS instance instead of letting ordinary origins silently load.
      blocked=true;
      if(!pinnedReview)throw Error("Review configuration unavailable.");
      const independent=requireReviewedNativeOriginPin();
      // The original paired configuration may agree with itself and still
      // be an attacker-chosen shape-matching alias. Match the independently
      // reviewed source literal before constructing any authenticated context.
      if(pinnedReview.api!==independent.origin || pinnedReview.approvedApi!==independent.origin ||
         pinnedReview.database!==independent.database)throw Error("Independent Review origin pin mismatch.");
      const review = createAppleReviewContext({enabled:true,database:independent.database,api:independent.origin,approvedApi:independent.origin});
      const key = pinnedReview.publishableKey;
      if (typeof key !== "string" || key !== pinnedReview.approvedPublishableKey || key !== independent.publishableKey ||
          key.length < 16 || key.length > 4096 || key === selected.supabaseKey || /^sb_secret_/.test(key)) throw Error("Review public key is unavailable.");
      // The source-owned approval pins the public Test key itself; paired
      // caller input is never sufficient. Existing legacy key checks remain.
      if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
        try {
          const parts=key.split(".");
          if(parts.length!==3)throw Error();
          const payload=parts[1].replace(/-/g,"+").replace(/_/g,"/");
          const claims=JSON.parse(atob(payload.padEnd(Math.ceil(payload.length/4)*4,"=")));
          if(claims.role!=="anon" || claims.ref!==new URL(review.database).hostname.split(".")[0])throw Error();
        } catch { throw Error("Review public key is unavailable."); }
      }
      selected = Object.freeze({mode:"apple-review",review,supabaseUrl:review.database,supabaseKey:key,apiOrigin:review.api});
      blocked=false;
      return selected;
    },
  });
}

export const reviewStoragePrefix = "hoopcheck.apple-review.";
export function nativeScopedStorageKey(runtime: NativeRuntimeEnvironment, key: string, secure: boolean): string {
  if (runtime.mode === "ordinary") {
    if (typeof key === "string" && key.startsWith(reviewStoragePrefix)) throw Error("Reserved review storage namespace.");
    return key;
  }
  if (!runtime.review || typeof key !== "string" || key.length === 0 || key.length > 512) throw Error("Review storage context unavailable.");
  if (!secure) return runtime.review.storageNamespace + ":" + key;
  // SecureStore excludes colons and other characters. Encoding is injective
  // over arbitrary JS UTF-16 keys, including preexisting owner-scoped keys.
  let encoded = "";
  for(let i=0;i<key.length;i++)encoded+=key.charCodeAt(i).toString(16).padStart(4,"0");
  return runtime.review.storageNamespace + "." + encoded;
}
