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
  EXACT_STORY_CLEANUP_SCHEMA,
  EXACT_STORY_CLEANUP_CLAIM_FUNCTION,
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
const APPROVAL = { run: "50979241635", revision: "9ce952a2ee56415d86fdb2ee8b5cfec34ac098f8" };

// In-memory stand-in for the LIVE surface only: the single installed claim
// function in hoopcheck_story_inspection, plus the Storage API (list /
// remove). Any other RPC name — including the five functions an earlier
// draft of the binding assumed — answers with an error, exactly as the
// isolated project would. Claim semantics mirror the live lifecycle: the
// reservation starts 'prepared' with no approved run/revision/claim; a
// claim presenting the bound manifest burns it exactly once and returns
// the reservation record.
function fixture({ reservation = {}, reservationManifest, catalogOverrides = {}, removeImpl, claimReturn } = {}) {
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
    approved_run: null, approved_revision: null, claim_id: null,
    claimed_at: null, burned_at: null,
    ...reservation,
  };
  if (reservationManifest !== undefined) row.manifest_sha256 = reservationManifest;
  const calls = { rpc: [], removes: [], lists: [] };
  const reply = (data) => ({ abortSignal: async () => ({ data, error: null }) });
  const replyError = () => ({ abortSignal: async () => ({ data: null, error: { message: "function is not installed" } }) });
  function claim(args) {
    if (row.state !== "prepared" || args.p_manifest !== row.manifest_sha256 ||
        typeof args.p_run !== "string" || !args.p_run ||
        typeof args.p_revision !== "string" || !args.p_revision ||
        typeof args.p_claim !== "string" || !args.p_claim) return reply(null);
    if (row.approved_run !== null &&
        (args.p_run !== row.approved_run || args.p_revision !== row.approved_revision)) return reply(null);
    if (claimReturn !== undefined) return reply(claimReturn);
    row.approved_run = row.approved_run ?? args.p_run;
    row.approved_revision = row.approved_revision ?? args.p_revision;
    row.claim_id = args.p_claim;
    row.state = "claimed";
    row.claimed_at = row.burned_at = new Date().toISOString();
    return reply(structuredClone(row));
  }
  const admin = {
    schema(name) {
      return {
        rpc(fn, args) {
          calls.rpc.push({ schema: name, fn, args });
          if (fn === EXACT_STORY_CLEANUP_CLAIM_FUNCTION) return claim(args);
          return replyError();
        },
      };
    },
    rpc(fn, args) {
      calls.rpc.push({ schema: "public", fn, args });
      return replyError();
    },
    storage: {
      from(name) {
        assert.equal(name, bucket);
        return {
          async list(prefix, options = {}) {
            calls.lists.push({ prefix, search: options.search });
            const data = [];
            for (const [path, entry] of catalog) {
              const slash = path.lastIndexOf("/");
              if (path.slice(0, slash) !== prefix) continue;
              const base = path.slice(slash + 1);
              if (options.search && !base.includes(options.search)) continue;
              data.push({ name: base, id: entry.id });
            }
            return { data, error: null };
          },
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

function setup(options = {}) {
  const fx = fixture(options);
  const bytes = manifestBytes(options.manifestOverrides);
  const hash = fixtureHash(bytes);
  if (options.reservationManifest === undefined) fx.row.manifest_sha256 = hash;
  const repository = createExactStoryCleanupRepository(
    fx.admin, bytes, hash, options.approval ?? APPROVAL,
  );
  return { ...fx, repository, bytes, hash };
}

test("the pinned manifest hash is the reviewed 2026-12-22 value", () => {
  assert.equal(EXACT_STORY_CLEANUP_MANIFEST_SHA256,
    "500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9");
});

test("manifest hash mismatch refuses construction before any RPC", () => {
  const fx = fixture();
  assert.throws(
    () => createExactStoryCleanupRepository(fx.admin, manifestBytes(), EXACT_STORY_CLEANUP_MANIFEST_SHA256, APPROVAL),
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

test("no claim is possible without an approved run, revision and manifest match", async () => {
  // Approval shape is a construction precondition: no run, a malformed
  // revision, or a blank run refuses before any RPC is attempted.
  for (const approval of [
    undefined,
    {},
    { run: "", revision: APPROVAL.revision },
    { run: "has spaces", revision: APPROVAL.revision },
    { run: APPROVAL.run, revision: "" },
    { run: APPROVAL.run, revision: "9ce952a2" },
    { run: APPROVAL.run, revision: "z".repeat(40) },
  ]) {
    const fx = fixture();
    const bytes = manifestBytes();
    fx.row.manifest_sha256 = fixtureHash(bytes);
    assert.throws(() => createExactStoryCleanupRepository(fx.admin, bytes, fixtureHash(bytes), approval));
    assert.deepEqual(fx.calls.rpc, []);
  }
  // Manifest mismatch at the server: the reservation was prepared under a
  // different manifest, so the claim presents a hash the live function
  // does not recognize and nothing is claimed or deleted.
  const { admin, repository, calls, row } = setup({ reservationManifest: "0".repeat(64) });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "idle");
  assert.equal(row.state, "prepared");
  assert.deepEqual(calls.removes, []);
});

test("the claim presents the exact live signature and binds run, revision and claim", async () => {
  const { repository, calls, row, hash } = setup();
  const claimed = await repository.claim(signal);
  assert.ok(claimed);
  assert.equal(calls.rpc.length, 1);
  const [call] = calls.rpc;
  assert.equal(call.schema, EXACT_STORY_CLEANUP_SCHEMA);
  assert.equal(call.schema, "hoopcheck_story_inspection");
  assert.equal(call.fn, EXACT_STORY_CLEANUP_CLAIM_FUNCTION);
  assert.deepEqual(Object.keys(call.args).sort(), ["p_claim", "p_manifest", "p_revision", "p_run"]);
  assert.equal(call.args.p_run, APPROVAL.run);
  assert.equal(call.args.p_revision, APPROVAL.revision);
  assert.equal(call.args.p_manifest, hash);
  assert.equal(call.args.p_claim, repository.claimId);
  assert.equal(row.claim_id, repository.claimId);
  assert.equal(row.approved_run, APPROVAL.run);
  assert.equal(row.approved_revision, APPROVAL.revision);
});

test("happy path deletes exactly the three manifest objects once and records the receipt", async () => {
  const { admin, repository, calls, row, hash } = setup();
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "completed");
  assert.deepEqual([...calls.removes].sort(), manifestObjects.map((o) => o.path).sort());
  // The receipt rides on the claim's persistence plus the worker-emitted
  // record: it names the burned claim, the bound run/revision and the
  // Storage API absence evidence for all three objects.
  const receipt = repository.receipt;
  assert.ok(receipt);
  assert.equal(receipt.receipt, "media_verified");
  assert.equal(receipt.manifest_sha256, hash);
  assert.equal(receipt.claim_id, row.claim_id);
  assert.equal(receipt.run, APPROVAL.run);
  assert.equal(receipt.revision, APPROVAL.revision);
  assert.equal(receipt.verified_absent.length, 3);
  // The only RPC ever called is the one installed live function.
  assert.deepEqual([...new Set(calls.rpc.map((c) => c.fn))], [EXACT_STORY_CLEANUP_CLAIM_FUNCTION]);
  assert.ok(calls.rpc.every((c) => c.schema === "hoopcheck_story_inspection"));
  // One-use: the burned reservation can never be claimed again.
  assert.equal(row.state, "claimed");
  assert.equal(await tick(signal), "idle");
  assert.equal(calls.removes.length, 3);
});

test("version drift in the claim's returned object set stops the cleanup before any deletion", async () => {
  const drifted = manifestObjects.map(({ id, path, version }) => ({ id, path, version }));
  drifted[1] = { ...drifted[1], version: "replaced-version" };
  const { admin, repository, calls } = setup({ reservation: { objects: drifted } });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.deepEqual(calls.removes, []);
  assert.equal(repository.receipt, null);
});

test("a live Storage object ID that diverges from the manifest stops the cleanup", async () => {
  const target = manifestObjects[0];
  const { admin, repository, calls } = setup({
    catalogOverrides: { [target.path]: { id: "00000000-0000-4000-8000-000000000099", version: target.version } },
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.deepEqual(calls.removes, []);
  assert.equal(repository.receipt, null);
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
    assert.equal(repository.receipt, null);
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

test("a claim return that cannot be validated fails closed", async () => {
  const echo = fixtureRowEcho();
  for (const claimReturn of [true, { state: "claimed" }, { ...echo, state: "prepared" }]) {
    const { admin, repository, calls } = setup({ claimReturn });
    const tick = createStoryVideoCleanupTick(admin, repository, true);
    assert.equal(await tick(signal), "unconfirmed");
    assert.deepEqual(calls.removes, []);
    assert.equal(repository.receipt, null);
  }
  function fixtureRowEcho() {
    return {
      job_id: job, owner_id: owner, fence, bucket,
      manifest_sha256: fixtureHash(manifestBytes()), state: "claimed", disposition: "abandoned",
      published: false, upload_expires_at: new Date(Date.now() - 60_000).toISOString(),
      writers_fenced: true, ownerless_job_provenance_required: true,
      provenance: { source: "isolated-smoke", job_id: job },
      eligible_no_earlier_than: "2026-12-22T05:46:20.207Z",
      objects: manifestObjects.map(({ id, path, version }) => ({ id, path, version })),
      claimed_at: new Date().toISOString(), burned_at: new Date().toISOString(),
    };
  }
});

test("an ambiguous removal outcome is held: no receipt, no replay", async () => {
  const { admin, repository, calls, row } = setup({
    removeImpl: async () => ({ data: [], error: null }), // reports success but deletes nothing
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.equal(repository.receipt, null);
  assert.equal(row.state, "claimed"); // burned, held for review — never replayable
  // The post-removal re-read caught the lie after the first object, so
  // exactly one removal was attempted — and it is never repeated.
  assert.equal(calls.removes.length, 1);
  assert.equal(await tick(signal), "idle");
  assert.equal(calls.removes.length, 1);
});

test("worker env contract refuses production and requires the isolated origin plus run and revision", () => {
  const base = {
    STORY_EXACT_CLEANUP_WORKER_ENABLED: "true",
    STORY_EXACT_CLEANUP_SUPABASE_URL: "https://oibsppyngtbfaitlxlvl.supabase.co",
    STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY: "fixture",
    STORY_EXACT_CLEANUP_MANIFEST_PATH: "/tmp/manifest.json",
    STORY_EXACT_CLEANUP_RUN_ID: APPROVAL.run,
    STORY_EXACT_CLEANUP_REVISION: APPROVAL.revision,
  };
  assert.deepEqual(validateExactStoryCleanupWorkerEnv(base), []);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_SUPABASE_URL: "https://ucbdceaieyenljcwlhnj.supabase.co" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_WORKER_ENABLED: "false" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY: "" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_RUN_ID: "" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_RUN_ID: "run-50979" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, STORY_EXACT_CLEANUP_REVISION: "9ce952a2" }).length > 0);
  assert.ok(validateExactStoryCleanupWorkerEnv({ ...base, NODE_ENV: "production" }).length > 0);
});
