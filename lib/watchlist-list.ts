// Pure helpers for the dedicated Watchlist experience (app/watchlist).
// The table itself lives in public.user_watchlists (see
// supabase/migrations/20261005230000_theme_notifications_euroleague.sql).

export type WatchlistTargetType = "team" | "coach" | "league";

export function isWatchlistTargetType(value: unknown): value is WatchlistTargetType {
  return value === "team" || value === "coach" || value === "league";
}

export function watchlistTargetTable(targetType: WatchlistTargetType): "teams" | "coaches" | "leagues" {
  if (targetType === "coach") return "coaches";
  if (targetType === "league") return "leagues";
  return "teams";
}

export function watchlistTargetPath(targetType: WatchlistTargetType, targetId: string, targetSide?: "mens" | "womens" | null): string {
  if (targetType === "coach") return "/coaches/" + targetId;
  if (targetType === "league") return "/leagues/" + targetId;
  return (targetSide === "womens" ? "/womens/" : "/teams/") + targetId;
}

export type WatchlistAlertKey =
  | "alert_reviews"
  | "alert_ratings"
  | "alert_updates"
  | "alert_trust_score"
  | "alert_roster_spots"
  | "alert_pay_warning";

export const WATCHLIST_ALERT_KEYS: ReadonlyArray<WatchlistAlertKey> = [
  "alert_reviews",
  "alert_ratings",
  "alert_updates",
  "alert_trust_score",
  "alert_roster_spots",
  "alert_pay_warning",
];

export function isWatchlistAlertKey(value: unknown): value is WatchlistAlertKey {
  return (WATCHLIST_ALERT_KEYS as ReadonlyArray<unknown>).includes(value);
}

export type WatchlistListRow = {
  id: string;
  targetType: WatchlistTargetType;
  targetId: string;
  notify: boolean;
  follow: boolean;
  muted?: boolean;
  createdAt: string;
  alerts: Record<WatchlistAlertKey, boolean>;
};

// Parses one user_watchlists row as returned by the list route. Returns null
// for rows that do not belong to the watchlist shape (unknown target type,
// missing id or target id). Alert flags default to false when absent.
export function parseWatchlistListRow(row: unknown): WatchlistListRow | null {
  if (!row || typeof row !== "object") return null;
  const value = row as Record<string, unknown>;
  if (typeof value.id !== "string" || value.id.length === 0) return null;
  if (!isWatchlistTargetType(value.target_type)) return null;
  if (typeof value.target_id !== "string" || value.target_id.length === 0) return null;
  const alerts = {} as Record<WatchlistAlertKey, boolean>;
  for (const key of WATCHLIST_ALERT_KEYS) {
    alerts[key] = value[key] === true;
  }
  return {
    id: value.id,
    targetType: value.target_type,
    targetId: value.target_id,
    notify: value.notify !== false,
    follow: value.follow === true,
    ...(typeof value.muted === "boolean" ? {muted:value.muted} : {}),
    createdAt: typeof value.created_at === "string" ? value.created_at : "",
    alerts,
  };
}
