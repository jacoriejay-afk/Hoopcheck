// A provider's completed job can still report skipped or failed visual scans.
const score = value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
const timestamp = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
const under = value => score(value?.sexual) && score(value?.violence) && value.sexual <= 0.3 && value.violence <= 0.4;

export function classifyReviewedVideoScan(job) {
 if (["pending", "running", "processing"].includes(job?.status)) return "pending";
 if (job?.status !== "completed") return "hold";
 const out = job.outputs;
 if (out?.exceeds_threshold === true) return "flagged";
 if (out?.exceeds_threshold !== false || out.thumbnail_moderation?.status !== "completed" ||
     !under(out.max_scores) || !Array.isArray(out.thumbnail_scores) ||
     out.thumbnail_scores.length < 1 || out.thumbnail_scores.length > 13 ||
     !out.thumbnail_scores.every(frame => timestamp(frame?.time) && under(frame))) return "hold";
 const speech = out.transcript_moderation?.status;
 if (speech === "completed") {
   if (!Array.isArray(out.transcript_scores) || out.transcript_scores.length < 1 ||
       !out.transcript_scores.every(window => timestamp(window?.start_time) && timestamp(window?.end_time) &&
         window.end_time > window.start_time && under(window))) return "hold";
 } else if (speech !== "skipped" || !["no_ready_text_track", "no_cues"].includes(out.transcript_moderation?.skip_reason) ||
     !Array.isArray(out.transcript_scores) || out.transcript_scores.length !== 0) return "hold";
 return speech === "completed" ? "visual_and_transcript" : "visual_only";
}
