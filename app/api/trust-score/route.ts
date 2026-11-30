import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { hasActiveMembershipAtLeast } from "../../../lib/membership-tier";
import { calculateTrustScoreForModel, selectTrustScoreModel, trustScoreHistoryEnabled, type TrustScoreReview } from "../../../lib/trust-score";
import { recordMonthlyTrustScoreSnapshot } from "../../../lib/server/trust-score-monthly-snapshot";
import { resolveTrustReviewVerification } from "../../../lib/server/review-trust-verification";
import { getHoopCheckEntitlements } from "../../../lib/membership-tier";

export const dynamic = "force-dynamic";

type ReviewRow = {
  id: string;
  team_id: string | null;
  coach_id: string | null;
  womens_team_id?: string | null;
  overall_rating: number | null;
  created_at: string;
  author_id: string | null;
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const entityType = url.searchParams.get("entityType");
  const singularId = url.searchParams.get("entityId");
  const requestedIds = (url.searchParams.get("entityIds") || "")
    .split(",").map(value => value.trim()).filter(Boolean);
  const ids = Array.from(new Set([...(singularId ? [singularId] : []), ...requestedIds])).slice(0, 100);

  if (!["team", "coach", "womens-team"].includes(entityType || "") || ids.length === 0 ||
      ids.some(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    return NextResponse.json({ error: "Provide a valid entity type and one or more IDs." }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: "Trust Score service is not configured." }, { status: 503 });
  }

  try {
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
    let accountType = "";
    let subscription: { plan?: string; status?: string; access_status?: string | null; current_period_end?: string | null } | null = null;
    let isAdmin = false;
    if (bearer && anonKey) {
      const authClient = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
      const { data: authData } = await authClient.auth.getUser(bearer);
      if (authData.user) {
        const db = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
        const [{ data: profile }, { data: subscriptionData }] = await Promise.all([
          db.from("profiles").select("account_type").eq("id", authData.user.id).maybeSingle(),
          db.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id", authData.user.id).maybeSingle(),
        ]);
        accountType = profile?.account_type || "";
        subscription = subscriptionData;
        const scoped = createClient(supabaseUrl, anonKey, {
          global: { headers: { Authorization: "Bearer " + bearer } },
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { data: admin } = await scoped.rpc("is_current_user_admin_or_moderator");
        isAdmin = admin === true;
      }
    }
    const entitlements = getHoopCheckEntitlements({ accountType, subscription, isAdmin });
    const tier = entitlements.tier;
    // Keep the existing player presentation token for downstream directory cards;
    // the authorization decision itself is made only by the shared resolver.
    const displayTier = entitlements.canViewTrustScore && accountType === "player" ? "player" :
      entitlements.canViewTrustScore && accountType && accountType !== "fan" ? "member" : tier;
    if (!entitlements.canViewTrustScore) {
      const hidden = { accountType, tier, locked: true, score: null, reviewCount: null, verifiedReviewCount: null, explanation: null, averageRating: null };
      const scores = Object.fromEntries(ids.map(id => [id, hidden]));
      return NextResponse.json(singularId && ids.length === 1 ? hidden : { scores, accountType }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const db = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const reviewQuery = entityType === "womens-team"
      ? db.from("womens_team_reviews").select("id,womens_team_id,overall_rating,created_at,author_id").eq("status", "approved").in("womens_team_id", ids)
      : entityType === "team"
        ? db.from("reviews").select("id,team_id,coach_id,overall_rating,created_at,author_id").eq("status", "approved").in("team_id", ids)
        : db.from("reviews").select("id,team_id,coach_id,overall_rating,created_at,author_id").eq("status", "approved").in("coach_id", ids);
    const { data: rows, error } = await reviewQuery;
    if (error) throw error;

    const reviews = (rows || []) as unknown as ReviewRow[];
    const verifiedByReview = await resolveTrustReviewVerification(db, entityType === "womens-team" ? "women" : "men", reviews);

    const model = selectTrustScoreModel(process.env.HOOPCHECK_TRUST_SCORE_MONTHLY_ENABLED);
    const now = new Date();
    const scores: Record<string, ReturnType<typeof calculateTrustScoreForModel> & { averageRating: number | null; tier: string }> = {};
    for (const id of ids) {
      const entityReviews = reviews.filter(row => (entityType === "team" ? row.team_id : entityType === "womens-team" ? row.womens_team_id : row.coach_id) === id);
      const ratings = entityReviews.map(row => Number(row.overall_rating)).filter(value => Number.isFinite(value) && value >= 1 && value <= 5);
      const averageRating = ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : null;
      const scoreReviews: TrustScoreReview[] = entityReviews.map(row => ({
        createdAt: row.created_at,
        reviewerVerified: verifiedByReview.get(row.id) === true,
      }));
      const calculated = calculateTrustScoreForModel({ averageRating, reviews: scoreReviews, now }, model);
      scores[id] = { ...calculated, averageRating, tier: displayTier };

      // Record at most one snapshot per entity per day. The shared TS utility
      // remains the only place where the score formula is calculated.
      if (trustScoreHistoryEnabled(process.env.HOOPCHECK_TRUST_SCORE_HISTORY_ACCEPTED) && singularId && calculated.score !== null && (model === "v2-utc-month" || entityType !== "womens-team")) {
        try {
          let previousScore: number | null = null;
          if (model === "v2-utc-month") {
            previousScore = await recordMonthlyTrustScoreSnapshot(db, entityType, id, calculated.score, now);
          } else {
            const today = now.toISOString().slice(0, 10);
            const { data: todaySnapshot } = await db.from("trust_score_snapshots")
              .select("id").eq("target_type", entityType).eq("target_id", id).eq("snapshot_day", today).maybeSingle();
            if (!todaySnapshot) {
              const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000).toISOString();
              const { data: previousSnapshot } = await db.from("trust_score_snapshots")
                .select("score,created_at").eq("target_type", entityType).eq("target_id", id)
                .gte("created_at", thirtyDaysAgo).lt("snapshot_day", today)
                .order("created_at", { ascending: false }).limit(1).maybeSingle();
              const { error: snapshotError } = await db.from("trust_score_snapshots").insert({
                target_type: entityType, target_id: id, score: calculated.score, snapshot_day: today,
              });
              if (!snapshotError && previousSnapshot && Math.abs(Number(previousSnapshot.score) - calculated.score) > 5) {
                previousScore = Number(previousSnapshot.score);
              }
            }
          }
          // Women\u0027s scores have v2 history, but no supported Follow/notice target yet.
          if (previousScore !== null && entityType !== "womens-team") {
            const { data: watchers } = await db.from("user_watchlists").select("user_id")
              .eq("target_type", entityType).eq("target_id", id).eq("follow", true)
              .eq("alert_trust_score", true).eq("muted", false);
            const watcherIds = Array.from(new Set((watchers || []).map(row => row.user_id)));
            if (watcherIds.length) {
              const { data: preferences } = await db.from("user_preferences").select("user_id,notifications_enabled")
                .in("user_id", watcherIds);
              const enabledIds = (preferences || []).filter(row => row.notifications_enabled).map(row => row.user_id);
              if (enabledIds.length) {
                await db.from("notifications").insert(enabledIds.map(userId => ({
                  user_id: userId, target_type: entityType, target_id: id, notification_type: "trust_score",
                  title: "Trust Score changed",
                  body: `HoopCheck Trust Score moved from ${previousScore} to ${calculated.score} in the last 30 days.`,
                })));
              }
            }
          }
        } catch {
          // Optional history or alert failure must not hide a calculated score.
          console.warn("Trust Score history unavailable.");
        }
      }
    }

    const headers = { "Cache-Control": "private, no-store" };
    if (singularId && ids.length === 1) return NextResponse.json({ ...scores[singularId], accountType }, { headers });
    return NextResponse.json({ scores, accountType }, { headers });
  } catch (error) {
    console.error("Trust Score calculation failed", error);
    return NextResponse.json({ error: "Trust Score could not be calculated right now." }, { status: 500 });
  }
}
