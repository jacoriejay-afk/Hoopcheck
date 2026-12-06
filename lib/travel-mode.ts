// Pure helpers for Travel Mode web parity (app/travel-mode).
// The table is public.native2_travel_preferences; mobile writes it the same
// way in apps/mobile/src/native/travelMode.ts (direct Supabase upsert).

export type TravelSelectionMode = "manual";

export function normalizeCountryCode(value: string): string {
  return value.trim().toUpperCase();
}

export function isCountryCode(value: string): boolean {
  return /^[A-Z]{2}$/.test(normalizeCountryCode(value));
}

export type TravelPreference = {
  enabled: boolean;
  countryCode: string | null;
  selectionMode: TravelSelectionMode;
};

// Parses one native2_travel_preferences row. Returns null for rows that do
// not belong to the preference shape. selection_mode is manual in the
// current release; anything else is rejected.
export function parseTravelPreference(row: unknown): TravelPreference | null {
  if (!row || typeof row !== "object") return null;
  const value = row as Record<string, unknown>;
  if (typeof value.enabled !== "boolean") return null;
  if (value.selection_mode !== "manual") return null;
  if (value.country_code !== null && typeof value.country_code !== "string") return null;
  const countryCode = typeof value.country_code === "string" ? normalizeCountryCode(value.country_code) : null;
  if (countryCode !== null && !isCountryCode(countryCode)) return null;
  return { enabled: value.enabled, countryCode, selectionMode: "manual" };
}

// Builds the upsert row for native2_travel_preferences, mirroring mobile:
// saving while disabled clears the saved country.
export function travelPreferenceRow(owner: string, enabled: boolean, countryCode: string, updatedAt: string): Record<string, unknown> {
  return {
    user_id: owner,
    enabled,
    country_code: enabled ? normalizeCountryCode(countryCode) : null,
    selection_mode: "manual",
    updated_at: updatedAt,
  };
}
