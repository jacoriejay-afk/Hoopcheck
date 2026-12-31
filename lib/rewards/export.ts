import { MILESTONES, STYLES } from "./volume01.ts";

// The rewards export is a separate, owner-only copy. It never includes
// source posts, other accounts, or the account identifier.
const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const keys = (v: Record<string, unknown>, expected: string[]) =>
  Object.keys(v).length === expected.length && expected.every(k => Object.hasOwn(v, k));
const day = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const timestamp = (v: unknown) =>
  typeof v === "string" && v.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
const badge = (v: unknown) => MILESTONES.some(m => m.id === v);
const style = (v: unknown) => STYLES.some(s => s.id === v);
const reward = (v: unknown) => badge(v) || style(v) || v === "protection";
const kinds = ["checkin", "profile", "feed", "story", "reel", "arena", "weekly", "milestone", "redeem"];

export function parseRewardsExport(v: unknown) {
  if (!record(v) || !keys(v, ["days", "ledger", "unlocks", "preferences", "protection"]) ||
      !Array.isArray(v.days) || v.days.length > 90 ||
      !Array.isArray(v.ledger) || v.ledger.length > 1000 ||
      !Array.isArray(v.unlocks) || v.unlocks.length > 10 ||
      !(v.protection === null || day(v.protection))) return null;
  if (!v.days.every(d => record(d) && keys(d, ["day", "protected"]) &&
      day(d.day) && typeof d.protected === "boolean")) return null;
  if (!v.ledger.every(l => record(l) && keys(l, ["kind", "source_key", "points", "created_at"]) &&
      typeof l.kind === "string" && kinds.includes(l.kind) &&
      typeof l.source_key === "string" && /^[a-z0-9-]{1,80}$/.test(l.source_key) &&
      typeof l.points === "number" && Number.isSafeInteger(l.points) &&
      (l.kind === "redeem" ? l.points >= -1000 && l.points < 0 : l.points > 0 && l.points <= 500) &&
      timestamp(l.created_at))) return null;
  if (!v.unlocks.every(u => record(u) && keys(u, ["reward_id", "earned_at"]) &&
      reward(u.reward_id) && timestamp(u.earned_at))) return null;
  if (v.preferences !== null && (!record(v.preferences) ||
      !keys(v.preferences, ["badge", "style", "rank_opt_in"]) ||
      !(v.preferences.badge === null || badge(v.preferences.badge)) ||
      !(v.preferences.style === null || style(v.preferences.style)) ||
      typeof v.preferences.rank_opt_in !== "boolean")) return null;
  return v;
}

export function rewardsExportDocument(data: unknown) {
  const parsed = parseRewardsExport(data);
  if (!parsed) throw Error("Rewards export unavailable.");
  return { format: 1, scope: "volume01_rewards_only", rewards: parsed };
}
