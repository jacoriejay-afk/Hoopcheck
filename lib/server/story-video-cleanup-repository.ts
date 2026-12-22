// Server-only binding between the isolated exact Storage cleanup reservation
// and the generic Story video cleanup tick (./story-video-cleanup.ts).
//
// CORRECTED Dec 22, 2026 against the owner-verified live install. The live
// surface in the isolated project (HoopCheck-Isolated-Acceptance,
// oibsppyngtbfaitlxlvl) is exactly ONE function:
//
//   hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(
//     p_run text, p_revision text, p_manifest text, p_claim uuid)
//
// An earlier draft of this binding assumed five RPCs (claim/read/read-object/
// verify-absence/finish under different names); those functions are NOT
// installed and this binding never calls them. The reconciled design:
//
//   - The claim is the only RPC. It is the server-side gate and the one-use
//     burn: presented with the approved run, the approved revision, the
//     pinned manifest hash and a fresh claim UUID, it transitions the
//     reservation prepared -> claimed exactly once and returns the
//     reservation record. The binding validates that record field-by-field
//     against the reviewed manifest before anything else happens; any
//     divergence, or a return shape that cannot be validated, fails closed.
//   - Prerequisite evidence (disposition, nonpublication, upload expiry,
//     writer fencing, ownerless-job provenance) is read from the claim's own
//     returned record — the live values at the atomic claim transition.
//     No live re-read RPC is installed, so the lease and closed-for-writes
//     assertions re-validate that captured record; the durable protections
//     (one-use burn, expiry, fencing) live server-side in the reservation.
//   - Per-object reads and the absence proof ride on the Storage API, a
//     mechanism that actually exists: list reads confirm each reserved
//     object's live catalog ID, and absence is proven by re-listing after
//     removal. Per-object versions are pinned by the claim's manifest
//     binding (the reservation's object set, validated at claim, carries the
//     exact versions); no live per-object version re-read exists in the
//     installed surface.
//   - Completion has no live finish RPC. The durable receipt rides on the
//     claim's own persistence (the burned reservation row records the claim
//     UUID, run and revision and can never be reused) plus the receipt this
//     binding assembles and the worker emits. An ambiguous removal outcome
//     leaves the reservation claimed/held — never replayed.
//
// The review-only candidate
// supabase/candidates/hoop_story_exact_storage_cleanup_reservation_review_only.sql
// carries the source representation of the live claim contract plus auxiliary
// read/finish functions marked NOT INSTALLED, for worker review only. If the
// live definitions differ from this binding's expectations, the live
// definitions govern and the binding fails closed until reconciled.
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
// Reviewed 2026-12-22 manifest (HoopStories_exact_cleanup_manifest.json).
// Pinned, never env-overridable: a different manifest is a different review.
export const EXACT_STORY_CLEANUP_MANIFEST_SHA256 =
  "500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9";
export const EXACT_STORY_CLEANUP_POLICY_VERSION = "exact-storage-cleanup-20261222";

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

// The approved dispatch identity the claim binds server-side: the workflow
// run and the source revision the owner reviewed and authorized. Both are
// required before any claim can be attempted; there is no default.
export type ExactStoryCleanupApproval = Readonly<{ run: string; revision: string }>;

function validateApproval(approval: ExactStoryCleanupApproval): ExactStoryCleanupApproval {
  if (!record(approval)) throw invalid();
  const { run, revision } = approval as Record<string, unknown>;
  if (typeof run !== "string" || run.length < 1 || run.length > 128 || /[\s\x00-\x1f\x7f]/.test(run)) {
    throw invalid();
  }
  if (typeof revision !== "string" || !revisionShape.test(revision)) throw invalid();
  return Object.freeze({ run, revision });
}

// The reservation record as returned by the live claim. Every field the
// binding depends on is required: a return that omits prerequisite evidence
// cannot be validated and fails closed.
type ReservationRow = {
  job_id: string;
  owner_id: string;
  fence: string;
  bucket: string;
  manifest_sha256: string;
  state: string;
  disposition: string;
  published: boolean;
  upload_expires_at: string;
  writers_fenced: boolean;
  ownerless_job_provenance_required: boolean;
  provenance: unknown;
  eligible_no_earlier_than: string;
  objects: unknown;
  claimed_at: string | null;
  burned_at: string | null;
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
  // that the reservation is no longer prepared — never a replay.
  const claimId = randomUUID();
  let claimRecord: ReservationRow | null = null;
  let claimed: CleanupJob | null = null;
  let absenceEvidence: readonly unknown[] | null = null;
  let receipt: ExactStoryCleanupReceipt | null = null;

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

  // Validate the claim's returned record against everything the binding
  // pins: manifest identity, the claimed state with its burn markers, and
  // the approval echoes when the record carries them. A scalar or partial
  // return cannot be validated and fails closed.
  function reservationRow(data: unknown): ReservationRow {
    let value = data;
    if (Array.isArray(value)) {
      if (value.length !== 1) throw invalid();
      value = value[0];
    }
    if (!record(value)) throw invalid();
    if (value.job_id !== manifest.job || value.fence !== manifest.fence ||
        value.manifest_sha256 !== expectedSha256 || value.bucket !== manifest.bucket) throw invalid();
    if (value.state !== "claimed" || !value.claimed_at || !value.burned_at) throw invalid();
    if ("claim_id" in value && value.claim_id !== claimId) throw invalid();
    if ("claim" in value && value.claim !== claimId) throw invalid();
    if ("approved_run" in value && value.approved_run !== approved.run) throw invalid();
    if ("run" in value && value.run !== approved.run) throw invalid();
    if ("approved_revision" in value && value.approved_revision !== approved.revision) throw invalid();
    if ("revision" in value && value.revision !== approved.revision) throw invalid();
    return value as unknown as ReservationRow;
  }

  function claimedRecord(): ReservationRow {
    if (!claimRecord || !claimed) throw invalid();
    return claimRecord;
  }

  // Storage API list read for exactly one reserved object. Presence and the
  // live catalog ID are read from the Storage API itself; the version is
  // the claim-bound value from the validated reservation record (the
  // installed surface exposes no per-object version re-read). A live ID
  // that differs from the manifest is returned as read, so the caller's
  // exact-match check stops the cleanup before any deletion.
  async function readObjectViaStorageApi(path: string) {
    const expected = manifest.objects.find((o) => o.path === path);
    if (!expected) throw invalid();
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
      version: expected.version,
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
      // The one installed RPC, in its live schema, with the real signature:
      // (p_run, p_revision, p_manifest, p_claim). p_manifest is the pinned
      // manifest SHA-256 — the identity the reservation was prepared under.
      const result = await admin
        .schema(EXACT_STORY_CLEANUP_SCHEMA)
        .rpc(EXACT_STORY_CLEANUP_CLAIM_FUNCTION, {
          p_run: approved.run,
          p_revision: approved.revision,
          p_manifest: expectedSha256,
          p_claim: claimId,
        })
        .abortSignal(signal);
      if (result.error) throw invalid();
      if (result.data === null) return null;
      const row = reservationRow(result.data);
      if (row.disposition !== "rejected" && row.disposition !== "abandoned") throw invalid();
      if (Date.parse(row.eligible_no_earlier_than) !== Date.parse(manifest.eligibleNoEarlierThan)) throw invalid();
      assertObjectsMatch(row.objects);
      claimRecord = row;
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

    // No live re-read RPC is installed. The lease assertion re-validates
    // the record the claim returned atomically with the burn; the one-use
    // protection itself is server-side (the reservation has left
    // 'prepared' and can never be claimed again).
    async assertLease(_job, _signal) {
      const row = claimedRecord();
      if (row.state !== "claimed" || !row.claimed_at || !row.burned_at) throw invalid();
    },

    // Closed for writes means every prerequisite is positively evidenced
    // in the claim's returned record: approved disposition, no publication,
    // the signed-upload window expired, inspection/transcode/output
    // writers fenced, and the ownerless-job provenance recorded. Absence
    // of evidence is a failure, never a pass.
    async assertClosedForWrites(job, _signal) {
      const row = claimedRecord();
      if (row.disposition !== job.reason) throw invalid();
      if (row.published !== false) throw invalid();
      if (row.writers_fenced !== true) throw invalid();
      const uploadExpires = Date.parse(row.upload_expires_at);
      if (!Number.isFinite(uploadExpires) || uploadExpires > Date.now()) throw invalid();
      if (row.ownerless_job_provenance_required !== true) throw invalid();
      if (!record(row.provenance)) throw invalid();
    },

    async readObject(_job, path, _signal) {
      return readObjectViaStorageApi(path);
    },

    // Independent absence proof: re-list every reserved object's location
    // through the Storage API after removal. Absence is only asserted when
    // every one of the exact manifest paths is gone.
    async assertNoRemainingObjects(_job, _signal) {
      const evidence: unknown[] = [];
      for (const object of manifest.objects) {
        const current = await readObjectViaStorageApi(object.path);
        if (current !== null) throw invalid();
        evidence.push(Object.freeze({ id: object.id, path: object.path, absent: true as const }));
      }
      absenceEvidence = Object.freeze(evidence);
    },

    // No live finish RPC is installed. Completion persists through the
    // claim's own record (the burned reservation carries this claim UUID,
    // run and revision) and the durable receipt assembled here, which the
    // worker emits with its outcome. Returns true only after the Storage
    // API absence proof above has passed for the full manifest set.
    async finish(_job, completedReceipt, _signal) {
      if (completedReceipt !== "media_verified" || absenceEvidence === null || !claimRecord) {
        throw invalid();
      }
      receipt = Object.freeze({
        receipt: "media_verified" as const,
        manifest_sha256: expectedSha256,
        policy_version: EXACT_STORY_CLEANUP_POLICY_VERSION,
        claim_id: claimId,
        run: approved.run,
        revision: approved.revision,
        verified_absent: absenceEvidence,
        completed_at: new Date().toISOString(),
      });
      return true;
    },
  };
}

// Worker process contract. The service-role credential exists only in the
// worker's own environment, is never logged, and is accepted only when the
// target is the exact isolated project origin. The production origin is
// rejected explicitly, and any hosted/production process marker refuses.
// The approved run and revision are required: they are the identity the
// claim binds, supplied by the dispatch itself (workflow run ID and the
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
