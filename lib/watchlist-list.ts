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

const watchlistUuid=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export const watchlistBaseAlerts = ["alert_reviews","alert_ratings","alert_updates"] as const;
export const watchlistAdvancedAlerts = ["alert_roster_spots","alert_pay_warning"] as const;
export type WatchlistSchema = "base" | "trust" | "advanced";
export function watchlistSupportedAlerts(schema:WatchlistSchema,target:WatchlistTargetType,advanced:boolean):WatchlistAlertKey[]{
  return [...watchlistBaseAlerts,...(schema!=="base"&&target!=="league"?["alert_trust_score" as const]:[]),...(schema==="advanced"&&target==="team"&&advanced?watchlistAdvancedAlerts:[])];
}
export function parseOwnedWatchlistListRow(row:unknown,owner:string,schema:WatchlistSchema,advanced:boolean){
  if(!row||typeof row!=="object"||Array.isArray(row))return null;
  const r=row as Record<string,unknown>;
  if(!watchlistUuid(owner)||r.user_id!==owner||!watchlistUuid(r.id)||!watchlistUuid(r.target_id)||!isWatchlistTargetType(r.target_type)||
     typeof r.created_at!=="string"||!Number.isFinite(Date.parse(r.created_at))||
     !["notify","follow",...watchlistBaseAlerts].every(k=>typeof r[k]==="boolean")||
     (schema!=="base"&&typeof r.alert_trust_score!=="boolean")||
     (schema==="advanced"&&![...watchlistAdvancedAlerts,"muted"].every(k=>typeof r[k]==="boolean")))return null;
  const entry=parseWatchlistListRow(r);
  if(!entry)return null;
  return {...entry, supportedAlerts:watchlistSupportedAlerts(schema,entry.targetType,advanced)};
}
// Match the existing web preference behavior: only baseline alert changes
// recompute aggregate notify. Advanced options and mute remain independent.
export function watchlistPreferencePatch(row:Record<string,unknown>,key:string,value:boolean,supported:readonly WatchlistAlertKey[],allowMute:boolean):Record<string,boolean>|null{
  if(key==="follow"||key==="notify")return {[key]:value};
  if(row.follow!==true)return null;
  if(key==="muted")return allowMute?{muted:value}:null;
  if(!isWatchlistAlertKey(key)||!supported.includes(key))return null;
  if((watchlistBaseAlerts as readonly string[]).includes(key))return {[key]:value,notify:watchlistBaseAlerts.some(k=>k===key?value:row[k]===true)};
  return {[key]:value};
}
export function confirmedOwnedWatchlistMutation(previous:Record<string,unknown>,next:unknown,patch:Record<string,boolean>,schema:WatchlistSchema){
  if(!next||typeof next!=="object"||Array.isArray(next))return false;
  const r=next as Record<string,unknown>;
  const fields=["id","user_id","target_type","target_id","created_at","notify","follow",...watchlistBaseAlerts,
    ...(schema!=="base"?["alert_trust_score"]:[]),...(schema==="advanced"?["muted",...watchlistAdvancedAlerts]:[])];
  return fields.every(k=>r[k]===(Object.hasOwn(patch,k)?patch[k]:previous[k]));
}
