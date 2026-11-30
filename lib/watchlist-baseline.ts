export const alerts = ["alert_reviews", "alert_ratings", "alert_updates"] as const;
export type Key = "follow" | typeof alerts[number];
export type State = Record<Key | "notify", boolean>;
export type Row = State & { id: string };
export const fields = "id,follow,notify,alert_reviews,alert_ratings,alert_updates";
export const empty: State = Object.freeze({follow:false,notify:false,alert_reviews:false,alert_ratings:false,alert_updates:false});
export function parseRow(value: unknown): Row | null {
  if(value === null) return null;
  if(!value || typeof value !== "object") throw Error("Invalid watchlist");
  const r = value as Record<string, unknown>;
  if(typeof r.id !== "string" || !r.id || !["follow","notify",...alerts].every(k=>typeof r[k]==="boolean")) throw Error("Invalid watchlist");
  return {id:r.id,follow:r.follow as boolean,notify:r.notify as boolean,alert_reviews:r.alert_reviews as boolean,alert_ratings:r.alert_ratings as boolean,alert_updates:r.alert_updates as boolean};
}
export function patchFor(row: Row | null,key: Key): Partial<State> | null {
  if(!row) return key==="follow" ? {...empty,follow:true} : null;
  if(key==="follow") return {follow:!row.follow};
  if(!row.follow || !alerts.includes(key)) return null;
  const next={...row,[key]:!row[key]};
  return {[key]:next[key],notify:alerts.some(k=>next[k])};
}
export function confirmed(row: Row | null,patch: Partial<State>,old: Row | null) {
  return !!row && (!old || old.id===row.id) && Object.entries(patch).every(([k,v])=>row[k as keyof State]===v);
}
