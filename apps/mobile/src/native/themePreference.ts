import type { GlassPreference } from "./glassPreference.ts";
export type ThemePreference = "dark" | "light" | "tipoff-orange";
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
export const getServerThemePreference = (): ThemePreference => "dark";
export function subscribeThemePreference(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setThemePreference(next: ThemePreference) {
  if (preference === next) return;
  preference = next;
  for (const listener of listeners) listener();
}
export function themeIsDark(selected: ThemePreference) { return selected !== "light"; }

// Preserve Light/Dark and legacy fallback behavior; Orange is an explicit new choice.
export const appearanceChoices = ["light", "dark", "tipoff-orange"] as const satisfies readonly ThemePreference[];
export function normalizeThemePreference(value: unknown): ThemePreference {
  return appearanceChoices.find(mode=>mode===value) ?? "dark";
}
export function themeChoiceLabel(value: ThemePreference, light: string, dark = "Dark"): string {
  return value === "tipoff-orange" ? "TIP-OFF Orange" : value === "light" ? light : dark;
}
