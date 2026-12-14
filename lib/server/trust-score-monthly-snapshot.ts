import type { SupabaseClient } from "@supabase/supabase-js";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function canonicalUtcDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}


// v2 uses its own history, never legacy snapshots. No author IDs, raw review
// dates or review IDs are written. The first successful snapshot is a baseline.
export async function recordMonthlyTrustScoreSnapshot(
  db: SupabaseClient, targetType: string | null, targetId: string, score: number, now: Date,
): Promise<number | null> {
  if (!["team", "coach", "womens-team"].includes(targetType || "") ||
      typeof targetId !== "string" || !uuid.test(targetId) || !Number.isInteger(score) || score < 0 || score > 100 || !Number.isFinite(now.getTime())) {
    throw Error("Invalid monthly Trust Score snapshot.");
  }
  const today = now.toISOString().slice(0, 10);
  const cutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const table = "trust_score_monthly_snapshots";
  const { data: baseline, error: baselineError } = await db.from(table)
    .select("score,snapshot_day,model_version").eq("target_type", targetType).eq("target_id", targetId)
    .gte("snapshot_day", cutoff).lt("snapshot_day", today)
    .order("snapshot_day", { ascending: false }).limit(1).maybeSingle();
  if (baselineError) throw Error("Monthly Trust Score baseline unavailable.");
  if (baseline !== null && (!baseline || typeof baseline !== "object" || Array.isArray(baseline) || baseline.model_version !== "v2-utc-month" ||
      !Number.isInteger(baseline.score) || baseline.score < 0 || baseline.score > 100 ||
      !canonicalUtcDay(baseline.snapshot_day) || baseline.snapshot_day < cutoff || baseline.snapshot_day >= today)) {
    throw Error("Invalid monthly Trust Score baseline.");
  }
  const { data: inserted, error: insertError } = await db.from(table).upsert({
    target_type: targetType, target_id: targetId, score, snapshot_day: today, model_version: "v2-utc-month",
  }, { onConflict: "target_type,target_id,snapshot_day", ignoreDuplicates: true })
    .select("snapshot_day").maybeSingle();
  if (insertError) throw Error("Monthly Trust Score snapshot unavailable.");
  if (inserted !== null && (!inserted || typeof inserted !== "object" || Array.isArray(inserted) || inserted.snapshot_day !== today)) throw Error("Invalid monthly Trust Score snapshot response.");
  return inserted && baseline && Math.abs(score - baseline.score) > 5 ? baseline.score : null;
}
