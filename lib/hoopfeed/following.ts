const FOLLOW_PAGE = 200;
const MAX_PAGES = 10;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type FollowKey = { target_type: "fan" | "player" | "account"; target_id: string };

/** Read a bounded, complete snapshot, or report failure rather than rendering a partial feed. */
export async function readHoopFeedFollowing(
  page: (after: FollowKey | null, limit: number) => Promise<unknown>,
  signal: AbortSignal,
  allowAccounts=false,
): Promise<string[]> {
  const ids = new Set<string>();
  let after: FollowKey | null = null;
  let previous = "";
  for (let index = 0; index <= MAX_PAGES; index++) {
    const limit = index === MAX_PAGES ? 1 : FOLLOW_PAGE;
    if (signal.aborted) throw new Error("Following request expired");
    const rows = await page(after, limit);
    if (signal.aborted || !Array.isArray(rows) || rows.length > limit || (index === MAX_PAGES && rows.length > 0)) {
      throw new Error("Following could not be verified");
    }
    for (const row of rows) {
      if (!row || (row.target_type !== "fan" && row.target_type !== "player" && (!allowAccounts || row.target_type!=="account")) || typeof row.target_id !== "string" || !uuid.test(row.target_id)) {
        throw new Error("Following could not be verified");
      }
      const key = row.target_type + ":" + row.target_id;
      if (key <= previous) throw new Error("Following could not be verified");
      ids.add(row.target_id);
      after = { target_type: row.target_type, target_id: row.target_id };
      previous = key;
    }
    if (rows.length < limit) return [...ids];
  }
  throw new Error("Following could not be verified");
}

const formatters = new Map<string, Intl.RelativeTimeFormat>();

/** A single minute-level clock powers all visible feed ages, without fetching any posts again. */
export function hoopFeedAge(date: string, now: number, language: string): string {
  const then = Date.parse(date);
  if (!Number.isFinite(then) || !Number.isFinite(now) || now <= 0) return "";
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  let formatter = formatters.get(language);
  if (!formatter) {
    try { formatter = new Intl.RelativeTimeFormat(language, { style: "long", numeric: "auto" }); }
    catch { formatter = new Intl.RelativeTimeFormat("en", { style: "long", numeric: "auto" }); }
    formatters.set(language, formatter);
  }
  if (minutes < 60) return formatter.format(-minutes, "minute");
  if (minutes < 1440) return formatter.format(-Math.floor(minutes / 60), "hour");
  return formatter.format(-Math.floor(minutes / 1440), "day");
}
