export const glassChoices = ["system", "clear", "tinted", "solid"] as const;
export type GlassPreference = (typeof glassChoices)[number];

export function normalizeGlassPreference(value: unknown): GlassPreference {
  return value === "clear" || value === "tinted" || value === "solid" ? value : "system";
}

/** Native glass and blur remain behind the system’s accessibility preference. */
export function glassMaterial(choice: GlassPreference, reduceTransparency: boolean, navigation = true) {
  const opaque = !navigation || reduceTransparency || choice === "solid";
  return {
    opaque,
    style: choice === "clear" ? "clear" as const : "regular" as const,
    brandTint: choice === "tinted",
  };
}
