import type { ThemeFamily } from "./bundleThemeRuntime.ts";
import type { GlassPreference } from "./glassPreference.ts";
export type ThemePreference = "system" | "light" | "dark" | "midnight" | "orange" | "night" | "playground" | "mixtape";
let preference: ThemePreference = "dark";
let glassPreference: GlassPreference = "system";
const listeners = new Set<() => void>();
export const getThemePreference = () => preference;
export const getGlassPreference = () => glassPreference;
export const getServerGlassPreference = (): GlassPreference => "system";
export function setGlassPreference(next: GlassPreference) {
  if (next === glassPreference) return;
  glassPreference = next;
  for (const listener of listeners) listener();
}
export const getServerThemePreference = (): ThemePreference => "system";
export function subscribeThemePreference(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setThemePreference(next: ThemePreference) {
  if (preference === next) return;
  preference = next;
  for (const listener of listeners) listener();
}
export function themeIsDark(selected: ThemePreference, system: string | null | undefined) {
  return selected === "night" || selected === "dark" || selected === "midnight" || selected === "orange" || (selected === "system" && system !== "light");
}

export const appearanceChoices = ["system", "dark", "light", "midnight", "orange", "night", "playground", "mixtape"] as const satisfies readonly ThemePreference[];

export function themeFamily(value: ThemePreference): ThemeFamily {
  return value === "night" || value === "playground" || value === "mixtape" ? value : "asphalt";
}
export function themeChoiceLabel(value: ThemePreference, system: string, light: string): string {
  return value === "system" ? system : value === "light" ? light : {
    dark: "Asphalt · Standard", midnight: "Asphalt · Darker", orange: "Asphalt · Alternate",
    night: "Night Court", playground: "Playground", mixtape: "Mixtape",
  }[value];
}
