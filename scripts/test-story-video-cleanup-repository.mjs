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
const deletionCleanupUrl = moduleUrl(source("account-deletion-cleanup").replace('"./account-deletion-orchestrator.ts"', JSON.stringify(moduleUrl(source("account-deletion-orchestrator")))));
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
  EXACT_STORY_CLEANUP_ARM_FUNCTION,
  EXACT_STORY_CLEANUP_CLAIM_FUNCTION,
  EXACT_STORY_CLEANUP_READBACK_FUNCTION,
  EXACT_STORY_CLEANUP_COMPLETE_FUNCTION,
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
const APPROVAL = {
  run: "50979241635",
  revision: "9ce952a2ee56415d86fdb2ee8b5cfec34ac098f8",
  expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
};

// In-memory stand-in for the LIVE surface only, reproducing the actual
// installed contract (owner-verified Dec 22, 2026):
//   - the lifecycle is prepared -> armed -> claimed (-> completed);
//   - arm binds (run, revision, manifest, expiration) and returns boolean;
//   - claim consumes the arming and returns boolean — never a record;
//   - the authenticated readback returns the claimed reservation record
//     with its prerequisite evidence;
//   - complete persists the receipt and returns boolean.
// Any other RPC name — including the five functions an earlier draft of
// the binding assumed, and the record-returning claim that draft expected
// — answers with an error, exactly as the isolated project would.
function fixture({
  reservation = {}, reservationManifest, catalogOverrides = {},
  removeImpl, armImpl, claimImpl, readbackImpl, completeImpl,
  mutateAfterArm, mutateAfterClaim,
} = {}) {
  const catalog = new Map(manifestObjects.map((o) => [o.path, { id: o.id, version: o.version }]));
  for (const [path, value] of Object.entries(catalogOverrides)) {
    if (value === null) catalog.delete(path); else catalog.set(path, value);
  }
  const uploadExpiresAt = new Date(Date.now() - 60_000).toISOString();
  const row = {
    job_id: job, owner_id: owner, fence, bucket,
    manifest_sha256: null, // set by caller to the fixture hash
    state: "prepared",
    disposition: "abandoned",
    published: false,
    upload_expires_at: uploadExpiresAt,
    latest_upload_issued_at: new Date(Date.parse(uploadExpiresAt) - 30_000).toISOString(),
    writers_fenced: true,
    ownerless_job_provenance_required: true,
    provenance: { source: "isolated-smoke", job_id: job },
    eligible_no_earlier_than: "2026-12-22T05:46:20.207Z",
    objects: manifestObjects.map(({ id, path, version }) => ({ id, path, version })),
    armed_run: null, armed_revision: null, armed_at: null, armed_expires_at: null,
    claim_id: null, claimed_at: null, burned_at: null,
    receipt: null,
    ...reservation,
  };
  if (reservationManifest !== undefined) row.manifest_sha256 = reservationManifest;
  const calls = { rpc: [], removes: [], lists: [] };
  const reply = (data) => ({ abortSignal: async () => ({ data, error: null }) });
  const replyError = () => ({ abortSignal: async () => ({ data: null, error: { message: "function is not installed" } }) });
  const now = () => Date.now();

  function arm(args) {
    if (armImpl) return armImpl(args, row);
    if (args.p_manifest !== row.manifest_sha256) return reply(false);
    const expires = Date.parse(args.p_expires_at);
    if (!Number.isFinite(expires) || expires <= now()) return reply(false);
    if (row.state === "prepared") {
      row.armed_run = args.p_run;
      row.armed_revision = args.p_revision;
      row.armed_at = new Date().toISOString();
      row.armed_expires_at = args.p_expires_at;
      row.state = "armed";
      if (mutateAfterArm) mutateAfterArm(row);
      return reply(true);
    }
    if (row.state === "armed" && row.armed_run === args.p_run && row.armed_revision === args.p_revision) {
      // Same dispatch: idempotent re-arm / refresh of a lapsed window.
      row.armed_at = new Date().toISOString();
      row.armed_expires_at = args.p_expires_at;
      if (mutateAfterArm) mutateAfterArm(row);
      return reply(true);
    }
    return reply(false);
  }

  function claim(args) {
    if (claimImpl) return claimImpl(args, row);
    if (row.state !== "armed" || args.p_manifest !== row.manifest_sha256 ||
        args.p_run !== row.armed_run || args.p_revision !== row.armed_revision ||
        Date.parse(row.armed_expires_at) <= now() ||
        Date.parse(row.eligible_no_earlier_than) > now() ||
        typeof args.p_claim !== "string" || !args.p_claim) return reply(false);
    row.claim_id = args.p_claim;
    row.state = "claimed";
    row.claimed_at = row.burned_at = new Date().toISOString();
    if (mutateAfterClaim) mutateAfterClaim(row);
    return reply(true);
  }

  function readback(args) {
    if (readbackImpl) return readbackImpl(args, row);
    if (row.state !== "claimed" || args.p_manifest !== row.manifest_sha256 ||
        args.p_claim !== row.claim_id) return reply(null);
    return reply(structuredClone(row));
  }

  function complete(args) {
    if (completeImpl) return completeImpl(args, row);
    if (row.state !== "claimed" || args.p_manifest !== row.manifest_sha256 ||
        args.p_claim !== row.claim_id || !args.p_receipt ||
        args.p_receipt.receipt !== "media_verified" ||
        args.p_receipt.manifest_sha256 !== row.manifest_sha256 ||
        args.p_receipt.claim_id !== row.claim_id) return reply(false);
    row.state = "completed";
    row.receipt = structuredClone(args.p_receipt);
    return reply(true);
  }

  const admin = {
    schema(name) {
      return {
        rpc(fn, args) {
          calls.rpc.push({ schema: name, fn, args });
          if (fn === EXACT_STORY_CLEANUP_ARM_FUNCTION) return arm(args);
          if (fn === EXACT_STORY_CLEANUP_CLAIM_FUNCTION) return claim(args);
          if (fn === EXACT_STORY_CLEANUP_READBACK_FUNCTION) return readback(args);
          if (fn === EXACT_STORY_CLEANUP_COMPLETE_FUNCTION) return complete(args);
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

test("no RPC is possible without an approved run, revision and arming expiration", async () => {
  // Approval shape is a construction precondition: no run, a malformed
  // revision, or a missing/unparseable expiration refuses before any RPC.
  for (const approval of [
    undefined,
    {},
    { run: "", revision: APPROVAL.revision, expiresAt: APPROVAL.expiresAt },
    { run: "has spaces", revision: APPROVAL.revision, expiresAt: APPROVAL.expiresAt },
    { run: APPROVAL.run, revision: "", expiresAt: APPROVAL.expiresAt },
    { run: APPROVAL.run, revision: "9ce952a2", expiresAt: APPROVAL.expiresAt },
    { run: APPROVAL.run, revision: "z".repeat(40), expiresAt: APPROVAL.expiresAt },
    { run: APPROVAL.run, revision: APPROVAL.revision },
    { run: APPROVAL.run, revision: APPROVAL.revision, expiresAt: "" },
    { run: APPROVAL.run, revision: APPROVAL.revision, expiresAt: "not-a-date" },
  ]) {
    const fx = fixture();
    const bytes = manifestBytes();
    fx.row.manifest_sha256 = fixtureHash(bytes);
    assert.throws(() => createExactStoryCleanupRepository(fx.admin, bytes, fixtureHash(bytes), approval));
    assert.deepEqual(fx.calls.rpc, []);
  }
  // Manifest mismatch at the server: the reservation was prepared under a
  // different manifest, so the arm presents a hash the live function does
  // not recognize and nothing is armed, claimed or deleted.
  const { admin, repository, calls, row } = setup({ reservationManifest: "0".repeat(64) });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "idle");
  assert.equal(row.state, "prepared");
  assert.deepEqual(calls.removes, []);
});

test("the flow presents the exact live signatures: arm, boolean claim, readback, complete", async () => {
  const { admin, repository, calls } = setup();
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "completed");
  const sequence = calls.rpc.map((c) => c.fn);
  assert.equal(sequence[0], EXACT_STORY_CLEANUP_ARM_FUNCTION);
  assert.equal(sequence[1], EXACT_STORY_CLEANUP_CLAIM_FUNCTION);
  assert.equal(sequence[2], EXACT_STORY_CLEANUP_READBACK_FUNCTION);
  assert.equal(sequence[sequence.length - 1], EXACT_STORY_CLEANUP_COMPLETE_FUNCTION);
  // Only the four contract functions are ever called, all schema-scoped.
  assert.deepEqual([...new Set(sequence)].sort(), [
    EXACT_STORY_CLEANUP_ARM_FUNCTION,
    EXACT_STORY_CLEANUP_CLAIM_FUNCTION,
    EXACT_STORY_CLEANUP_COMPLETE_FUNCTION,
    EXACT_STORY_CLEANUP_READBACK_FUNCTION,
  ].sort());
  assert.ok(calls.rpc.every((c) => c.schema === EXACT_STORY_CLEANUP_SCHEMA));
  assert.equal(EXACT_STORY_CLEANUP_SCHEMA, "hoopcheck_story_inspection");
  const arm = calls.rpc.find((c) => c.fn === EXACT_STORY_CLEANUP_ARM_FUNCTION);
  assert.deepEqual(Object.keys(arm.args).sort(), ["p_expires_at", "p_manifest", "p_revision", "p_run"]);
  assert.equal(arm.args.p_run, APPROVAL.run);
  assert.equal(arm.args.p_revision, APPROVAL.revision);
  assert.equal(arm.args.p_expires_at, APPROVAL.expiresAt);
  const claim = calls.rpc.find((c) => c.fn === EXACT_STORY_CLEANUP_CLAIM_FUNCTION);
  assert.deepEqual(Object.keys(claim.args).sort(), ["p_claim", "p_manifest", "p_revision", "p_run"]);
  assert.equal(claim.args.p_claim, repository.claimId);
  const readback = calls.rpc.find((c) => c.fn === EXACT_STORY_CLEANUP_READBACK_FUNCTION);
  assert.deepEqual(Object.keys(readback.args).sort(), ["p_claim", "p_manifest"]);
  assert.equal(readback.args.p_claim, repository.claimId);
});

test("happy path deletes exactly the three manifest objects once and persists the receipt", async () => {
  const { admin, repository, calls, row, hash } = setup();
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "completed");
  assert.deepEqual([...calls.removes].sort(), manifestObjects.map((o) => o.path).sort());
  // The durable receipt is persisted server-side on the reservation AND
  // exposed by the repository: it names the burned claim, the bound
  // run/revision and independent per-object absence evidence.
  const receipt = repository.receipt;
  assert.ok(receipt);
  assert.equal(receipt.receipt, "media_verified");
  assert.equal(receipt.manifest_sha256, hash);
  assert.equal(receipt.claim_id, row.claim_id);
  assert.equal(receipt.run, APPROVAL.run);
  assert.equal(receipt.revision, APPROVAL.revision);
  assert.equal(receipt.verified_absent.length, 3);
  for (const entry of receipt.verified_absent) {
    assert.equal(entry.absent, true);
    assert.ok(Number.isFinite(Date.parse(entry.checked_at)));
  }
  assert.equal(row.state, "completed");
  assert.deepEqual(row.receipt, JSON.parse(JSON.stringify(receipt)));
  // One-use across the whole lifecycle: a second dispatch can neither
  // re-arm nor re-claim the consumed reservation.
  assert.equal(await tick(signal), "idle");
  assert.equal(calls.removes.length, 3);
});

test("an unarmed reservation — armed to another dispatch — cannot be claimed or deleted", async () => {
  const { admin, repository, calls, row } = setup({
    reservation: {
      state: "armed",
      armed_run: "11111111111",
      armed_revision: "a".repeat(40),
      armed_at: new Date().toISOString(),
      armed_expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    },
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "idle");
  // The arm refusal short-circuits: the claim is never even presented.
  assert.deepEqual(calls.rpc.map((c) => c.fn), [EXACT_STORY_CLEANUP_ARM_FUNCTION]);
  assert.deepEqual(calls.removes, []);
  assert.equal(row.state, "armed");
  assert.equal(row.armed_run, "11111111111");
  assert.equal(repository.receipt, null);
});

test("a false claim boolean after successful arming is held, never treated as success", async () => {
  const { admin, repository, calls, row } = setup({
    claimImpl: () => ({ abortSignal: async () => ({ data: false, error: null }) }),
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.deepEqual(calls.removes, []);
  assert.equal(repository.receipt, null);
  // The reservation stays armed under our binding — not consumed by us.
  assert.equal(row.state, "armed");
  assert.equal(row.claim_id, null);
});

test("a non-boolean claim return — the record shape an earlier draft expected — fails closed", async () => {
  const { admin, repository, calls } = setup({
    claimImpl: (args, row) => ({
      abortSignal: async () => ({
        data: { state: "claimed", job_id: row.job_id, claim_id: args.p_claim },
        error: null,
      }),
    }),
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.deepEqual(calls.removes, []);
  assert.equal(repository.receipt, null);
});

test("a true claim boolean alone never authorizes deletion: the readback is required", async () => {
  // Readback errors (function absent/divergent) after a successful claim.
  const errored = setup({
    readbackImpl: () => ({ abortSignal: async () => ({ data: null, error: { message: "function is not installed" } }) }),
  });
  const tickA = createStoryVideoCleanupTick(errored.admin, errored.repository, true);
  assert.equal(await tickA(signal), "unconfirmed");
  assert.deepEqual(errored.calls.removes, []);
  assert.equal(errored.repository.receipt, null);
  assert.equal(errored.row.state, "claimed"); // burned by the claim, held for review
  // Readback returns nothing readable for this claim.
  const empty = setup({
    readbackImpl: () => ({ abortSignal: async () => ({ data: null, error: null }) }),
  });
  const tickB = createStoryVideoCleanupTick(empty.admin, empty.repository, true);
  assert.equal(await tickB(signal), "unconfirmed");
  assert.deepEqual(empty.calls.removes, []);
  assert.equal(empty.repository.receipt, null);
});

test("expired authorization stops the cleanup at arming and at claim", async () => {
  // A lapsed expiration cannot arm at all.
  const lapsed = setup({
    approval: { ...APPROVAL, expiresAt: new Date(Date.now() - 60_000).toISOString() },
  });
  const tickA = createStoryVideoCleanupTick(lapsed.admin, lapsed.repository, true);
  assert.equal(await tickA(signal), "idle");
  assert.equal(lapsed.row.state, "prepared");
  assert.deepEqual(lapsed.calls.removes, []);
  // The authorization lapses between arming and claiming: the claim
  // boolean comes back false and the outcome is held, not idle, not done.
  const midFlight = setup({
    mutateAfterArm: (row) => {
      row.armed_expires_at = new Date(Date.now() - 1_000).toISOString();
    },
  });
  const tickB = createStoryVideoCleanupTick(midFlight.admin, midFlight.repository, true);
  assert.equal(await tickB(signal), "unconfirmed");
  assert.equal(midFlight.row.state, "armed");
  assert.equal(midFlight.row.claim_id, null);
  assert.deepEqual(midFlight.calls.removes, []);
  assert.equal(midFlight.repository.receipt, null);
});

test("readback evidence failures stop the cleanup before any deletion", async () => {
  for (const [label, options] of [
    ["published", { reservation: { published: true } }],
    ["writers unfenced", { reservation: { writers_fenced: false } }],
    ["upload window still open", { reservation: { upload_expires_at: new Date(Date.now() + 60_000).toISOString() } }],
    ["issuance after window close (unsettled)", {
      reservation: { latest_upload_issued_at: new Date(Date.now() - 30_000).toISOString() },
    }],
    ["provenance missing", { reservation: { provenance: null } }],
    ["object version drift in the readback", {
      reservation: {
        objects: manifestObjects.map(({ id, path, version }, i) => (
          i === 1 ? { id, path, version: "replaced-version" } : { id, path, version }
        )),
      },
    }],
    ["arming lapsed by readback time", {
      mutateAfterClaim: (row) => {
        row.armed_expires_at = new Date(Date.now() - 1_000).toISOString();
      },
    }],
  ]) {
    const { admin, repository, calls } = setup(options);
    const tick = createStoryVideoCleanupTick(admin, repository, true);
    assert.equal(await tick(signal), "unconfirmed", label);
    assert.deepEqual(calls.removes, [], label);
    assert.equal(repository.receipt, null, label);
  }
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

test("an ambiguous removal outcome is held: no receipt, no completion, no replay", async () => {
  const { admin, repository, calls, row } = setup({
    removeImpl: async () => ({ data: [], error: null }), // reports success but deletes nothing
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  assert.equal(repository.receipt, null);
  // Completion was never recorded and the reservation stays claimed/held.
  assert.equal(calls.rpc.some((c) => c.fn === EXACT_STORY_CLEANUP_COMPLETE_FUNCTION), false);
  assert.equal(row.state, "claimed");
  assert.equal(row.receipt, null);
  // The post-removal re-read caught the lie after the first object, so
  // exactly one removal was attempted — and it is never repeated.
  assert.equal(calls.removes.length, 1);
  assert.equal(await tick(signal), "idle");
  assert.equal(calls.removes.length, 1);
});

test("completion is never inferred: an unrecorded receipt leaves the outcome unconfirmed", async () => {
  const { admin, repository, calls, row, catalog } = setup({
    completeImpl: () => ({ abortSignal: async () => ({ data: false, error: null }) }),
  });
  const tick = createStoryVideoCleanupTick(admin, repository, true);
  assert.equal(await tick(signal), "unconfirmed");
  // The objects really are gone and absence was verified — but the server
  // refused to persist the receipt, so nothing reports completion.
  assert.equal(catalog.size, 0);
  assert.equal(calls.removes.length, 3);
  assert.equal(repository.receipt, null);
  assert.equal(row.state, "claimed");
  assert.equal(row.receipt, null);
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
