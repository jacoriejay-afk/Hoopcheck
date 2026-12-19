export type ReviewSummaryRow = Record<string, unknown>;

const RATING_FIELDS = [
  "overall_rating",
  "communication_rating",
  "professionalism_rating",
  "development_rating",
  "payment_rating",
  "pay_on_time_rating",
  "housing_rating",
  "medical_support_rating",
  "coaching_quality_rating",
  "facilities_rating",
  "playing_time_honesty_rating",
] as const;

const MIN_RATED_REVIEWS = 5;

function average(rows: ReviewSummaryRow[], field: string, minimum: number): number | null {
  const values = rows
    .map(row => Number(row[field]))
    .filter(value => Number.isFinite(value) && value >= 1 && value <= 5);
  if (values.length < minimum) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 100) / 100;
}

/** Headline and category ratings derive from approved rows supplied by the caller.
 * PAYIDX-1: each aggregate requires five valid approved ratings for that field.
 */
export function calculateReviewSummary(rows: ReviewSummaryRow[], includeCategories = true) {
  const summary: Record<string, number | null> = {
    overall_rating: average(rows, "overall_rating", MIN_RATED_REVIEWS),
    review_count: rows.length,
  };
  if (includeCategories) {
    for (const field of RATING_FIELDS.slice(1)) summary[field] = average(rows, field, MIN_RATED_REVIEWS);
  }
  return summary as {
    overall_rating: number | null;
    review_count: number;
    communication_rating?: number | null;
    professionalism_rating?: number | null;
    development_rating?: number | null;
    payment_rating?: number | null;
    pay_on_time_rating?: number | null;
    housing_rating?: number | null;
    medical_support_rating?: number | null;
    coaching_quality_rating?: number | null;
    facilities_rating?: number | null;
    playing_time_honesty_rating?: number | null;
  };
}
