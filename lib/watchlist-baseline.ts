export const alerts = ["alert_reviews", "alert_ratings", "alert_updates"] as const;
export type Key = "follow" | typeof alerts[number];
export type State = Record<Key | "notify", boolean>;
export const advancedAlerts = ["alert_roster_spots","alert_pay_warning"] as const;
export type AdvancedKey = typeof advancedAlerts[number] | "muted";
export type Row = State & { id: string; alert_trust_score?: boolean } & Partial<Record<AdvancedKey,boolean>>;
export type WatchKey = Key | "alert_trust_score" | AdvancedKey;
type WatchPatch = Partial<State & { alert_trust_score: boolean } & Record<AdvancedKey,boolean>>;
export function advancedWatchlistEnabled(flag:unknown) { return flag==="true"; }
export const fields = "id,follow,notify,alert_reviews,alert_ratings,alert_updates";
export const trustFields = fields + ",alert_trust_score";
export const advancedFields = trustFields + ",alert_roster_spots,alert_pay_warning,muted";
export const empty: State = Object.freeze({follow:false,notify:false,alert_reviews:false,alert_ratings:false,alert_updates:false});
export function parseRow(value: unknown, includeTrust = false, includeAdvanced = false): Row | null {
  if(value === null) return null;
  if(!value || typeof value !== "object") throw Error("Invalid watchlist");
  const r = value as Record<string, unknown>;
  if(typeof r.id !== "string" || !r.id || !["follow","notify",...alerts].every(k=>typeof r[k]==="boolean")) throw Error("Invalid watchlist");
  if((includeTrust||includeAdvanced) && typeof r.alert_trust_score !== "boolean") throw Error("Invalid Trust Score preference");
  if(includeAdvanced && ![...advancedAlerts,"muted"].every(k=>typeof r[k]==="boolean")) throw Error("Invalid advanced watchlist preferences");
  return {...(includeAdvanced ? {alert_roster_spots:r.alert_roster_spots as boolean,alert_pay_warning:r.alert_pay_warning as boolean,muted:r.muted as boolean}:{}),...(includeTrust||includeAdvanced ? {alert_trust_score:r.alert_trust_score as boolean} : {}),id:r.id,follow:r.follow as boolean,notify:r.notify as boolean,alert_reviews:r.alert_reviews as boolean,alert_ratings:r.alert_ratings as boolean,alert_updates:r.alert_updates as boolean};
}
export function patchFor(row: Row | null,key: WatchKey): WatchPatch | null {
  if(!row) return key==="follow" ? {...empty,follow:true} : null;
  if(key==="follow") return {follow:!row.follow};
  if(key==="alert_trust_score") return row.follow && typeof row.alert_trust_score==="boolean" ? {alert_trust_score:!row.alert_trust_score} : null;
  if(key==="muted"||key==="alert_roster_spots"||key==="alert_pay_warning") return row.follow&&typeof row[key]==="boolean"?{[key]:!row[key]}:null;
  if(!row.follow || !alerts.includes(key)) return null;
  const next={...row,[key]:!row[key]};
  return {[key]:next[key],notify:alerts.some(k=>next[k])};
}
export function confirmed(row: Row | null,patch: WatchPatch,old: Row | null) {
  // Confirm the entire previously selected state, not just the changed keys.
  // On a new follow, optional fields still use the database defaults.
  const expected = old ? {...old,...patch} : patch;
  return !!row && Object.entries(expected).every(([k,v])=>row[k as keyof Row]===v);
}
