import { createHmac, timingSafeEqual } from "node:crypto";
import type { ReviewContext, ReviewSession } from "../../auth/apple-review-context";

const MAX_TTL_MS = 5 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const GENERATION = /^[A-Za-z0-9_-]{16,128}$/;
export type ReviewCohort = Readonly<{
  context: ReviewContext; owner: string; generation: string; expiresAt: number;
  // A dedicated secret, never an Auth/service-role/provider credential.
  key: Buffer;
}>;
const deny = (): never => { throw Error("The isolated review cohort is unavailable."); };

function validate(cohort: ReviewCohort, session: ReviewSession, now: number) {
  if (cohort.context.mode !== "apple-review" || cohort.key.length !== 32 ||
      !GENERATION.test(cohort.generation) || !UUID.test(cohort.owner) ||
      session.owner !== cohort.owner || !UUID.test(session.session) ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(cohort.expiresAt) ||
      !Number.isSafeInteger(session.expiresAt) ||
      now >= cohort.expiresAt || now >= session.expiresAt) return deny();
}

function payload(cohort: ReviewCohort, session: ReviewSession, exp: number) {
  return JSON.stringify([1, cohort.context.issuer, cohort.context.api, cohort.owner, session.session, cohort.generation, exp]);
}

function signature(cohort: ReviewCohort, encoded: string) {
  return createHmac("sha256", cohort.key).update("hoopcheck/apple-review/cohort/v1\0").update(encoded).digest();
}

// STAGED: the caller must have verified the actual Test JWT with Auth,
// MFA and the active-session RPC before issuing. There is intentionally no
// HTTP issuance route yet. Never ship a review selector until RLS, Storage,
// Realtime, all feature routes and the isolated provider baseline are proven.
export function issueVerifiedReviewCohort(cohort: ReviewCohort, session: ReviewSession, now = Date.now()) {
  validate(cohort, session, now);
  const exp = Math.min(now + MAX_TTL_MS, cohort.expiresAt, session.expiresAt);
  const encoded = Buffer.from(payload(cohort, session, exp)).toString("base64url");
  return encoded + "." + signature(cohort, encoded).toString("base64url");
}

// Verify against the *current* server-owned cohort + actual verified session.
// Changing the enrollment generation, removing its config, or revoking the
// Auth session invalidates prior proofs; TTL limits stale generations. This is
// supplementary authorization, never a substitute for Auth verification.
export function verifyReviewCohort(cohort: ReviewCohort, session: ReviewSession, proof: unknown, now = Date.now()) {
  validate(cohort, session, now);
  if (typeof proof !== "string" || proof.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(proof)) return deny();
  const [encoded, mac] = proof.split(".");
  const provided = Buffer.from(mac, "base64url");
  if (provided.toString("base64url") !== mac || provided.length !== 32 ||
      !timingSafeEqual(provided, signature(cohort, encoded))) return deny();
  const raw = Buffer.from(encoded, "base64url");
  if (raw.toString("base64url") !== encoded) return deny();
  let fields: unknown;
  try { fields = JSON.parse(raw.toString("utf8")); } catch { return deny(); }
  if (!Array.isArray(fields) || fields.length !== 7) return deny();
  const exp = fields[6];
  if (typeof exp !== "number" || !Number.isSafeInteger(exp) || exp <= now ||
      exp > now + MAX_TTL_MS || exp > cohort.expiresAt || exp > session.expiresAt ||
      raw.toString("utf8") !== payload(cohort, session, exp)) return deny();
  return Object.freeze({ owner: cohort.owner, session: session.session, expiresAt: exp });
}
