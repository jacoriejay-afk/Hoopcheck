// Server-only adapter candidate. No route or worker installs this factory.
// fetchStorage must attach the server credential only to the pinned origin,
// honor the signal and deny redirects. Verify the hosted version API before
// enabling it. This factory never changes bucket settings.
const ORIGIN = "https://ucbdceaieyenljcwlhnj.supabase.co";
const BUCKET = "hoopfeed-private-videos";
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const uuid = new RegExp("^" + UUID + "$");
const pathPattern = new RegExp("^reel-processed/(" + UUID + ")/(" + UUID + ")/(" + UUID + ")/(video\\.mp4|thumbnail\\.jpg)$");
const held = () => Error("Exact Reel storage read held");
const version = v => typeof v === "string" && /^[A-Za-z0-9._:-]{1,256}$/.test(v);
function receiptBinding(receipt) {
  const match = typeof receipt?.path === "string" && pathPattern.exec(receipt.path);
  if (!match || !uuid.test(receipt.owner ?? "") || match[1] !== receipt.owner ||
      !version(receipt.version) || !Number.isSafeInteger(receipt.bytes) || receipt.bytes < 1 ||
      receipt.bytes > (match[4] === "video.mp4" ? 52428800 : 750000)) throw held();
  return { path: receipt.path, version: receipt.version, size: receipt.bytes,
    mime: match[4] === "video.mp4" ? "video/mp4" : "image/jpeg" };
}
function inspect(row, expected) {
  if (!row || !uuid.test(row.id ?? "") || row.bucket_id !== BUCKET || row.name !== expected.path ||
      row.version !== expected.version || row.is_versioned !== true || row.is_delete_marker !== false ||
      row.archived_at !== null || row.size !== expected.size || row.content_type !== expected.mime ||
      typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at)) ||
      (row.content_encoding != null && row.content_encoding !== "identity")) throw held();
  return { id: row.id, time: row.updated_at };
}
async function jsonBounded(response) {
  if (response.headers.get("content-type")?.split(";")[0] !== "application/json" || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw held();
  }
  const reader = response.body.getReader(), buffer = Buffer.alloc(16384);
  let size = 0, chunks = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array) || value.length === 0 || value.length > buffer.length - size || ++chunks > 256) throw held();
      buffer.set(value, size); size += value.length;
    }
    return JSON.parse(buffer.subarray(0, size).toString("utf8"));
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
    buffer.fill(0);
  }
}
export function createBoundedReelStorageReader({ origin, approved = false, fetchStorage } = {}) {
  if (origin !== ORIGIN || approved !== true || typeof fetchStorage !== "function") throw held();
  return async function readImmutable(receipt, { signal } = {}) {
    if (!signal || signal.aborted) throw held();
    const expected = receiptBinding(receipt);
    const path = expected.path.split("/").map(encodeURIComponent).join("/");
    async function get(pathname, versionId) {
      signal.throwIfAborted();
      const url = new URL(pathname, ORIGIN);
      if (versionId) url.searchParams.set("versionId", versionId);
      const r = await fetchStorage(url.toString(), {
        method: "GET", headers: { "Accept-Encoding": "identity" }, redirect: "error", cache: "no-store", signal,
      });
      const encoding = r?.headers?.get("content-encoding");
      if (!r || r.status !== 200 || r.redirected || r.url !== url.toString() ||
          (encoding && encoding !== "identity") || signal.aborted) {
        void r?.body?.cancel().catch(() => {});
        throw held();
      }
      return r;
    }
    async function check() {
      const current = await jsonBounded(await get("/storage/v1/object/info/authenticated/" + BUCKET + "/" + path));
      const exact = await jsonBounded(await get("/storage/v1/object/info/authenticated/" + BUCKET + "/" + path, expected.version));
      signal.throwIfAborted();
      const a = inspect(current, expected), b = inspect(exact, expected);
      if (a.id !== b.id || a.time !== b.time) throw held();
      return a;
    }
    const bucket = await jsonBounded(await get("/storage/v1/bucket/" + BUCKET));
    if (bucket.id !== BUCKET || bucket.public !== false ||
        (bucket.versioning_status ?? bucket.versioningStatus) !== "ENABLED") throw held();
    const before = await check();
    const response = await get("/storage/v1/object/authenticated/" + BUCKET + "/" + path, expected.version);
    if (response.headers.get("content-type")?.split(";")[0] !== expected.mime ||
        response.headers.get("content-length") !== String(expected.size) || !response.body) {
      void response.body?.cancel().catch(() => {});
      throw held();
    }
    // Do not finish the stream if the current binding changed during download.
    // The caller still verifies the exact length and SHA-256 before responding.
    const body = response.body.pipeThrough(new TransformStream({
      async flush() {
        const after = await check();
        if (before.id !== after.id || before.time !== after.time) throw held();
      },
    }), { signal });
    return { version: expected.version, body };
  };
}
