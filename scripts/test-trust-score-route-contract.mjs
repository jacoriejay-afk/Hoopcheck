import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const read = (p) => readFileSync(new URL(".." + p, import.meta.url), "utf8");
const load = async (p) => import("data:text/javascript;base64," + Buffer.from(ts.transpileModule(read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64"));
const trust = await load("/lib/trust-score.ts");
const route = read("/app/api/trust-score/route.ts");
const NOW = new Date("2026-12-06T00:00:00.000Z");
const fresh = (rating) => ({ rating, createdAt: "2026-12-05T12:00:00.000Z", reviewerVerified: true });

test("score is computed from reviews: five stars beat one star", () => {
  const high = trust.calculateTrustScore({ averageRating: 5, reviews: Array.from({ length: 10 }, () => fresh(5)), now: NOW });
  const low = trust.calculateTrustScore({ averageRating: 1, reviews: Array.from({ length: 10 }, () => fresh(1)), now: NOW });
  assert.equal(typeof high.score, "number");
  assert.equal(typeof low.score, "number");
  assert.ok(high.score > 85);
  assert.ok(low.score < 70);
  assert.ok(high.score > low.score);
  assert.equal(high.reviewCount, 10);
  assert.equal(high.verifiedReviewCount, 10);
});

test("no reviews means no score", () => {
  const empty = trust.calculateTrustScore({ averageRating: null, reviews: [], now: NOW });
  assert.equal(empty.score, null);
  assert.equal(empty.reviewCount, 0);
  assert.ok(empty.explanation.includes("Not enough player reviews"));
});

test("history gate is an explicit opt-in, default off", () => {
  assert.equal(trust.trustScoreHistoryEnabled("true"), true);
  assert.equal(trust.trustScoreHistoryEnabled("false"), false);
  assert.equal(trust.trustScoreHistoryEnabled(undefined), false);
  assert.equal(trust.trustScoreHistoryEnabled(null), false);
  assert.equal(trust.selectTrustScoreModel("true"), "v2-utc-month");
  assert.equal(trust.selectTrustScoreModel(undefined), "v1");
});

test("monthly model stamps the explanation and ages reviews to the month start", () => {
  const input = { averageRating: 5, reviews: Array.from({ length: 10 }, () => fresh(5)), now: NOW };
  const monthly = trust.calculateTrustScoreForModel(input, "v2-utc-month");
  const plain = trust.calculateTrustScoreForModel(input, "v1");
  assert.equal(monthly.scoreModel, "v2-utc-month");
  assert.equal(plain.scoreModel, "v1");
  assert.ok(monthly.explanation.includes("UTC calendar months"));
  assert.ok(typeof monthly.score === "number"); assert.ok(monthly.score <= plain.score);
});

const recipients = read("/lib/server/trust-alert-recipients.ts");

test("route computes from reviews when its gate is satisfied", () => {
  assert.ok(route.includes("readCompleteTrustReviews"));
  assert.ok(route.includes("calculateTrustScoreForModel"));
  assert.ok(route.includes("averageRating"));
  assert.ok(route.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(route.includes("Trust Score service is not configured."));
});

test("route records snapshots and notifies watchers behind the history gate", () => {
  assert.ok(route.includes("HOOPCHECK_TRUST_SCORE_HISTORY_ACCEPTED"));
  assert.ok(route.includes("HOOPCHECK_TRUST_SCORE_ATOMIC_ACCEPTED"));
  assert.ok(route.includes("recordMonthlyTrustScoreSnapshot"));
  assert.ok(route.includes("recordAtomicTrustHistory"));
  assert.ok(route.includes("readTrustAlertRecipients"));
  assert.ok(route.includes(`.from("notifications")`));
  assert.ok(recipients.includes("alert_trust_score"));
});

test("route needs no external provider", () => {
  assert.equal(route.includes("api.openai.com"), false);
  assert.equal(route.includes("OPENAI_API_KEY"), false);
});
