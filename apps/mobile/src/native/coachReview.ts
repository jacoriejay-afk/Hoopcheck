/**
 * BD-5 — native coach review submission contract.
 *
 * Mirrors the web coach review flow (app/coaches/[id]/review/page.tsx):
 * POST /api/reviews with exactly one target (coach_id) and the five
 * rating fields. Coach reviews carry NO player_season (the web flow
 * does not send one and /api/reviews does not require one for a coach
 * target). Eligibility (membership + affiliation) is enforced by the
 * server; the client gates entry on /api/review-access canWrite and
 * validates shape only.
 */
export const COACH_REVIEW_RATING_FIELDS = [
  { key: "overall_rating", label: "Overall experience" },
  { key: "communication_rating", label: "Communication" },
  { key: "professionalism_rating", label: "Professionalism" },
  { key: "development_rating", label: "Player development" },
  { key: "payment_rating", label: "Payment reliability" },
] as const;

export type CoachReviewRatings = Record<(typeof COACH_REVIEW_RATING_FIELDS)[number]["key"], number>;

export type CoachReviewDraft = {
  ratings: CoachReviewRatings;
  title: string;
  body: string;
  anonymous: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns a user-facing validation error, or null when the draft is submittable. */
export function validateCoachReviewDraft(draft: CoachReviewDraft): string | null {
  for (const field of COACH_REVIEW_RATING_FIELDS) {
    const value = draft.ratings[field.key];
    if (!Number.isInteger(value) || value < 1 || value > 5) return "Please choose a 1–5 rating for every category.";
  }
  const body = draft.body.trim();
  if (Array.from(body).length < 20 || body.length > 5000) return "Your review must be between 20 and 5,000 characters.";
  const title = draft.title.trim();
  if (title && Array.from(title).length < 3) return "The title must be at least 3 characters.";
  if (title.length > 120) return "The title must be 120 characters or fewer.";
  return null;
}

/** Builds the exact /api/reviews payload for a coach target (no season, title null when blank). */
export function buildCoachReviewPayload(coachId: string, draft: CoachReviewDraft): Record<string, unknown> {
  if (!UUID.test(coachId)) throw new Error("Invalid coach.");
  const error = validateCoachReviewDraft(draft);
  if (error) throw new Error(error);
  const title = draft.title.trim();
  return {
    coach_id: coachId,
    overall_rating: draft.ratings.overall_rating,
    communication_rating: draft.ratings.communication_rating,
    professionalism_rating: draft.ratings.professionalism_rating,
    development_rating: draft.ratings.development_rating,
    payment_rating: draft.ratings.payment_rating,
    title: title ? title : null,
    body: draft.body.trim(),
    is_anonymous: draft.anonymous === true,
  };
}

/** Maps a failed /api/reviews response to the message the web flow shows. */
export function coachReviewErrorMessage(status: number, serverError: string | undefined): string {
  if (status === 409 || (serverError ?? "").includes("already")) return "You have already submitted a review for this coach.";
  if (status === 401 || status === 403) return serverError || "An active HoopCheck membership is required to submit a review.";
  return serverError || "Your review could not be submitted. Please try again.";
}
