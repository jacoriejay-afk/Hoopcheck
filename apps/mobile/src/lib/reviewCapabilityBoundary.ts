import type { NativeRuntimeEnvironment } from "./runtimeEnvironmentCore.ts";

// The core review contract has separate, exact bootstrap and Apple transports.
// Generic first-party routes, media, marketplace and provider side effects remain
// held until their own signed Test RLS/API and isolation acceptance passes.
// A successful Apple purchase never turns these gates on.
export type ReviewUnsupportedCapability =
 "player-market" | "publication" | "private-media" | "first-party-api" | "data-export" | "direct-storage" | "realtime" | "external-navigation" | "device-files";
export function nativeCapabilityAllowed(runtime: NativeRuntimeEnvironment, _capability: ReviewUnsupportedCapability) {
  return runtime.mode === "ordinary" && runtime.review === null;
}
export function requireNativeCapability(runtime: NativeRuntimeEnvironment, capability: ReviewUnsupportedCapability) {
  if(!nativeCapabilityAllowed(runtime,capability))throw Error("This action is unavailable in the isolated review environment.");
}
