import { createPlayProductionBridge } from "./playProductionBridge";
import { playRuntimeNative } from "../../modules/hoopcheck-play-billing/runtime";
import { playProductionRecoveryJournal } from "./playRecoveryStorage";
type Ports = Parameters<typeof createPlayProductionBridge>[0];
/** Production runtime factory, mirroring playNativeRuntime. Two independent
 * holds apply before any purchase can start: (1) the caller's production
 * flag/session gating, and (2) the native module's acceptance gate. The
 * native gate today is the sandbox acceptance constant
 * (signedSandboxAccepted = false in PlayBillingRuntimeModule.kt); a
 * production build must ship a production acceptance review that flips the
 * native side deliberately — this factory cannot enable purchasing on its
 * own and has no network defaults. See
 * docs/er2-android-acceptance-track-2026-12-10.md. */
export function createPlayProductionRuntime(p: Pick<Ports, "enabled" | "available" | "session" | "request" | "now">) {
  const native = playRuntimeNative;
  const accepted = () => native?.isAccepted() === true;
  let boundOwner: string | null = null;
  const coordinator = createPlayProductionBridge({
    ...p, journal: playProductionRecoveryJournal, enabled: () => p.enabled() && accepted(),
    native: {
      launch: (i, replacement) => native ? native.launchReviewed(i.productId, i.basePlanId, i.priceMicros, i.currency, i.accountId, i.expiresAt, replacement ?? null) : Promise.resolve("held"),
      restore: (a) => native ? native.restoreReviewed(a) : Promise.resolve(null),
    },
  });
  return {
    ...coordinator, available: () => accepted() && p.enabled() && p.available(),
    invalidate() { coordinator.invalidate(); native?.invalidateScope(); },
    setOwner(owner: string | null) { if (owner !== boundOwner) { boundOwner = owner; coordinator.setOwner(owner); native?.invalidateScope(); } },
    subscribe(onChange: () => void) { return native?.addListener("onPlayPurchaseChanged", onChange) ?? { remove() {} }; },
  };
}

export const nativePlayProductionEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_PLAY_PRODUCTION_ENABLED === "true";
