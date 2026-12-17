import type { GlassPreference } from "./glassPreference.ts";
export type ThemePreference = "system" | "light" | "dark" | "midnight" | "orange";
let preference: ThemePreference = "system";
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
  return selected === "dark" || selected === "midnight" || selected === "orange" || (selected === "system" && system !== "light");
}

export const appearanceChoices = ["system", "light", "dark", "midnight", "orange"] as const satisfies readonly ThemePreference[];
