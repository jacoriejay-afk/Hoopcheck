#!/usr/bin/env node
// One-shot worker for the isolated exact Story Storage cleanup reservation.
// Runs a single tick of createStoryVideoCleanupTick bound to the durable
// reservation via lib/server/story-video-cleanup-repository.ts, then exits.
// It never loops and never retries: the reservation burns on claim, and an
// unconfirmed outcome is HELD for human review, never replayed.
//
// The live contract (owner-verified Dec 22, 2026), all in schema
// hoopcheck_story_inspection: the claim function
// claim_exact_storage_cleanup_reservation(p_run, p_revision, p_manifest,
// p_claim) RETURNS boolean, and the lifecycle is prepared -> armed ->
// claimed. The binding therefore arms first — binding this dispatch's run
// ID and checked-out revision (STORY_EXACT_CLEANUP_RUN_ID /
// STORY_EXACT_CLEANUP_REVISION, supplied by the workflow from
// github.run_id / github.sha), the pinned manifest hash and an expiration
// — then claims (boolean; never sufficient on its own), then reads the
// claimed reservation back through the authenticated readback, which is
// the only deletion authorization. Completion persists the absence
// receipt server-side and emits it with the outcome below.
//
// Deletion is Storage API only. The service-role credential exists only in
// this process's environment (STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY), is never
// logged, and is accepted only against the exact isolated project origin;
// validateExactStoryCleanupWorkerEnv refuses the production origin and any
// hosted/production process. No scheduler is wired by this script.
import { readFileSync } from "node:fs";
import ts from "typescript";

function moduleUrl(source) {
  return "data:text/javascript;base64," + Buffer.from(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText).toString("base64");
}
const source = (name) => readFileSync(new URL("../lib/server/" + name + ".ts", import.meta.url), "utf8");
const deletionCleanupUrl = moduleUrl(source("account-deletion-cleanup"));
const tickUrl = moduleUrl(source("story-video-cleanup")
  .replace('"./account-deletion-cleanup"', JSON.stringify(deletionCleanupUrl)));
const repositoryUrl = moduleUrl(source("story-video-cleanup-repository"));
const { createStoryVideoCleanupTick } = await import(tickUrl);
const {
  createExactStoryCleanupRepository,
  validateExactStoryCleanupWorkerEnv,
  EXACT_STORY_CLEANUP_MANIFEST_SHA256,
  EXACT_STORY_CLEANUP_ARM_TTL_MS,
} = await import(repositoryUrl);

// Minimal Supabase-shaped admin surface over fetch: exactly the capabilities
// the tick and repository use (schema-scoped PostgREST RPC for the
// inspection-schema functions, Storage API list + remove), returning
// supabase-js shaped { data, error } results.
function createFetchAdmin(baseUrl, serviceRoleKey) {
  const baseHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
  async function call(url, init, signal, extraHeaders = {}) {
    try {
      const response = await fetch(url, { ...init, headers: { ...baseHeaders, ...extraHeaders }, signal });
      const text = await response.text();
      if (!response.ok) return { data: null, error: { message: `HTTP ${response.status}` } };
      return { data: text ? JSON.parse(text) : null, error: null };
    } catch (error) {
      return { data: null, error: { message: String(error) } };
    }
  }
  function rpcWithProfile(profileHeaders) {
    return (name, args) => ({
      abortSignal: (signal) => call(`${baseUrl}/rest/v1/rpc/${name}`, {
        method: "POST", body: JSON.stringify(args),
      }, signal, profileHeaders),
    });
  }
  return {
    rpc: rpcWithProfile({}),
    schema(name) {
      // PostgREST selects a non-public schema for RPC via profile headers.
      return { rpc: rpcWithProfile({ "Accept-Profile": name, "Content-Profile": name }) };
    },
    storage: {
      from(bucket) {
        return {
          remove: (paths) => call(`${baseUrl}/storage/v1/object/${bucket}`, {
            method: "DELETE", body: JSON.stringify({ prefixes: paths }),
          }),
          list: (prefix, options = {}) => call(`${baseUrl}/storage/v1/object/list/${bucket}`, {
            method: "POST",
            body: JSON.stringify({
              prefix,
              limit: options.limit ?? 100,
              offset: options.offset ?? 0,
              ...(options.search ? { search: options.search } : {}),
            }),
          }),
        };
      },
    },
  };
}

const failures = validateExactStoryCleanupWorkerEnv(process.env);
if (failures.length) {
  for (const failure of failures) console.error("HOLD " + failure);
  process.exit(1);
}

// One adapter serves both consumers: the repository uses schema-scoped rpc
// and storage list; the tick uses storage remove.
const admin = createFetchAdmin(
  process.env.STORY_EXACT_CLEANUP_SUPABASE_URL,
  process.env.STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY,
);
let repository;
try {
  const manifestBytes = readFileSync(process.env.STORY_EXACT_CLEANUP_MANIFEST_PATH);
  repository = createExactStoryCleanupRepository(
    admin,
    manifestBytes,
    EXACT_STORY_CLEANUP_MANIFEST_SHA256,
    {
      run: process.env.STORY_EXACT_CLEANUP_RUN_ID,
      revision: process.env.STORY_EXACT_CLEANUP_REVISION,
      // The arming authorization lapses this far out: one dispatch gets a
      // bounded window to arm, claim, delete and verify, and no longer.
      expiresAt: new Date(Date.now() + EXACT_STORY_CLEANUP_ARM_TTL_MS).toISOString(),
    },
  );
} catch (error) {
  // Manifest hash/structure and approval-shape failures land here, before
  // any network call.
  console.error("HOLD " + String(error));
  process.exit(1);
}

const tick = createStoryVideoCleanupTick(admin, repository, true);

const outcome = await tick(AbortSignal.timeout(120_000));
// The receipt (present only on a completed, absence-verified cleanup whose
// receipt was also persisted server-side) is emitted with the outcome; the
// workflow archives it as the durable execution receipt alongside the
// server-side completed reservation record.
console.log(JSON.stringify({
  outcome,
  manifest_sha256: EXACT_STORY_CLEANUP_MANIFEST_SHA256,
  claim_id: repository.claimId,
  receipt: repository.receipt,
}));
// completed/idle: done. unconfirmed: HELD — a human reviews; never replayed.
process.exit(outcome === "unconfirmed" ? 2 : 0);
