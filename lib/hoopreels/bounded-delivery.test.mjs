import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { issueDeliveryCapability, verifyDeliveryCapability, serveBoundedDelivery } from "./bounded-delivery.mjs";

const key = randomBytes(32), now = 1000;
const post = "11111111-1111-1111-1111-111111111111", fence = "22222222-2222-2222-2222-222222222222";
const viewer = "33333333-3333-3333-3333-333333333333", owner = "44444444-4444-4444-4444-444444444444";
const token = issueDeliveryCapability({ post, fence, viewer, kind: "video" }, key, now);
const bytes = Buffer.from("synthetic video bytes");
const receipt = { reservation: "55555555-5555-5555-5555-555555555555", owner, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
  version: "version-1", path: `reel-processed/${owner}/${post}/${fence}/video.mp4` };
const stream = (data = bytes, version = receipt.version) => ({ version, body: new Response(data).body });

test("capabilities are scoped, authenticated and expire", () => {
  assert.deepEqual(verifyDeliveryCapability(token, key, now), { post, fence, viewer, kind: "video", iat: now, exp: now + 120 });
  for (const [t, k, time] of [[token, key, now - 1], [token, key, now + 120], [token, randomBytes(32), now],
    [token + "x", key, now], [token.replace(/^./, "!"), key, now]]) {
    assert.throws(() => verifyDeliveryCapability(t, k, time));
  }
  assert.throws(() => issueDeliveryCapability({ post, fence, viewer, kind: "other" }, key, now));
  assert.throws(() => issueDeliveryCapability({ post, fence, viewer, kind: "video" }, Buffer.alloc(8), now));
});

test("full and range responses reserve before each immutable read", async () => {
  const events = [];
  const args = { token, key, now, reserve: async claims => { events.push(["reserve", claims.viewer]); return receipt; },
    readImmutable: async r => { events.push(["read", r.version]); return stream(); } };
  const full = await serveBoundedDelivery(args);
  assert.equal(full.status, 200); assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);
  const part = await serveBoundedDelivery({ ...args, range: "bytes=2-5" });
  assert.equal(part.status, 206); assert.equal(part.headers.get("content-range"), `bytes 2-5/${bytes.length}`);
  assert.equal(await part.text(), bytes.subarray(2, 6).toString());
  assert.deepEqual(events.map(e => e[0]), ["reserve", "read", "reserve", "read"]);
  assert.equal((await serveBoundedDelivery({ ...args, range: "bytes=999-" })).status, 416);
});

test("denials and invalid ranges never read; failures never retry", async () => {
  let reservations = 0, reads = 0;
  const args = { token, key, now, reserve: async () => { reservations++; return null; },
    readImmutable: async () => { reads++; return stream(); } };
  await assert.rejects(serveBoundedDelivery({ ...args, range: "bytes=0-1,3-4" }));
  await assert.rejects(serveBoundedDelivery({ ...args, range: "bytes=-4" }));
  await assert.rejects(serveBoundedDelivery({ ...args, token: token + "x" }));
  assert.equal(reservations, 0);
  await assert.rejects(serveBoundedDelivery(args));
  assert.equal(reservations, 1); assert.equal(reads, 0);
  await assert.rejects(serveBoundedDelivery({ ...args, reserve: async () => { reservations++; return receipt; },
    readImmutable: async () => { reads++; throw Error("unavailable"); } }));
  assert.equal(reservations, 2); assert.equal(reads, 1);
});

test("wrong path, version, size and hash fail closed", async () => {
  const run = (r, s) => serveBoundedDelivery({ token, key, now, reserve: async () => r, readImmutable: async () => s });
  await assert.rejects(run({ ...receipt, path: "other" }, stream()));
  await assert.rejects(run(receipt, stream(bytes, "changed")));
  await assert.rejects(run(receipt, stream(Buffer.concat([bytes, Buffer.from("x")]))));
  await assert.rejects(run(receipt, stream(bytes.subarray(1))));
  await assert.rejects(run(receipt, stream(Buffer.alloc(bytes.length))));
});

test("SQL candidate stays dark, transactional, private and non-refunding", async () => {
  const sql = await readFile(new URL("../../supabase/candidates/reel_bounded_delivery_reservation_review_only.sql", import.meta.url), "utf8");
  assert.match(sql, /ROLLBACK;\s*$/);
  assert.doesNotMatch(sql.replace(/--[^\n]*/g, ""), /\bCOMMIT\b/i);
  assert.match(sql, /enabled boolean NOT NULL DEFAULT false/);
  assert.match(sql, /bytes_reserved bigint NOT NULL DEFAULT 0/);
  assert.match(sql, /bounded_delivery_config WHERE singleton FOR UPDATE/);
  assert.match(sql, /cost:=2\*n/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.reserve_bounded_reel_delivery\(uuid,uuid,uuid,text\) TO service_role/);
});


import { createBoundedReadGuard } from "./bounded-read-guard.mjs";
import { createBoundedReelStorageReader } from "./bounded-storage-reader.mjs";

test("a timed-out operation retains its slot until the underlying work settles", async () => {
  const guard = createBoundedReadGuard({ timeoutMs: 20 });
  let finish, observed;
  const pending = guard(signal => { observed = signal; return new Promise(resolve => { finish = resolve; }); });
  await assert.rejects(pending);
  assert.equal(observed.aborted, true);
  await assert.rejects(guard(async () => "overlap"));
  finish("settled");
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(await guard(async () => "available"), "available");
  assert.throws(() => createBoundedReadGuard({ maxConcurrent: 3 }));
  assert.throws(() => createBoundedReadGuard({ timeoutMs: 15001 }));
});

test("client cancellation prevents a late reservation from starting a read", async () => {
  const controller = new AbortController();
  let finish, reads = 0;
  const pending = serveBoundedDelivery({ token, key, now, signal: controller.signal,
    reserve: () => new Promise(resolve => { finish = resolve; }),
    readImmutable: async () => { reads++; return stream(); } });
  await Promise.resolve();
  controller.abort();
  await assert.rejects(pending);
  finish(receipt);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(reads, 0);
});

function storageFixture({ status = "ENABLED", change = false, wrongVersion = false } = {}) {
  let infoCalls = 0, downloads = 0;
  const row = { id: "66666666-6666-6666-6666-666666666666", bucket_id: "hoopfeed-private-videos",
    name: receipt.path, version: receipt.version, is_versioned: true, is_delete_marker: false,
    archived_at: null, size: bytes.length, content_type: "video/mp4", content_encoding: "identity",
    updated_at: "2027-01-01T00:00:00.123456Z" };
  const fetchStorage = async (url, options) => {
    const u = new URL(url);
    assert.equal(u.origin, "https://ucbdceaieyenljcwlhnj.supabase.co");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    assert.equal(options.signal.aborted, false);
    let response;
    if (u.pathname === "/storage/v1/bucket/hoopfeed-private-videos") {
      response = Response.json({ id: row.bucket_id, public: false, versioning_status: status });
    } else if (u.pathname === "/storage/v1/object/info/authenticated/" + row.bucket_id + "/" + receipt.path) {
      infoCalls++;
      if (u.search) assert.equal(u.searchParams.get("versionId"), receipt.version);
      response = Response.json({ ...row, ...(wrongVersion || (change && infoCalls > 2) ? { version: "other" } : {}) });
    } else {
      assert.equal(u.pathname, "/storage/v1/object/authenticated/" + row.bucket_id + "/" + receipt.path);
      assert.equal(u.searchParams.get("versionId"), receipt.version);
      downloads++;
      response = new Response(bytes, { headers: { "Content-Type": row.content_type, "Content-Length": String(bytes.length) } });
    }
    Object.defineProperty(response, "url", { value: url });
    return response;
  };
  return { fetchStorage, downloads: () => downloads };
}
const prodOrigin = "https://ucbdceaieyenljcwlhnj.supabase.co";
test("version reader requires a pinned, private, versioned bucket and exact object", async () => {
  const fixture = storageFixture(), signal = new AbortController().signal;
  assert.throws(() => createBoundedReelStorageReader({ origin: prodOrigin, fetchStorage: fixture.fetchStorage }));
  assert.throws(() => createBoundedReelStorageReader({ origin: "https://other.invalid", approved: true, fetchStorage: fixture.fetchStorage }));
  const reader = createBoundedReelStorageReader({ origin: prodOrigin, approved: true, fetchStorage: fixture.fetchStorage });
  const response = await serveBoundedDelivery({ token, key, now, reserve: async () => receipt, readImmutable: reader, signal });
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  assert.equal(fixture.downloads(), 1);
  for (const options of [{ status: "DISABLED" }, { status: "SUSPENDED" }, { wrongVersion: true }]) {
    const f = storageFixture(options);
    const read = createBoundedReelStorageReader({ origin: prodOrigin, approved: true, fetchStorage: f.fetchStorage });
    await assert.rejects(read(receipt, { signal }));
    assert.equal(f.downloads(), 0);
  }
});
test("a changed version during download never reaches the caller", async () => {
  const f = storageFixture({ change: true });
  const read = createBoundedReelStorageReader({ origin: prodOrigin, approved: true, fetchStorage: f.fetchStorage });
  await assert.rejects(serveBoundedDelivery({ token, key, now, reserve: async () => receipt, readImmutable: read }));
  assert.equal(f.downloads(), 1);
});

test("bounded cutover holds the direct signed-URL issuer", async () => {
  const catalog = await readFile(new URL("./storage-reel-catalog.ts", import.meta.url), "utf8");
  const guard = catalog.indexOf('process.env.HOOPREELS_BOUNDED_DELIVERY_ENABLED==="true"');
  const signing = catalog.indexOf("createSignedUrl(");
  assert.ok(guard >= 0 && signing > guard);
  assert.match(catalog.slice(guard, signing), /throw Error\("Direct Storage Reel delivery held"\)/);
});
