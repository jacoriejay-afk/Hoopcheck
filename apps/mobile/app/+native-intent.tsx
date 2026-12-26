import { nativeRawCapabilityAllowed } from "../src/native/reviewRawEffects";
import { nativeDestination } from "../src/native/deepLinks";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return nativeRawCapabilityAllowed("external-navigation") ? nativeDestination(path) : "/";
}
