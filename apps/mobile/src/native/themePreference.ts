import type { GlassPreference } from "./glassPreference.ts";
export type ThemePreference = "dark" | "light" | "midnight" | "orange";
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

// Keep the persisted IDs for existing Asphalt users. Old System and non-Asphalt values fall back to Standard.
export const appearanceChoices = ["dark", "light", "midnight", "orange"] as const satisfies readonly ThemePreference[];
export function normalizeThemePreference(value: unknown): ThemePreference {
  return appearanceChoices.find(mode=>mode===value) ?? "dark";
}
export function themeChoiceLabel(value: ThemePreference, light: string): string {
  return value === "light" ? light : {dark:"Standard",midnight:"Dark",orange:"Alternate"}[value];
}
