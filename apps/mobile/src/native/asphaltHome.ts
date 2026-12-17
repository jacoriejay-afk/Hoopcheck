import type { AsphaltMode } from "./asphaltPalette";
import { resolveBundleTokens, type BundleMode, type ThemeFamily } from "./bundleThemeRuntime.ts";

export function asphaltHomeSurface(mode: AsphaltMode, family: ThemeFamily = "asphalt") {
  const bundleMode: BundleMode = mode === "asphalt" ? "standard" : mode === "orange" ? "alternate" : mode;
  const bundle=resolveBundleTokens(family,bundleMode);
  return {panel:bundle["--surface"]!,line:bundle["--line"]!,frame:bundle["--surface2"]!,court:bundle["--ink"]!,courtOpacity:Number(bundle["--arc-op"]??"0"),grainOpacity:Number(bundle["--teximg-op"]??"0")};
}

/** Decorative initials only, derived from the already authorized display name. */
export function asphaltInitials(name: string) {
  const words = name.normalize("NFC").trim().split(/\s+/u).filter(Boolean);
  return words.slice(0, 2).map(word => Array.from(word)[0] ?? "").join("").toUpperCase();
}
