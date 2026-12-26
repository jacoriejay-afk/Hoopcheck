import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { requireNativeCapability, nativeCapabilityAllowed, type ReviewUnsupportedCapability } from "../lib/reviewCapabilityBoundary.ts";
import type { NativeRuntimeEnvironment } from "../lib/runtimeEnvironmentCore.ts";

// Review generic destinations and device files are all held: a valid Test
// bearer, HTTPS host, owner-looking UUID or cache URI does not grant scope.
// Do not add allowlists until authoritative Test resource/RLS proof. Ordinary
// calls take exactly their original arguments and return their original result.
export function invokeOrdinaryEffect<T>(runtime:NativeRuntimeEnvironment,capability:ReviewUnsupportedCapability,action:()=>T):T {
  requireNativeCapability(runtime,capability);
  return action();
}
export function guardNativeExternalAction<T>(action:()=>Promise<T>):Promise<T> {
  // Reject rather than throw for existing promise-based UI catch paths.
  try { requireNativeCapability(nativeEnvironment(),"external-navigation"); }
  catch(error) { return Promise.reject(error); }
  return action();
}
export function guardNativeRawHttp<T>(action:()=>Promise<T>):Promise<T> {
  try { requireNativeCapability(nativeEnvironment(),"first-party-api"); }
  catch(error) { return Promise.reject(error); }
  return action();
}
export function guardNativeFileAccess<T>(action:()=>T):T {
  return invokeOrdinaryEffect(nativeEnvironment(),"device-files",action);
}

export function nativeRawCapabilityAllowed(capability:ReviewUnsupportedCapability) { return nativeCapabilityAllowed(nativeEnvironment(),capability); }

export function guardNativeDeviceAction<T>(action:()=>Promise<T>):Promise<T>{
  try { requireNativeCapability(nativeEnvironment(),"device-files"); }
  catch(error) { return Promise.reject(error); }
  return action();
}
