import type { SupabaseClient } from "@supabase/supabase-js";

/** Shared v1 snapshot writer. Both callers compare to the most recent earlier
 * UTC daily snapshot in the 30-day window, and only the winning insert alerts. */
export async function recordLegacyTrustScoreSnapshot(
  db: SupabaseClient, targetType: string | null, targetId: string, score: number, now: Date,
): Promise<number | null> {
  if (!["team","coach"].includes(targetType || "") ||
      !Number.isInteger(score) || score < 0 || score > 100 || !Number.isFinite(now.getTime())) {
    throw Error("Invalid Trust Score snapshot.");
  }
  const today = now.toISOString().slice(0,10);
  const cutoff = new Date(now.getTime()-30*86400000).toISOString().slice(0,10);
  const table = "trust_score_snapshots";
  const {data:baseline,error:baselineError}=await db.from(table)
    .select("score,snapshot_day").eq("target_type",targetType).eq("target_id",targetId)
    .gte("snapshot_day",cutoff).lt("snapshot_day",today)
    .order("snapshot_day",{ascending:false}).limit(1).maybeSingle();
  if(baselineError)throw Error("Trust Score baseline unavailable.");
  if(baseline&&(!Number.isInteger(baseline.score)||baseline.score<0||baseline.score>100||
    typeof baseline.snapshot_day!=="string"||baseline.snapshot_day<cutoff||baseline.snapshot_day>=today)){
    throw Error("Invalid Trust Score baseline.");
  }
  const {data:inserted,error:insertError}=await db.from(table)
    .upsert({target_type:targetType,target_id:targetId,score,snapshot_day:today},
      {onConflict:"target_type,target_id,snapshot_day",ignoreDuplicates:true})
    .select("snapshot_day").maybeSingle();
  if(insertError)throw Error("Trust Score snapshot unavailable.");
  if(inserted&&inserted.snapshot_day!==today)throw Error("Invalid Trust Score snapshot response.");
  return inserted&&baseline&&Math.abs(score-baseline.score)>5?baseline.score:null;
}
