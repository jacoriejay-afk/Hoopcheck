// Server-only binding between the isolated exact Storage cleanup reservation
// and the generic Story video cleanup tick (./story-video-cleanup.ts).
//
// The reservation is the durable, one-use record installed in the isolated
// project (HoopCheck-Isolated-Acceptance, oibsppyngtbfaitlxlvl) as
// hoopcheck_story_inspection.exact_storage_cleanup_reservation; its source
// representation is
// supabase/candidates/hoop_story_exact_storage_cleanup_reservation_review_only.sql.
// If the live definitions differ, the live definitions govern and this binding
// must be reconciled at worker review before any dispatch.
//
// Identity comes only from the reviewed manifest: this module hashes the
// manifest bytes itself and refuses to construct a repository on any mismatch.
// Nothing here deletes from the Storage catalog; deletion happens exclusively
// through the Storage API inside removeApprovedAccountMedia.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { createStoryVideoCleanupTick } from "./story-video-cleanup";

type CleanupRepository = Parameters<typeof createStoryVideoCleanupTick>[1];
type CleanupJob = NonNullable<Awaited<ReturnType<CleanupRepository["claim"]>>>;
type ObjectRecord = CleanupJob["objects"][number];

export const EXACT_STORY_CLEANUP_PROJECT_REF = "oibsppyngtbfaitlxlvl";
export const EXACT_STORY_CLEANUP_BUCKET = "hoopfeed-private-videos";
// Reviewed 2026-12-22 manifest (HoopStories_exact_cleanup_manifest.json).
// Pinned, never env-overridable: a different manifest is a different review.
export const EXACT_STORY_CLEANUP_MANIFEST_SHA256 =
  "500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9";
export const EXACT_STORY_CLEANUP_POLICY_VERSION = "exact-storage-cleanup-20261222";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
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

type ReservationRow = {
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

export function createExactStoryCleanupRepository(
  admin: Pick<SupabaseClient, "rpc">,
  manifestBytes: Uint8Array,
  expectedSha256: string = EXACT_STORY_CLEANUP_MANIFEST_SHA256,
): CleanupRepository & { manifest: ExactStoryCleanupManifest; manifestSha256: string } {
  const manifest = parseExactStoryCleanupManifest(manifestBytes, expectedSha256);
  let claimed: CleanupJob | null = null;
  let absenceEvidence: unknown = null;

  async function rpc(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<unknown> {
    const result = await admin.rpc(name, args).abortSignal(signal);
    if (result.error) throw invalid();
    return result.data as unknown;
  }

  function reservationRow(data: unknown): ReservationRow {
    if (!record(data)) throw invalid();
    if (data.job_id !== manifest.job || data.fence !== manifest.fence ||
        data.manifest_sha256 !== expectedSha256 || data.bucket !== manifest.bucket) throw invalid();
    return data as unknown as ReservationRow;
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

  async function readClaimed(signal: AbortSignal): Promise<ReservationRow> {
    if (!claimed) throw invalid();
    const row = reservationRow(await rpc("read_exact_story_storage_cleanup", {
      p_job: manifest.job, p_fence: manifest.fence, p_manifest_sha256: expectedSha256,
    }, signal));
    if (row.state !== "claimed" || !row.claimed_at || !row.burned_at) throw invalid();
    return row;
  }

  return {
    manifest,
    manifestSha256: expectedSha256,

    async claim(signal) {
      const data = await rpc("claim_exact_story_storage_cleanup", {
        p_job: manifest.job, p_fence: manifest.fence, p_manifest_sha256: expectedSha256,
      }, signal);
      if (data === null) return null;
      const row = reservationRow(data);
      if (row.state !== "claimed" || !row.claimed_at || !row.burned_at) throw invalid();
      if (row.disposition !== "rejected" && row.disposition !== "abandoned") throw invalid();
      if (Date.parse(row.eligible_no_earlier_than) !== Date.parse(manifest.eligibleNoEarlierThan)) throw invalid();
      assertObjectsMatch(row.objects);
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

    async assertLease(_job, signal) {
      await readClaimed(signal);
    },

    // Closed for writes means every prerequisite is positively evidenced in
    // the reservation record: approved disposition, no publication, the
    // signed-upload window expired, inspection/transcode/output writers
    // fenced, and the ownerless-job provenance recorded. Absence of evidence
    // is a failure, never a pass.
    async assertClosedForWrites(job, signal) {
      const row = await readClaimed(signal);
      if (row.disposition !== job.reason) throw invalid();
      if (row.published !== false) throw invalid();
      if (row.writers_fenced !== true) throw invalid();
      const uploadExpires = Date.parse(row.upload_expires_at);
      if (!Number.isFinite(uploadExpires) || uploadExpires > Date.now()) throw invalid();
      if (row.ownerless_job_provenance_required !== true) throw invalid();
      if (!record(row.provenance)) throw invalid();
    },

    async readObject(_job, path, signal) {
      const expected = manifest.objects.find((o) => o.path === path);
      if (!expected) throw invalid();
      const data = await rpc("read_exact_story_storage_cleanup_object", {
        p_job: manifest.job, p_fence: manifest.fence, p_bucket: manifest.bucket, p_path: path,
      }, signal);
      if (data === null) return null;
      if (!record(data) || data.id !== expected.id || data.bucket !== manifest.bucket ||
          data.path !== path || data.version !== expected.version) throw invalid();
      return { id: expected.id, bucket: manifest.bucket, path, ownerId: manifest.owner, version: expected.version };
    },

    async assertNoRemainingObjects(_job, signal) {
      const data = await rpc("verify_exact_story_storage_cleanup_absence", {
        p_job: manifest.job, p_fence: manifest.fence,
      }, signal);
      if (!record(data) || data.absent !== true || !Array.isArray(data.objects)) throw invalid();
      const seen = new Set<string>();
      for (const entry of data.objects as unknown[]) {
        if (!record(entry) || entry.absent !== true || typeof entry.path !== "string") throw invalid();
        if (!manifest.objects.some((o) => o.path === entry.path && o.id === entry.id)) throw invalid();
        seen.add(entry.path);
      }
      if (seen.size !== manifest.objects.length) throw invalid();
      absenceEvidence = data.objects;
    },

    async finish(_job, receipt, signal) {
      if (receipt !== "media_verified" || absenceEvidence === null) throw invalid();
      const data = await rpc("finish_exact_story_storage_cleanup", {
        p_job: manifest.job, p_fence: manifest.fence,
        p_receipt: {
          receipt,
          manifest_sha256: expectedSha256,
          policy_version: EXACT_STORY_CLEANUP_POLICY_VERSION,
          verified_absent: absenceEvidence,
          completed_at: new Date().toISOString(),
        },
      }, signal);
      return data === true;
    },
  };
}

// Worker process contract. The service-role credential exists only in the
// worker's own environment, is never logged, and is accepted only when the
// target is the exact isolated project origin. The production origin is
// rejected explicitly, and any hosted/production process marker refuses.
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
  if (env.VERCEL || env.VERCEL_ENV || env.NODE_ENV === "production") {
    failures.push("Hosted/production process refused");
  }
  return failures;
}
