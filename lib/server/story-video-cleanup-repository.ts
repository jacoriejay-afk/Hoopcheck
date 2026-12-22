// Server-only binding between the isolated exact Storage cleanup reservation
// and the generic Story video cleanup tick (./story-video-cleanup.ts).
//
// FINAL CORRECTION Dec 22, 2026 against the owner-verified live contract.
// The live surface in the isolated project (HoopCheck-Isolated-Acceptance,
// oibsppyngtbfaitlxlvl), schema hoopcheck_story_inspection:
//
//   claim_exact_storage_cleanup_reservation(
//     p_run text, p_revision text, p_manifest text, p_claim uuid)
//     RETURNS boolean
//
// and the reservation lifecycle is
//
//   prepared -> armed -> claimed
//
// An earlier correction wrongly expected the claim to return the complete
// reservation record. It returns a boolean, and a boolean is NEVER
// sufficient authorization to delete. The corrected flow:
//
//   1. ARM — arm_exact_storage_cleanup_reservation(p_run, p_revision,
//      p_manifest, p_expires_at) binds this dispatch (the exact GitHub run
//      ID, the reviewed revision, the immutable manifest hash) with an
//      expiration, transitioning prepared -> armed. Arming is protected:
//      it runs only inside the protected one-shot dispatch, presenting the
//      dispatch's own identity, and the server refuses to arm for any
//      other binding, past a lapse, or out of 'prepared'.
//   2. CLAIM — the boolean claim transitions armed -> claimed exactly once
//      (the one-use burn), only when the presented run/revision match the
//      armed binding and the authorization has not expired. true means
//      "claimed" and nothing more.
//   3. READBACK — read_exact_storage_cleanup_reservation(p_manifest,
//      p_claim) is a separately reviewed, authenticated (protected OIDC relay)
//      read of the claimed reservation and its prerequisite evidence. The
//      readback evidence — and only the readback evidence — authorizes
//      deletion. It is re-read at every lease/freeze boundary the tick
//      crosses, so the evidence is live at each removal, not captured
//      once. Any error, absence, or divergence fails closed.
//   4. DELETE — Storage API only, inside removeApprovedAccountMedia. The
//      per-object live catalog ID comes from Storage list reads; the exact
//      version comes from the validated readback record.
//   5. VERIFY + COMPLETE — absence is proven independently by re-listing
//      every reserved object through the Storage API after removal, and
//      the durable receipt is persisted server-side by
//      complete_exact_storage_cleanup_reservation(p_manifest, p_claim,
//      p_receipt) (claimed -> completed, one-use) and emitted by the
//      worker with its outcome. Completion is never inferred from the
//      consumed reservation alone: without the absence proof and the
//      persisted receipt, the outcome is unconfirmed and HELD.
//
// These four function names are internal adapter keys, never direct PostgREST
// calls: the hosted worker forwards them to the reviewed OIDC relay. The old
// DB claim stays postgres-only; the relay calls the pinned wrapper.
// The review-only candidate
// supabase/candidates/hoop_story_exact_storage_cleanup_reservation_review_only.sql
// carries the source-only parked singleton reconciliation and narrow relay
// bindings. The installed postgres-only claim remains unchanged. The dormant
// candidate does not release the prepared-only CHECK; an exact operator-pinned,
// independently reviewed protected run is required. If definitions diverge,
// the boundary fails closed until reconciled — every step above
// stops before any deletion, and the claim boolean alone can never
// authorize one.
//
// Identity comes only from the reviewed manifest: this module hashes the
// manifest bytes itself and refuses to construct a repository on any
// mismatch. Nothing here deletes from the Storage catalog; deletion happens
// exclusively through the Storage API inside removeApprovedAccountMedia.
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { createStoryVideoCleanupTick } from "./story-video-cleanup";

type CleanupRepository = Parameters<typeof createStoryVideoCleanupTick>[1];
type CleanupJob = NonNullable<Awaited<ReturnType<CleanupRepository["claim"]>>>;
type ObjectRecord = CleanupJob["objects"][number];

export const EXACT_STORY_CLEANUP_PROJECT_REF = "oibsppyngtbfaitlxlvl";
export const EXACT_STORY_CLEANUP_BUCKET = "hoopfeed-private-videos";
export const EXACT_STORY_CLEANUP_SCHEMA = "hoopcheck_story_inspection";
export const EXACT_STORY_CLEANUP_CLAIM_FUNCTION =
  "claim_exact_storage_cleanup_reservation";
export const EXACT_STORY_CLEANUP_ARM_FUNCTION =
  "arm_exact_storage_cleanup_reservation";
export const EXACT_STORY_CLEANUP_READBACK_FUNCTION =
  "read_exact_storage_cleanup_reservation";
export const EXACT_STORY_CLEANUP_COMPLETE_FUNCTION =
  "complete_exact_storage_cleanup_reservation";
// Reviewed 2026-12-22 manifest (HoopStories_exact_cleanup_manifest.json).
// Pinned, never env-overridable: a different manifest is a different review.
export const EXACT_STORY_CLEANUP_MANIFEST_SHA256 =
  "500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9";
export const EXACT_STORY_CLEANUP_POLICY_VERSION = "exact-storage-cleanup-20261222";
// The arming authorization window the one-shot worker requests: long
// enough for a single dispatch to arm, claim, delete and verify, short
// enough that a stalled dispatch lapses instead of lingering armed.
export const EXACT_STORY_CLEANUP_ARM_TTL_MS = 30 * 60 * 1000;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const revisionShape = /^[0-9a-f]{40}$/;
const invalid = () => Error("Exact Story cleanup reservation not confirmed.");
const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

export type ExactStoryCleanupManifest = Readonly<{
  project: string;
  bucket: string;
  job: string;
  fence: string;
  owner: string;
  eligibleNoEarlierThan: string;
  ownerlessJobProvenanceRequired: true;
  objects: readonly ObjectRecord[];
}>;

export function parseExactStoryCleanupManifest(
  bytes: Uint8Array,
  expectedSha256: string,
): ExactStoryCleanupManifest {
  if (createHash("sha256").update(bytes).digest("hex") !== expectedSha256) {
    throw Error("Story cleanup manifest hash mismatch.");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw Error("Story cleanup manifest unreadable.");
  }
  if (!record(raw)) throw invalid();
  const { project, bucket, job, fence, owner } = raw as Record<string, unknown>;
  if (project !== EXACT_STORY_CLEANUP_PROJECT_REF) throw invalid();
  if (bucket !== EXACT_STORY_CLEANUP_BUCKET) throw invalid();
  if (typeof job !== "string" || !uuid.test(job)) throw invalid();
  if (typeof fence !== "string" || !uuid.test(fence)) throw invalid();
  if (typeof owner !== "string" || !uuid.test(owner)) throw invalid();
  // Ownerless-job provenance is a hard prerequisite of the reviewed design:
  // the synthetic job has no surviving owner rows, so the reservation's
  // recorded provenance is the only ownership proof. Never waive it.
  if (raw.ownerless_job_provenance_required !== true) throw invalid();
  const eligible = raw.eligible_no_earlier_than;
  if (typeof eligible !== "string" || !Number.isFinite(Date.parse(eligible))) throw invalid();
  if (!Array.isArray(raw.objects) || raw.objects.length < 1 || raw.objects.length > 128) throw invalid();
  const seen = new Set<string>();
  const objects = raw.objects.map((entry) => {
    if (!record(entry)) throw invalid();
    const { id, path, version } = entry as Record<string, unknown>;
    if (typeof id !== "string" || !uuid.test(id)) throw invalid();
    if (typeof version !== "string" || version.length === 0) throw invalid();
    if (typeof path !== "string") throw invalid();
    // A manifest may only ever name this job's own objects.
    const sourcePrefix = `story-quarantine/${owner}/${job}.`;
    const outputPrefix = `story-processed/${owner}/${job}/`;
    if (!path.startsWith(sourcePrefix) && !path.startsWith(outputPrefix)) throw invalid();
    if (seen.has(path)) throw invalid();
    seen.add(path);
    return Object.freeze({ id, bucket: EXACT_STORY_CLEANUP_BUCKET, path, ownerId: owner as string, version });
  });
  return Object.freeze({
    project, bucket, job, fence, owner: owner as string,
    eligibleNoEarlierThan: eligible, ownerlessJobProvenanceRequired: true as const,
    objects: Object.freeze(objects),
  });
}

// The dispatch identity the arming binds server-side: the workflow run,
// the source revision the owner reviewed and authorized, and the instant
// the arming authorization lapses. All three are required before any RPC
// can be attempted; there is no default.
export type ExactStoryCleanupApproval = Readonly<{
  run: string;
  revision: string;
  expiresAt: string;
}>;

function validateApproval(approval: ExactStoryCleanupApproval): ExactStoryCleanupApproval {
  if (!record(approval)) throw invalid();
  const { run, revision, expiresAt } = approval as Record<string, unknown>;
  if (typeof run !== "string" || run.length < 1 || run.length > 128 || /[\s\x00-\x1f\x7f]/.test(run)) {
    throw invalid();
  }
  if (typeof revision !== "string" || !revisionShape.test(revision)) throw invalid();
  if (typeof expiresAt !== "string" || !Number.isFinite(Date.parse(expiresAt))) throw invalid();
  return Object.freeze({ run, revision, expiresAt });
}

// The reservation record as returned by the authenticated readback. Every
// field the binding depends on is required: a return that omits
// prerequisite evidence cannot be validated and fails closed.
type ReservationRow = {
  job_id: string;
  owner_id: string;
  fence: string;
  bucket: string;
  manifest_sha256: string;
  state: string;
  disposition: "rejected" | "abandoned";
  published: boolean;
  upload_expires_at: string;
  latest_upload_issued_at: string;
  writers_fenced: boolean;
  ownerless_job_provenance_required: boolean;
  provenance: unknown;
  eligible_no_earlier_than: string;
  objects: unknown;
  armed_run: string;
  armed_revision: string;
  armed_at: string;
  armed_expires_at: string;
  claim_id: string;
  claimed_at: string;
  burned_at: string;
};

export type ExactStoryCleanupReceipt = Readonly<{
  receipt: "media_verified";
  manifest_sha256: string;
  policy_version: string;
  claim_id: string;
  run: string;
  revision: string;
  verified_absent: readonly unknown[];
  completed_at: string;
}>;

type CleanupAdmin = Pick<SupabaseClient, "rpc" | "schema" | "storage">;

export function createExactStoryCleanupRepository(
  admin: CleanupAdmin,
  manifestBytes: Uint8Array,
  expectedSha256: string = EXACT_STORY_CLEANUP_MANIFEST_SHA256,
  approval: ExactStoryCleanupApproval,
): CleanupRepository & {
  manifest: ExactStoryCleanupManifest;
  manifestSha256: string;
  claimId: string;
  receipt: ExactStoryCleanupReceipt | null;
} {
  const manifest = parseExactStoryCleanupManifest(manifestBytes, expectedSha256);
  const approved = validateApproval(approval);
  // One claim identity per worker process. The reservation burns on claim,
  // so a second process presenting a different claim UUID can only observe
  // that the reservation is no longer claimable — never a replay.
  const claimId = randomUUID();
  let claimed: CleanupJob | null = null;
  let readbackRecord: ReservationRow | null = null;
  let absenceEvidence: readonly unknown[] | null = null;
  let receipt: ExactStoryCleanupReceipt | null = null;

  const rpc = (fn: string, args: Record<string, unknown>, signal: AbortSignal) =>
    admin.schema(EXACT_STORY_CLEANUP_SCHEMA).rpc(fn, args).abortSignal(signal);

  // The arm and claim functions return booleans and only booleans. Any
  // other shape — including the reservation record an earlier draft of
  // this binding wrongly expected from the claim — fails closed.
  function rpcBoolean(result: { data: unknown; error: unknown }): boolean {
    if (result.error) throw invalid();
    if (result.data === true) return true;
    if (result.data === false) return false;
    throw invalid();
  }

  // The reservation's own object set must equal the manifest's exactly
  // (id + path + version). Any divergence means the live install and the
  // reviewed manifest describe different cleanups: fail closed.
  function assertObjectsMatch(rowObjects: unknown) {
    if (!Array.isArray(rowObjects) || rowObjects.length !== manifest.objects.length) throw invalid();
    const byPath = new Map(manifest.objects.map((o) => [o.path, o]));
    for (const entry of rowObjects) {
      if (!record(entry)) throw invalid();
      const expected = byPath.get(entry.path as string);
      if (!expected || entry.id !== expected.id || entry.version !== expected.version) throw invalid();
      byPath.delete(entry.path as string);
    }
    if (byPath.size !== 0) throw invalid();
  }

  // Validate the readback record against everything the binding pins:
  // manifest identity, the claimed state with its burn markers, the armed
  // binding echoes with an unlapsed expiration, and the full prerequisite
  // evidence. This record — never the claim boolean — is what authorizes
  // deletion, so every check deletion depends on lives here.
  function reservationRow(data: unknown): ReservationRow {
    let value = data;
    if (Array.isArray(value)) {
      if (value.length !== 1) throw invalid();
      value = value[0];
    }
    if (!record(value)) throw invalid();
    if (value.job_id !== manifest.job || value.owner_id !== manifest.owner ||
        value.fence !== manifest.fence || value.bucket !== manifest.bucket ||
        value.manifest_sha256 !== expectedSha256) throw invalid();
    if (value.state !== "claimed") throw invalid();
    if (value.claim_id !== claimId) throw invalid();
    if (typeof value.claimed_at !== "string" || !Number.isFinite(Date.parse(value.claimed_at))) throw invalid();
    if (typeof value.burned_at !== "string" || !Number.isFinite(Date.parse(value.burned_at))) throw invalid();
    // The arming this claim consumed must be this dispatch's own binding,
    // and its authorization must not have lapsed.
    if (value.armed_run !== approved.run || value.armed_revision !== approved.revision) throw invalid();
    const armedExpires = Date.parse(value.armed_expires_at as string);
    if (!Number.isFinite(armedExpires) || armedExpires <= Date.now()) throw invalid();
    // Prerequisite evidence, positively asserted by the readback:
    // - approved disposition (the tick job's reason);
    // - never published;
    // - writers fenced (inspection/transcode/output can no longer write);
    // - the signed-upload window has expired AND the latest signed-upload
    //   issuance predates that expiry, so no upload can still be in
    //   flight or land after settlement;
    // - the ownerless-job provenance is recorded (the only ownership
    //   proof for a synthetic job with no surviving owner rows).
    if (value.disposition !== "rejected" && value.disposition !== "abandoned") throw invalid();
    if (value.published !== false) throw invalid();
    if (value.writers_fenced !== true) throw invalid();
    const uploadExpires = Date.parse(value.upload_expires_at as string);
    if (!Number.isFinite(uploadExpires) || uploadExpires > Date.now()) throw invalid();
    const latestIssued = Date.parse(value.latest_upload_issued_at as string);
    if (!Number.isFinite(latestIssued) || latestIssued > uploadExpires) throw invalid();
    if (value.ownerless_job_provenance_required !== true) throw invalid();
    if (!record(value.provenance) || Object.keys(value.provenance as object).length === 0) throw invalid();
    if (Date.parse(value.eligible_no_earlier_than as string) !== Date.parse(manifest.eligibleNoEarlierThan)) throw invalid();
    assertObjectsMatch(value.objects);
    return value as unknown as ReservationRow;
  }

  // The authenticated readback: a fresh, protected-relay read of the claimed
  // reservation, separate from the claim. Called at claim time and again
  // at every lease/freeze boundary, so prerequisite evidence is live at
  // each removal. Any failure throws: absence of evidence is never a pass.
  async function fetchReadback(signal: AbortSignal): Promise<ReservationRow> {
    const result = await rpc(EXACT_STORY_CLEANUP_READBACK_FUNCTION, {
      p_manifest: expectedSha256,
      p_claim: claimId,
    }, signal);
    if (result.error) throw invalid();
    const row = reservationRow(result.data);
    readbackRecord = row;
    return row;
  }

  function claimedJob(): CleanupJob {
    if (!claimed) throw invalid();
    return claimed;
  }

  // Storage API list read for exactly one reserved object. Presence and
  // the live catalog ID are read from the Storage API itself; the exact
  // version is the readback-validated value for that path. A live ID that
  // differs from the manifest is returned as read, so the caller's
  // exact-match check stops the cleanup before any deletion.
  async function readObjectViaStorageApi(path: string) {
    const expected = manifest.objects.find((o) => o.path === path);
    if (!expected || !readbackRecord) throw invalid();
    const readbackObject = (readbackRecord.objects as readonly ObjectRecord[])
      .find((o) => o.path === path);
    if (!readbackObject || readbackObject.version !== expected.version) throw invalid();
    const slash = path.lastIndexOf("/");
    const directory = path.slice(0, slash);
    const name = path.slice(slash + 1);
    const result = await admin.storage
      .from(manifest.bucket)
      .list(directory, { search: name, limit: 100 });
    if (result.error || !Array.isArray(result.data)) throw invalid();
    const entry = result.data.find((candidate) => candidate && candidate.name === name);
    if (!entry) return null;
    if (typeof entry.id !== "string" || !uuid.test(entry.id)) throw invalid();
    return {
      id: entry.id,
      bucket: manifest.bucket,
      path,
      ownerId: manifest.owner,
      version: readbackObject.version,
    };
  }

  return {
    manifest,
    manifestSha256: expectedSha256,
    claimId,
    get receipt() {
      return receipt;
    },

    async claim(signal) {
      // 1. ARM: bind this dispatch (run, revision, manifest, expiration),
      //    transitioning prepared -> armed. A refusal means the
      //    reservation is not armable for this dispatch — armed to another
      //    dispatch, already claimed/completed/held, or unknown — so
      //    there is nothing for this dispatch to do.
      const armed = rpcBoolean(await rpc(EXACT_STORY_CLEANUP_ARM_FUNCTION, {
        p_run: approved.run,
        p_revision: approved.revision,
        p_manifest: expectedSha256,
        p_expires_at: approved.expiresAt,
      }, signal));
      if (!armed) return null;
      // 2. CLAIM: the boolean burn, armed -> claimed. This process armed
      //    the reservation itself, so a refusal here is a divergence
      //    (lapsed authorization, binding changed under it) — HELD for
      //    review, never silently idle and never a success.
      const didClaim = rpcBoolean(await rpc(EXACT_STORY_CLEANUP_CLAIM_FUNCTION, {
        p_run: approved.run,
        p_revision: approved.revision,
        p_manifest: expectedSha256,
        p_claim: claimId,
      }, signal));
      if (!didClaim) throw invalid();
      // 3. READBACK: the boolean alone authorizes nothing. Only the
      //    authenticated readback record, validated field-by-field,
      //    turns the claim into a job the tick may act on.
      const row = await fetchReadback(signal);
      claimed = Object.freeze({
        id: manifest.job,
        ownerId: manifest.owner,
        fence: manifest.fence,
        policyVersion: EXACT_STORY_CLEANUP_POLICY_VERSION,
        eligibleAt: manifest.eligibleNoEarlierThan,
        reason: row.disposition,
        objects: manifest.objects,
      });
      return claimed;
    },

    // The lease assertion is a fresh authenticated readback: the
    // reservation must still be claimed under this process's claim UUID,
    // with this dispatch's arming unlapsed and every prerequisite still
    // evidenced. The one-use protection itself is server-side (the
    // reservation has left 'armed' and can never be claimed again).
    async assertLease(_job, signal) {
      claimedJob();
      await fetchReadback(signal);
    },

    // Closed for writes is re-evidenced by a fresh readback at every
    // boundary: approved disposition matching the job, no publication,
    // the signed-upload window expired with the latest issuance settled
    // before it, writers fenced, and the ownerless-job provenance
    // recorded. reservationRow() enforces each of these; absence of
    // evidence is a failure, never a pass.
    async assertClosedForWrites(job, signal) {
      claimedJob();
      const row = await fetchReadback(signal);
      if (row.disposition !== job.reason) throw invalid();
    },

    async readObject(_job, path, _signal) {
      return readObjectViaStorageApi(path);
    },

    // Independent absence proof: re-list every reserved object's location
    // through the Storage API after removal. Absence is only asserted
    // when every one of the exact manifest paths is gone, and each
    // object's evidence carries its own check instant — this evidence,
    // not the consumed reservation, backs the completion receipt.
    async assertNoRemainingObjects(_job, _signal) {
      const evidence: unknown[] = [];
      for (const object of manifest.objects) {
        const current = await readObjectViaStorageApi(object.path);
        if (current !== null) throw invalid();
        evidence.push(Object.freeze({
          id: object.id,
          path: object.path,
          version: object.version,
          absent: true as const,
          checked_at: new Date().toISOString(),
        }));
      }
      absenceEvidence = Object.freeze(evidence);
    },

    // Completion persists the durable receipt server-side (claimed ->
    // completed, one-use) and only then exposes it on the repository for
    // the worker to emit with its outcome. Returns true only after the
    // independent Storage API absence proof above has passed for the
    // full manifest set AND the server recorded the receipt; a refusal
    // leaves the outcome unconfirmed — completion is never inferred from
    // the consumed reservation alone.
    async finish(_job, completedReceipt, signal) {
      if (completedReceipt !== "media_verified" || absenceEvidence === null || !readbackRecord) {
        throw invalid();
      }
      const assembled: ExactStoryCleanupReceipt = Object.freeze({
        receipt: "media_verified" as const,
        manifest_sha256: expectedSha256,
        policy_version: EXACT_STORY_CLEANUP_POLICY_VERSION,
        claim_id: claimId,
        run: approved.run,
        revision: approved.revision,
        verified_absent: absenceEvidence,
        completed_at: new Date().toISOString(),
      });
      const recorded = rpcBoolean(await rpc(EXACT_STORY_CLEANUP_COMPLETE_FUNCTION, {
        p_manifest: expectedSha256,
        p_claim: claimId,
        p_receipt: assembled,
      }, signal));
      if (!recorded) return false;
      receipt = assembled;
      return true;
    },
  };
}

// Worker process contract. The Storage-only service-role credential exists only in the
// worker's own environment, is never logged, and is accepted only when the
// target is the exact isolated project origin. The production origin is
// rejected explicitly, and any hosted/production process marker refuses.
// The approved run and revision are required: they are the identity the
// arming binds, supplied by the dispatch itself (workflow run ID and the
// checked-out revision), never defaulted.
export function validateExactStoryCleanupWorkerEnv(
  env: Record<string, string | undefined>,
): string[] {
  const failures: string[] = [];
  const isolatedOrigin = `https://${EXACT_STORY_CLEANUP_PROJECT_REF}.supabase.co`;
  const productionOrigin = "https://ucbdceaieyenljcwlhnj.supabase.co";
  if (env.STORY_EXACT_CLEANUP_WORKER_ENABLED !== "true") {
    failures.push("STORY_EXACT_CLEANUP_WORKER_ENABLED must be true");
  }
  if (env.STORY_EXACT_CLEANUP_SUPABASE_URL === productionOrigin) {
    failures.push("STORY_EXACT_CLEANUP_SUPABASE_URL must never be the production project");
  } else if (env.STORY_EXACT_CLEANUP_SUPABASE_URL !== isolatedOrigin) {
    failures.push("STORY_EXACT_CLEANUP_SUPABASE_URL must be the exact isolated project origin");
  }
  if (!env.STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY) {
    failures.push("STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY is required in the worker environment only");
  }
  if (!env.STORY_EXACT_CLEANUP_MANIFEST_PATH) {
    failures.push("STORY_EXACT_CLEANUP_MANIFEST_PATH is required");
  }
  if (!env.STORY_EXACT_CLEANUP_RUN_ID || !/^[0-9]+$/.test(env.STORY_EXACT_CLEANUP_RUN_ID)) {
    failures.push("STORY_EXACT_CLEANUP_RUN_ID must be the numeric workflow run ID");
  }
  if (!env.STORY_EXACT_CLEANUP_REVISION || !revisionShape.test(env.STORY_EXACT_CLEANUP_REVISION)) {
    failures.push("STORY_EXACT_CLEANUP_REVISION must be the full 40-hex checked-out revision");
  }
  if (env.VERCEL || env.VERCEL_ENV || env.NODE_ENV === "production") {
    failures.push("Hosted/production process refused");
  }
  return failures;
}
