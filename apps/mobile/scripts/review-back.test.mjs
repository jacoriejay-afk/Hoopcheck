import assert from "node:assert/strict";
import test from "node:test";
import { leaveReview, reviewBackDestination } from "../src/native/reviewBack.ts";

const id = "11111111-1111-4111-8111-111111111111";

test("native history wins; no fallback call or lost originating route", () => {
  const calls = [];
  leaveReview({ canGoBack: () => true, back: () => calls.push("back"), replace: value => calls.push(value) }, "teams/[id]/review", { id });
  assert.deepEqual(calls, ["back"]);
});

test("cold team review returns to the proper directory and source entity review tab", () => {
  const calls = [];
  leaveReview({ canGoBack: () => false, back: () => calls.push("back"), replace: value => calls.push(value) }, "teams/[id]/review", { id, directory: "womens-team" });
  assert.deepEqual(calls, [{ pathname: "/womens/[id]", params: { id, tab: "reviews" } }]);
  assert.deepEqual(reviewBackDestination("teams/[id]/review", { id }), { pathname: "/teams/[id]", params: { id, tab: "reviews" } });
});

test("coach and league review fallbacks return to the exact source entity", () => {
  assert.deepEqual(reviewBackDestination("coaches/[id]/review", { id }), { pathname: "/coaches/[id]", params: { id } });
  assert.deepEqual(reviewBackDestination("leagues/[id]/review", { id }), { pathname: "/leagues/[id]", params: { id } });
});

test("invalid or ambiguous IDs never enter the replacement path, and unrelated routes are untouched", () => {
  assert.equal(reviewBackDestination("teams/[id]/review", { id: [id, id], directory: "womens-team" }), "/womens");
  assert.equal(reviewBackDestination("coaches/[id]/review", { id: "../account" }), "/coaches");
  assert.equal(reviewBackDestination("leagues/[id]/review"), "/leagues");
  assert.equal(reviewBackDestination("account/edit", { id }), null);
});
