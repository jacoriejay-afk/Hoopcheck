// This selector grants no access. The gateway independently verifies Auth,
// the designated account, a live lease and Sandbox membership.
const REVIEW_MODE_KEY = "hoopcheck.review.launch.v1";
const REVIEW_MODE_VALUE = "review-v1";
function isReviewLaunchUrl(value) {
  return value === "hoopcheck://app-review" || value === "hoopcheck://app-review/";
}
function selectReviewLaunch(url, stored) {
  if (stored !== null && stored !== undefined && stored !== REVIEW_MODE_VALUE)
    throw Error("Review launch setting is unavailable.");
  return isReviewLaunchUrl(url) || stored === REVIEW_MODE_VALUE ? "review" : "ordinary";
}
module.exports = { REVIEW_MODE_KEY, REVIEW_MODE_VALUE, isReviewLaunchUrl, selectReviewLaunch };
