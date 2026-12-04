import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { calculateTrustScoreForModel, selectTrustScoreModel, trustScoreHistoryEnabled } from "../../../../../lib/trust-score";
import { recordMonthlyTrustScoreSnapshot } from "../../../../../lib/server/trust-score-monthly-snapshot";
import { recordLegacyTrustScoreSnapshot } from "../../../../../lib/server/trust-score-legacy-snapshot";
import { resolveTrustReviewVerification, readCompleteTrustReviews } from "../../../../../lib/server/review-trust-verification";
import { authorizeModeratorRequest } from "../../../../../lib/server/review-moderation";

const reviewStatuses = [
  "approved",
  "rejected",
  "flagged",
  "removed",
] as const;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function notifyTrustScoreMovement(teamId: string) {
  if (!trustScoreHistoryEnabled(process.env.HOOPCHECK_TRUST_SCORE_HISTORY_ACCEPTED)) return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return;

  const db = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const rows = await readCompleteTrustReviews((after,limit)=>{
    let query=db.from("reviews").select("id,overall_rating,created_at,author_id")
      .eq("team_id",teamId).eq("status","approved").order("id",{ascending:true}).limit(limit);
    if(after!==null)query=query.gt("id",after);
    return query;
  });
  const verified = await resolveTrustReviewVerification(db, "men", rows);

  const ratings = rows.map(row => Number(row.overall_rating)).filter(value => Number.isFinite(value) && value >= 1 && value <= 5);
  const averageRating = ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : null;
  const now = new Date();
  const model = selectTrustScoreModel(process.env.HOOPCHECK_TRUST_SCORE_MONTHLY_ENABLED);
  const result = calculateTrustScoreForModel({
    averageRating,
    reviews: rows.map(row => ({ createdAt: row.created_at, reviewerVerified: verified.get(row.id) === true })),
    now,
  }, model);
  if (result.score === null) return;

  let previousScore: number | null = null;
  if (model === "v2-utc-month") {
    previousScore = await recordMonthlyTrustScoreSnapshot(db, "team", teamId, result.score, now);
  } else {
    previousScore = await recordLegacyTrustScoreSnapshot(db, "team", teamId, result.score, now);
  }
  if (previousScore === null) return;

  const { data: watchers, error: watcherError } = await db.from("user_watchlists")
    .select("user_id").eq("target_type", "team").eq("target_id", teamId)
    .eq("follow", true).eq("alert_trust_score", true).eq("muted", false);
  if (watcherError) throw watcherError;
  const watcherIds = Array.from(new Set((watchers || []).map(row => row.user_id).filter(Boolean)));
  if (!watcherIds.length) return;
  const { data: preferences, error: preferenceError } = await db.from("user_preferences")
    .select("user_id,notifications_enabled").in("user_id", watcherIds);
  if (preferenceError) throw preferenceError;
  const recipients = (preferences || []).filter(row => row.notifications_enabled).map(row => row.user_id);
  if (!recipients.length) return;

  const direction = result.score > previousScore ? "rose" : "fell";
  const { error: notificationError } = await db.from("notifications").insert(recipients.map(user_id => ({
    user_id, target_type: "team", target_id: teamId, notification_type: "trust_score",
    title: "Trust Score changed by more than 5 points",
    body: `The team Trust Score ${direction} from ${previousScore} to ${result.score} in the last 30 days.`,
  })));
  if (notificationError) throw notificationError;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ reviewId: string }> }
) {
  const auth = await authorizeModeratorRequest(request);
  if (!auth.ok) return auth.response;

  const { reviewId } = await params;
  if (!uuidPattern.test(reviewId)) {
    return NextResponse.json(
      { error: "Invalid review ID." },
      { status: 400 }
    );
  }

  let body: { status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  if (
    typeof body?.status !== "string" ||
    !reviewStatuses.includes(
      body.status as (typeof reviewStatuses)[number]
    )
  ) {
    return NextResponse.json(
      { error: "Invalid review status." },
      { status: 400 }
    );
  }

  const { data: existingReview, error: existingError } = await auth.supabase.from("reviews")
    .select("id, status, team_id")
    .eq("id", reviewId)
    .maybeSingle();

  if (existingError) {
    console.error("Error loading review before moderation:", existingError);
    return NextResponse.json({ error: "Unable to load review." }, { status: 500 });
  }

  if (!existingReview) {
    return NextResponse.json({ error: "Review not found." }, { status: 404 });
  }

  const { data, error } = await auth.supabase
    .from("reviews")
    .update({
      status: body.status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", reviewId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Error updating review status:", error);
    return NextResponse.json(
      { error: "Unable to update review status." },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Review not found." },
      { status: 404 }
    );
  }

  const { error: auditError } = await auth.supabase
    .from("review_moderation_events")
    .insert({
      review_id: reviewId,
      actor_id: auth.user.id,
      entity_type: "review",
      from_status: existingReview.status,
      to_status: body.status,
    });

  if (auditError) {
    console.error("Error recording review moderation event:", auditError);
    return NextResponse.json(
      { error: "Review updated, but the moderation audit could not be recorded." },
      { status: 500 }
    );
  }

  if (body.status === "approved" && existingReview.status !== "approved" && existingReview.team_id) {
    try {
      await notifyTrustScoreMovement(existingReview.team_id);
    } catch (trustError) {
      // A missing optional migration must not block review moderation.
      console.error("Trust Score alert could not be evaluated:", trustError);
    }
  }

  return NextResponse.json({ success: true });
}
