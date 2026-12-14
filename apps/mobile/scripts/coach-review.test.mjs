import assert from "node:assert/strict";
import {test} from "node:test";
import {buildCoachReviewPayload, coachReviewErrorMessage, validateCoachReviewDraft} from "../src/native/coachReview.ts";

const COACH = "123e4567-e89b-42d3-a456-426614174000";
const good = {
  ratings: {overall_rating: 5, communication_rating: 4, professionalism_rating: 5, development_rating: 4, payment_rating: 3},
  title: "Demanding but fair",
  body: "Trained with this coach for a full season; communication was direct and pay was on time.",
  anonymous: true,
};

test("valid draft passes validation", () => {
  assert.equal(validateCoachReviewDraft(good), null);
});

test("every rating must be an integer 1-5", () => {
  for (const bad of [0, 6, 2.5, Number.NaN]) {
    assert.match(validateCoachReviewDraft({...good, ratings: {...good.ratings, overall_rating: bad}}) ?? "", /1–5 rating/);
  }
});

test("body bounds mirror the web flow (20-5000 chars)", () => {
  assert.match(validateCoachReviewDraft({...good, body: "too short"}) ?? "", /20 and 5,000/);
  assert.match(validateCoachReviewDraft({...good, body: "x".repeat(5001)}) ?? "", /20 and 5,000/);
  assert.equal(validateCoachReviewDraft({...good, body: "x".repeat(20)}), null);
});

test("title is optional but bounded (3-120 chars when present)", () => {
  assert.equal(validateCoachReviewDraft({...good, title: ""}), null);
  assert.match(validateCoachReviewDraft({...good, title: "ab"}) ?? "", /at least 3/);
  assert.match(validateCoachReviewDraft({...good, title: "x".repeat(121)}) ?? "", /120 characters or fewer/);
});

test("payload targets exactly the coach, carries no season, nulls a blank title", () => {
  const payload = buildCoachReviewPayload(COACH, {...good, title: "  "});
  assert.equal(payload.coach_id, COACH);
  assert.equal(payload.title, null);
  assert.equal(payload.body, good.body);
  assert.equal(payload.is_anonymous, true);
  assert.equal(payload.overall_rating, 5);
  assert.equal(payload.payment_rating, 3);
  assert.ok(!("player_season" in payload), "coach payload must not carry player_season");
  assert.ok(!("team_id" in payload) && !("league_id" in payload), "exactly one review target");
});

test("payload builder rejects a non-UUID coach id and an invalid draft", () => {
  assert.throws(() => buildCoachReviewPayload("not-a-uuid", good), /Invalid coach/);
  assert.throws(() => buildCoachReviewPayload(COACH, {...good, body: "short"}), /20 and 5,000/);
});

test("error mapping matches the web flow messages", () => {
  assert.match(coachReviewErrorMessage(409, undefined), /already submitted/);
  assert.match(coachReviewErrorMessage(400, "You have already reviewed this coach"), /already submitted/);
  assert.match(coachReviewErrorMessage(403, undefined), /membership is required/);
  assert.equal(coachReviewErrorMessage(403, "Server says no"), "Server says no");
  assert.equal(coachReviewErrorMessage(500, undefined), "Your review could not be submitted. Please try again.");
});
