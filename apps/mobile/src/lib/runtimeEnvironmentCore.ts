import { createAppleReviewContext, type ReviewContext } from "../../../../lib/auth/apple-review-context.ts";

type RawNativeConfig = Readonly<{ supabaseUrl?: string; supabaseKey?: string; apiOrigin?: string }>;
export type NativeRuntimeEnvironment = Readonly<RawNativeConfig & { mode: "ordinary" | "apple-review"; review: ReviewContext | null }>;
type ReviewConfig = Readonly<{
  database: unknown; api: unknown; approvedApi: unknown;
  publishableKey: unknown; approvedPublishableKey: unknown;
}>;

// This pure bootstrap latch allows one context for the lifetime of one JS
// instance. Reading any endpoint or storage key freezes the selection. The
// Default entry stays ordinary; the explicitly enabled iOS chooser may select
// the pre-pinned isolated context before importing any route/singleton.
export function createNativeRuntimeLatch(defaults: RawNativeConfig, reviewConfig?: ReviewConfig) {
  const pinnedReview=reviewConfig?Object.freeze({...reviewConfig}):null;
  let selected: NativeRuntimeEnvironment = Object.freeze({ ...defaults, mode: "ordinary", review: null });
  let locked = false, blocked = false;
  function validatedReview():NativeRuntimeEnvironment {
    if(!pinnedReview)throw Error("Review configuration unavailable.");
    const review = createAppleReviewContext({enabled:true,database:pinnedReview.database,api:pinnedReview.api,approvedApi:pinnedReview.approvedApi});
    const key = pinnedReview.publishableKey;
    if (typeof key !== "string" || key !== pinnedReview.approvedPublishableKey ||
        key.length < 16 || key.length > 4096 || key === selected.supabaseKey || /^sb_secret_/.test(key)) throw Error("Review public key is unavailable.");
    // Legacy anon JWT keys must belong to the exact isolated project. Opaque
    // publishable keys are pinned pairwise by reviewed configuration, not
    // accepted from the selected user, token, query, or remote endpoint.
    if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
      try {
        const parts=key.split(".");
        if(parts.length!==3)throw Error();
        const payload=parts[1].replace(/-/g,"+").replace(/_/g,"/");
        const claims=JSON.parse(atob(payload.padEnd(Math.ceil(payload.length/4)*4,"=")));
        if(claims.role!=="anon" || claims.ref!==new URL(review.database).hostname.split(".")[0])throw Error();
      } catch { throw Error("Review public key is unavailable."); }
    }
    return Object.freeze({mode:"apple-review",review,supabaseUrl:review.database,supabaseKey:key,apiOrigin:review.api});
  }
  return Object.freeze({
    reviewEntryAvailable() {
      if (locked || blocked || selected.mode !== "ordinary") return false;
      try { validatedReview(); return true; } catch { return false; }
    },
    read() { if(blocked)throw Error("Review context unavailable; restart is required."); locked = true; return selected; },
    selectReviewBeforeImport() {
      if (locked || selected.mode !== "ordinary" || blocked) throw Error("Review must start in a separate approved app context.");
      // If explicit review setup fails before bootstrap, permanently block
      // this JS instance instead of letting ordinary origins silently load.
      blocked=true;
      selected = validatedReview();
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
