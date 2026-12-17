import type { AsphaltMode } from "./asphaltPalette";

export function asphaltHomeSurface(mode: AsphaltMode) {
  if (mode === "light") return { panel: "rgba(255,250,241,0.88)", line: "#B1A797", frame: "#E8DED0", court: "#675545", courtOpacity: .23, grainOpacity: .08 };
  if (mode === "orange") return { panel: "rgba(24,15,11,0.76)", line: "#834224", frame: "#331C12", court: "#DDD6CC", courtOpacity: .56, grainOpacity: .59 };
  if (mode === "darker") return { panel: "rgba(10,10,10,0.80)", line: "#393835", frame: "#181816", court: "#C8C1B6", courtOpacity: .40, grainOpacity: .43 };
  return { panel: "rgba(17,17,16,0.70)", line: "#4F4840", frame: "#25231F", court: "#D3CCC0", courtOpacity: .55, grainOpacity: .64 };
}

/** Decorative initials only, derived from the already authorized display name. */
export function asphaltInitials(name: string) {
  const words = name.normalize("NFC").trim().split(/\s+/u).filter(Boolean);
  return words.slice(0, 2).map(word => Array.from(word)[0] ?? "").join("").toUpperCase();
}
