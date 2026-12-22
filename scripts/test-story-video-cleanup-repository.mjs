import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

function moduleUrl(source) {
  return "data:text/javascript;base64," + Buffer.from(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText).toString("base64");
}
const source = (name) => readFileSync(new URL("../lib/server/" + name + ".ts", import.meta.url), "utf8");
const deletionCleanupUrl = moduleUrl(source("account-deletion-cleanup"));
const { createStoryVideoCleanupTick } = await import(moduleUrl(
  source("story-video-cleanup").replace('"./account-deletion-cleanup"', JSON.stringify(deletionCleanupUrl)),
));
const repositoryModule = await import(moduleUrl(source("story-video-cleanup-repository")));
const {
  createExactStoryCleanupRepository,
  parseExactStoryCleanupManifest,
  validateExactStoryCleanupWorkerEnv,
  EXACT_STORY_CLEANUP_MANIFEST_SHA256,
} = repositoryModule;

// Fixture identity mirrors the reviewed 2026-12-22 manifest's contents. The
// fixture bytes are serialized here, so the fixture hash is computed at
// runtime; only the pinned constant below is asserted against the real
// manifest's independently verified SHA-256.
const owner = "c5a3a04d-3101-425a-beae-24c96011cdba";
const job = "6a2b35de-5e8a-495e-bf9f-d7c366661d24";
const fence = "2615d323-bd79-4bd9-9702-0b7c6564c25a";
const bucket = "hoopfeed-private-videos";
const manifestObjects = [
  { id: "e7d5c453-571e-4b5d-aa3e-ad972a5de0c7", kind: "processed", path: `story-processed/${owner}/${job}/${fence}/video.mp4`, version: "6be10a04-73b9-46ac-be35-46ffd9e704fb" },
  { id: "1fa66374-fc5b-4ee4-934b-6e721b981603", kind: "source", path: `story-quarantine/${owner}/${job}.mp4`, version: "8720ff17-c410-47dd-9842-8cbf13711b17" },
  { id: "c74ee918-992c-4199-8097-5bdeba079b6b", kind: "thumbnail", path: `story-processed/${owner}/${job}/${fence}/thumbnail.jpg`, version: "5e02fe09-47b0-4403-93c9-2855f13f4e19" },
];
function manifestBytes(overrides = {}) {
  return Buffer.from(JSON.stringify({
    job, fence, owner, bucket,
    objects: manifestObjects,
    project: "oibsppyngtbfaitlxlvl",
    eligible_no_earlier_than: "2026-12-22T05:46:20.207Z",
    ownerless_job_provenance_required: true,
    ...overrides,
  }));
}
const fixtureHash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const signal = new AbortController().signal;

// In-memory stand-in for the reservation RPCs and the Storage catalog,
// implementing the same semantics as the candidate SQL: claim burns the
// prepared reservation exactly once, reads are bound to the reserved object
// set, absence is re-read from the catalog, finish completes exactly once.
function fixture({ reservation = {}, catalogOverrides = {}, removeImpl } = {}) {
  const catalog = new Map(manifestObjects.map((o) => [o.path, { id: o.id, version: o.version }]));
  for (const [path, value] of Object.entries(catalogOverrides)) {
    if (value === null) catalog.delete(path); else catalog.set(path, value);
  }
  const row = {
    job_id: job, owner_id: owner, fence, bucket,
    manifest_sha256: null, // set by caller to the fixture hash
    state: "prepared",
    disposition: "abandoned",
    published: false,
    upload_expires_at: new Date(Date.now() - 60_000).toISOString(),
    writers_fenced: true,
    ownerless_job_provenance_required: true,
    provenance: { source: "isolated-smoke", job_id: job },
    eligible_no_earlier_than: "2026-12-22T05:46:20.207Z",
    objects: manifestObjects.map(({ id, path, version }) => ({ id, path, version })),
    claimed_at: null, burned_at: null, receipt: null,
    ...reservation,
  };
  const calls = { rpc: [], removes: [], finishes: 0 };
  const reply = (data) => ({ abortSignal: async () => ({ data, error: null }) });
  const admin = {
    rpc(name, args) {
      calls.rpc.push(name);
      switch (name) {
        case "claim_exact_story_storage_cleanup": {
          if (row.state !== "prepared" || args.p_job !== job || args.p_fence !== fence ||
              args.p_manifest_sha256 !== row.manifest_sha256) return reply(null);
          row.state = "claimed";
          row.claimed_at = row.burned_at = new Date().toISOString();
          return reply(structuredClone(row));
        }
        case "read_exact_story_storage_cleanup": {
          if (row.state !== "claimed") return reply(null);
          return reply(structuredClone(row));
        }
        case "read_exact_story_storage_cleanup_object": {
          if (row.state !== "claimed") return reply(null);
          const current = catalog.get(args.p_path);
          if (!current) return reply(null);
          return reply({ id: current.id, bucket, path: args.p_path, ownerId: owner, catalogOwner: null, version: current.version });
        }
        case "verify_exact_story_storage_cleanup_absence": {
          if (row.state !== "claimed") return reply(null);
          const objects = manifestObjects.map((o) => ({ id: o.id, path: o.path, version: o.version, absent: !catalog.has(o.path) }));
          return reply({ job_id: job, fence, absent: objects.every((o) => o.absent), objects });
        }
        case "finish_exact_story_storage_cleanup": {
          if (row.state !== "claimed" || args.p_receipt?.receipt !== "media_verified") return reply(false);
          row.state = "completed";
          row.receipt = args.p_receipt;
          calls.finishes++;
          return reply(true);
        }
        default:
          return reply(null);
      }
    },
    storage: {
      from(name) {
        assert.equal(name, bucket);
        return {
          async remove(paths) {
            calls.removes.push(...paths);
            if (removeImpl) return removeImpl(paths, catalog);
            for (const path of paths) catalog.delete(path);
            return { data: [], error: null };
          },
        };
      },
    },
  };
  return { admin, row, catalog, calls };
}

function setup(options) {
  const fx = fixture(options);
  const bytes = manifestBytes(options?.manifestOverrides);
  const hash = fixtureHash(bytes);
  fx.row.manifest_sha256 = hash;
  const repository = createExactStoryCleanupRepository(fx.admin, bytes, hash);
  return { ...fx, repository, bytes, hash };
}

test("the pinned manifest hash is the reviewed 2026-12-22 value", () => {
  assert.equal(EXACT_STORY_CLEANUP_MANIFEST_SHA256,
    "500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9");
});

test("manifest hash mismatch refuses construction before any RPC", () => {
  const fx = fixture();
  assert.throws(
    () => createExactStoryCleanupRepository(fx.admin, manifestBytes(), EXACT_STORY_CLEANUP_MANIFEST_SHA256),
    /hash mismatch/,
  );
  assert.deepEqual(fx.calls.rpc, []);
});

test("manifest structure is enforced: project, provenance flag and own-job paths", () => {
  const fx = fixture();
  const wrongProject = manifestBytes({ project: "ucbdceaieyenljcwlhnj" });
  assert.throws(() => parseExactStoryCleanupManifest(wrongProject, fixtureHash(wrongProject)));
  const noProvenance = manifestBytes({ ownerless_job_provenance_required: false });
  assert.throws(() => parseExactStoryCleanupManifest(noProvenance, fixtureHash(noProvenance)));
  const foreignPath = manifestBytes({
    objects: [{ id: manifestObjects[0].id, kind: "processed", version: "v", path: `story-processed/${owner}/00000000-0000-4000-8000-000000000099/${fence}/video.mp4` }],
  });
  assert.throws(() => parseExactStoryCleanupManifest(foreignPath, fixtureHash(foreignPath)));
  assert.deepEqual(fx.calls.rpc, []);
});

test("happy path deletes exactly the three manifest objects once and records the receipt", async () => {
  const { admin, repository, calls, row } = setup();
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "completed");
  assert.deepEqual([...calls.removes].sort(), manifestObjects.map((o) => o.path).sort());
  assert.equal(calls.finishes, 1);
  assert.equal(row.state, "completed");
  assert.equal(row.receipt.receipt, "media_verified");
  assert.equal(row.receipt.manifest_sha256, row.manifest_sha256);
  assert.equal(row.receipt.verified_absent.length, 3);
  // One-use: the burned reservation can never be claimed again.
  assert.equal(await tick(signal), "idle");
  assert.equal(calls.removes.length, 3);
  assert.equal(calls.finishes, 1);
});

test("version drift on any object stops the cleanup before any deletion", async () => {
  const drifted = manifestObjects[1].path;
  const { admin, repository, calls } = setup({
    catalogOverrides: { [drifted]: { id: manifestObjects[1].id, version: "replaced-version" } },
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.deepEqual(calls.removes, []);
  assert.equal(calls.finishes, 0);
});

test("unproven prerequisites (publication, fencing, upload expiry) stop the cleanup", async () => {
  for (const reservation of [
    { published: true },
    { writers_fenced: false },
    { upload_expires_at: new Date(Date.now() + 60_000).toISOString() },
    { provenance: null },
  ]) {
    const { admin, repository, calls } = setup({ reservation });
    const tick = createStoryVideoCleanupTick(admin, repository, true);
    assert.equal(await tick(signal), "unconfirmed");
    assert.deepEqual(calls.removes, []);
    assert.equal(calls.finishes, 0);
  }
});

test("a reservation whose object set diverges from the manifest cannot be claimed", async () => {
  const { admin, repository, calls } = setup({
    reservation: { objects: [{ id: manifestObjects[0].id, path: manifestObjects[0].path, version: "other" }] },
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.deepEqual(calls.removes, []);
});

test("an ambiguous removal outcome is held: no receipt, no replay", async () => {
  const { admin, repository, calls, row } = setup({
    removeImpl: async () => ({ data: [], error: null }), // reports success but deletes nothing
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.equal(calls.finishes, 0);
  assert.equal(row.state, "claimed"); // burned, held for review — never replayable
  assert.equal(await tick(signal), "idle");
});

test("worker env contract refuses production and requires the isolated origin", () => {
  const base = {
    STORY_EXACT_CLEANUP_WORKER_ENABLED: "true",
    STORY_EXACT_CLEANUP_SUPABASE_URL: "https://oibsppyngtbfaitlxlvl.supabase.co",
    STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY: "fixture",
    STORY_EXACT_CLEANUP_MANIFEST_PATH: "/tmp/manifest.json",
  };
  assert.deepEqual(validateExactStoryCleanupWorkerEnv(base), []);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_SUPABASE_URL: "https://ucbdceaieyenljcwlhnj.supabase.co" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_WORKER_ENABLED: "false" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY: "" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, NODE_ENV: "production" }).length > 0);
});
