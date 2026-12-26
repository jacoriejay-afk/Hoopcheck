#!/usr/bin/env node
// One-shot worker for the isolated exact Story Storage cleanup reservation.
// Runs a single tick of createStoryVideoCleanupTick bound to the durable
// reservation via lib/server/story-video-cleanup-repository.ts, then exits.
// It never loops and never retries: the reservation burns on claim, and an
// unconfirmed outcome is HELD for human review, never replayed.
//
// The isolated reservation remains parked until an exact owner-reviewed run.
// The installed claim function, kept postgres-only, is
// claim_exact_storage_cleanup_reservation(p_run, p_revision, p_manifest,
// p_claim) RETURNS boolean, and the lifecycle is prepared -> armed ->
// claimed. The binding therefore arms first — binding this dispatch's run
// ID and checked-out revision (STORY_EXACT_CLEANUP_RUN_ID /
// STORY_EXACT_CLEANUP_REVISION, supplied by the workflow from
// github.run_id / github.sha), the pinned manifest hash and an expiration
// — via the exact OIDC relay, whose restricted arm atomically releases only
// the parked CHECK, then claims through the pin-bound wrapper (claim boolean
// alone never sufficient), then reads the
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
import { createHostedStoryCleanupRpc } from "../ops/hoopstories-exact-cleanup/hosted-rpc.mjs";

function moduleUrl(source) {
  return "data:text/javascript;base64," + Buffer.from(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText).toString("base64");
}
const source = (name) => readFileSync(new URL("../lib/server/" + name + ".ts", import.meta.url), "utf8");
const deletionCleanupUrl = moduleUrl(source("account-deletion-cleanup").replace('"./account-deletion-orchestrator.ts"', JSON.stringify(moduleUrl(source("account-deletion-orchestrator")))));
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
// the tick and repository use (schema-scoped protected OIDC relay for the
// inspection-schema lifecycle keys, Storage API list + remove), returning
// supabase-js shaped { data, error } results.
function createFetchAdmin(baseUrl, serviceRoleKey, rpc) {
  const baseHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
  async function call(url, init, signal) {
    try {
      const response = await fetch(url, { ...init, headers: baseHeaders, redirect: 'error', cache: 'no-store', signal: signal ?? AbortSignal.timeout(30000) });
      if (response.url !== url || response.redirected) throw Error('Storage redirect refused');
      const text = await response.text();
      if (!response.ok) return { data: null, error: { message: `HTTP ${response.status}` } };
      return { data: text ? JSON.parse(text) : null, error: null };
    } catch (error) {
      return { data: null, error: { message: 'Exact Story Storage request held' } };
    }
  }
  return {
    rpc() { throw Error('Direct database RPC refused'); },
    schema(name) { return rpc.schema(name); },
    storage: {
      from(bucket) {
        if (bucket !== 'hoopfeed-private-videos') throw Error('Exact Story Storage bucket refused');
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

// Repository RPCs go only through the pinned OIDC relay. The isolated service-role key stays on Storage requests.
let repository, admin;
try {
  const rpc = createHostedStoryCleanupRpc();
  admin = createFetchAdmin(process.env.STORY_EXACT_CLEANUP_SUPABASE_URL, process.env.STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY, rpc);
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
  console.error("HOLD exact Story cleanup source/identity preflight failed");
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
