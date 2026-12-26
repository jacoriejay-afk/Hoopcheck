const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type OwnProfileReview = { id: string; status: string; title: string | null; body: string; overall_rating: number; created_at: string; coach_id: string | null; team_id: string | null; league_id: string | null };

/** Strict page validation mirroring lib/own-review-reads: the
 * get_own_reviews_page RPC is owner-scoped, and any malformed page fails
 * closed instead of rendering. */
export function projectOwnReviewsPage(raw: unknown, owner: string, after: string | null): OwnProfileReview[] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const page = raw as Record<string, unknown>;
  if (page.owner_id !== owner || !Array.isArray(page.rows) || page.rows.length > 100) return null;
  const rows: OwnProfileReview[] = [];
  for (const item of page.rows) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    const target = (value: unknown): string | null | undefined => value === null ? null : typeof value === "string" && uuid.test(value) ? value : undefined;
    const coach = target(row.coach_id), team = target(row.team_id), league = target(row.league_id);
    if (typeof row.id !== "string" || !uuid.test(row.id) || (after !== null && row.id <= after) ||
      typeof row.created_at !== "string" || !Number.isFinite(Date.parse(row.created_at)) ||
      typeof row.status !== "string" || typeof row.body !== "string" ||
      typeof row.overall_rating !== "number" || !Number.isFinite(row.overall_rating) ||
      (row.title !== null && typeof row.title !== "string") ||
      coach === undefined || team === undefined || league === undefined) return null;
    rows.push({ id: row.id, status: row.status, title: row.title, body: row.body, overall_rating: row.overall_rating, created_at: row.created_at, coach_id: coach, team_id: team, league_id: league });
  }
  return rows;
}
