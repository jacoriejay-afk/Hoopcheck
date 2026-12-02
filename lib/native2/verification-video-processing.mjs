import { createHash } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const STAGE = "native2-verification-staging";
const FINAL = "native2-verification-videos";
const MAX = 50 * 1024 * 1024;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const unavailable = () => new Error("Verification processing unavailable");

async function readBounded(bucket, path, size) {
  const result = await bucket.download(path);
  if (result.error || !result.data || result.data.size !== size || size > MAX) throw unavailable();
  const bytes = Buffer.from(await result.data.arrayBuffer());
  if (bytes.length !== size) throw unavailable();
  return bytes;
}

/**
 * Trusted worker entry point, NOT a public route. Load reservation from the
 * database, never accept a client-provided path or claimed validation result.
 * validateInSandbox must run the byte validator in a credential-free,
 * network-disabled, resource-limited process. screenInSandbox must separately
 * return an explicit clearance bound to the exact digest. Neither grants
 * identity approval. The worker scheduler and sandbox are deployment gates.
 */
export async function processVerificationReservation({ admin, reservationId, validateInSandbox, screenInSandbox, enabled = false }) {
  if (enabled !== true || !UUID.test(reservationId ?? "") ||
      typeof validateInSandbox !== "function" || typeof screenInSandbox !== "function") throw unavailable();
  const found = await admin.from("native2_verification_staging_reservations")
    .select("id,owner_id,request_id,object_path,content_type,declared_size,reserved_until")
    .eq("id", reservationId).maybeSingle();
  const r = found.data;
  if (found.error || !r || r.id !== reservationId || !UUID.test(r.owner_id) || !UUID.test(r.request_id) ||
      !["video/mp4", "video/quicktime"].includes(r.content_type) ||
      !Number.isSafeInteger(r.declared_size) || r.declared_size < 1 || r.declared_size > MAX ||
      !Number.isFinite(Date.parse(r.reserved_until)) || Date.parse(r.reserved_until) <= Date.now()) throw unavailable();
  const path = r.owner_id + "/" + r.id + (r.content_type === "video/mp4" ? ".mp4" : ".mov");
  if (r.object_path !== path) throw unavailable();
  const preflight = await admin.rpc("native2_verification_processing_allowed", { p_reservation: r.id });
  if (preflight.error || preflight.data !== true) throw unavailable();
  const bytes = await readBounded(admin.storage.from(STAGE), path, r.declared_size);
  const sha256 = digest(bytes);
  const checked = await validateInSandbox(Buffer.from(bytes), r.content_type, r.declared_size);
  if (!checked || checked.sha256 !== sha256 || checked.size !== bytes.length ||
      checked.contentType !== r.content_type || !Number.isFinite(checked.durationSeconds) ||
      checked.durationSeconds <= 0 || checked.durationSeconds > 120 ||
      ![checked.width, checked.height].every(v => Number.isInteger(v) && v > 0 && v <= 4096)) throw unavailable();
  const screened = await screenInSandbox(Buffer.from(bytes), sha256);
  if (!screened || screened.cleared !== true || screened.sha256 !== sha256) throw unavailable();
  const current = await admin.rpc("native2_verification_processing_allowed", { p_reservation: r.id });
  if (current.error || current.data !== true) throw unavailable();
  const final = admin.storage.from(FINAL);
  // Never overwrite. If a previous attempt wrote an object, verify its exact
  // digest before retrying the DB transaction. No cleanup on ambiguous errors.
  const uploaded = await final.upload(path, bytes, { upsert: false, contentType: r.content_type, cacheControl: "0" });
  if (!uploaded.error && uploaded.data?.path !== path) throw unavailable();
  const readback = await readBounded(final, path, bytes.length);
  if (digest(readback) !== sha256) throw unavailable();
  const completed = await admin.rpc("finalize_native2_verification_staging", {
    p_reservation: r.id, p_sha256: sha256, p_size: bytes.length
  });
  if (completed.error || completed.data !== r.id) throw unavailable();
  return { state: "pending_review", assetId: r.id };
}
