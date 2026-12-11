/** Default-off, explicitly dated historical repair. No rights or quota are granted here. */
export function selectHistoricalReconciliationDay(value: string, dates: string | undefined, expiry: string | undefined, now = new Date()) {
  const parse = (s: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN;
    const n = Date.parse(s + "T00:00:00Z");
    return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s ? n : NaN;
  };
  if (!dates || !expiry || !Number.isFinite(now.getTime()) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(expiry)) return null;
  const expires = Date.parse(expiry);
  if (!Number.isFinite(expires) || new Date(expires).toISOString() !== expiry.replace("Z", ".000Z") || expires <= now.getTime() || expires - now.getTime() > 86400000) return null;
  const approved = dates.split(",");
  if (approved.length > 4 || new Set(approved).size !== approved.length || !approved.includes(value)) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Baku",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const get = (key:string) => Number(parts.find(p => p.type === key)?.value);
  const today = Date.UTC(get("year"),get("month")-1,get("day"));
  const offset = (s:string) => (parse(s)-today)/86400000;
  if (approved.some(s => !Number.isInteger(offset(s)) || offset(s) < -30 || offset(s) > -8)) return null;
  return {date:value,dayOffset:offset(value)};
}

type Game = { provider_game_id: string; provider_league_id: number | null; team_id: string; opponent_team_id: string | null; scheduled_at: string; status: string; home_score: number | null; away_score: number | null; score_updated_at: string | null; ends_at: string | null };
/** Only correct a matching existing live row from an explicit provider final with valid scores. */
export function historicalFinalPatch(old: Game, next: Game, now: Date) {
  const tip = Date.parse(old.scheduled_at), receipt = Date.parse(next.score_updated_at ?? "");
  const prior = old.score_updated_at === null ? -Infinity : Date.parse(old.score_updated_at);
  const score = (n: number | null) => n !== null && Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
  if (old.status !== "live" || next.status !== "final" || old.provider_game_id !== next.provider_game_id ||
      old.provider_league_id === null || old.provider_league_id !== next.provider_league_id || old.team_id !== next.team_id ||
      !old.opponent_team_id || old.opponent_team_id !== next.opponent_team_id || old.team_id === old.opponent_team_id ||
      !Number.isFinite(tip) || tip !== Date.parse(next.scheduled_at) || now.getTime()-tip < 4*3600000 ||
      !Number.isFinite(now.getTime()) || !Number.isFinite(receipt) || receipt > now.getTime() || !(receipt > prior) ||
      old.ends_at !== null || !score(next.home_score) || !score(next.away_score)) return null;
  // Never infer an end time, change identities, or reopen historical chat.
  return {status:"final",home_score:next.home_score,away_score:next.away_score,score_updated_at:next.score_updated_at,period_label:null};
}
