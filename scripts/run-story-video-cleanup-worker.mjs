#!/usr/bin/env node
// One-shot worker for the isolated exact Story Storage cleanup reservation.
// Runs a single tick of createStoryVideoCleanupTick bound to the durable
// reservation via lib/server/story-video-cleanup-repository.ts, then exits.
// It never loops and never retries: the reservation burns on claim, and an
// unconfirmed outcome is HELD for human review, never replayed.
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
} = await import(repositoryUrl);

// Minimal Supabase-shaped admin surface over fetch: exactly the two
// capabilities the tick and repository use (PostgREST RPC + Storage remove),
// returning supabase-js-shaped { data, error } results.
function createFetchAdmin(baseUrl, serviceRoleKey) {
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
  async function call(url, init, signal) {
    try {
      const response = await fetch(url, { ...init, headers, signal });
      const text = await response.text();
      if (!response.ok) return { data: null, error: { message: `HTTP ${response.status}` } };
      return { data: text ? JSON.parse(text) : null, error: null };
    } catch (error) {
      return { data: null, error: { message: String(error) } };
    }
  }
  return {
    rpc(name, args) {
      return {
        abortSignal: (signal) => call(`${baseUrl}/rest/v1/rpc/${name}`, {
          method: "POST", body: JSON.stringify(args),
        }, signal),
      };
    },
    storage: {
      from(bucket) {
        return {
          remove: (paths) => call(`${baseUrl}/storage/v1/object/${bucket}`, {
            method: "DELETE", body: JSON.stringify({ prefixes: paths }),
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

// One adapter serves both consumers: the repository uses admin.rpc, the
// tick uses admin.storage.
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
  );
} catch (error) {
  // Manifest hash/structure failures land here, before any network call.
  console.error("HOLD " + String(error));
  process.exit(1);
}

const tick = createStoryVideoCleanupTick(admin, repository, true);

const outcome = await tick(AbortSignal.timeout(120_000));
console.log(JSON.stringify({ outcome, manifest_sha256: EXACT_STORY_CLEANUP_MANIFEST_SHA256 }));
// completed/idle: done. unconfirmed: HELD — a human reviews; never replayed.
process.exit(outcome === "unconfirmed" ? 2 : 0);
