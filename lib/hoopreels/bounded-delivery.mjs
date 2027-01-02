import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Server-only primitives. The caller must authenticate and authorize the viewer
// before minting a capability. Never expose a Storage URL or the signing key.
const id = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const digest = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const kind = value => value === "video" || value === "poster";
const limit = { video: 52428800, poster: 750000 };
const validKey = key => Buffer.isBuffer(key) && key.length >= 32;
const mac = (payload, key) => createHmac("sha256", key).update("hoopcheck-reel-delivery-v2." + payload).digest();
const fail = () => { throw Error("Reel delivery held"); };
const validClaims = c => c && Object.keys(c).sort().join(",") === "exp,fence,iat,kind,post,viewer" &&
  id(c.post) && id(c.fence) && id(c.viewer) && kind(c.kind) &&
  Number.isSafeInteger(c.iat) && Number.isSafeInteger(c.exp) && c.iat >= 0 && c.exp > c.iat && c.exp - c.iat <= 120;

export function issueDeliveryCapability({ post, fence, viewer, kind: assetKind }, key, now) {
  const claims = { post, fence, viewer, kind: assetKind, iat: now, exp: now + 120 };
  if (!validKey(key) || !validClaims(claims)) fail();
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return payload + "." + mac(payload, key).toString("base64url");
}

export function verifyDeliveryCapability(token, key, now) {
  if (!validKey(key) || !Number.isSafeInteger(now) || typeof token !== "string" || token.length > 1024) fail();
  const parts = token.split(".");
  if (parts.length !== 2 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) fail();
  const [payload, signature] = parts, supplied = Buffer.from(signature, "base64url"), expected = mac(payload, key);
  if (supplied.toString("base64url") !== signature || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) fail();
  const decoded = Buffer.from(payload, "base64url");
  if (decoded.toString("base64url") !== payload) fail();
  let claims;
  try { claims = JSON.parse(decoded.toString("utf8")); } catch { fail(); }
  if (!validClaims(claims) || now < claims.iat || now >= claims.exp) fail();
  return claims;
}

// Only a single byte range is supported. Reserve the whole object even for a
// partial response. Multiple ranges and unbounded suffixes are rejected.
function parseRange(header) {
  if (header == null) return null;
  const match = /^bytes=(\d{1,12})-(\d{0,12})$/.exec(header);
  if (!match) fail();
  const start = Number(match[1]), end = match[2] === "" ? null : Number(match[2]);
  if (!Number.isSafeInteger(start) || (end !== null && (!Number.isSafeInteger(end) || end < start))) fail();
  return { start, end };
}

// reserve must atomically debit the durable budget before returning an exact
// current object receipt. readImmutable must enforce the receipt's version and
// maximum byte count at the storage boundary. No retries or refunds on failure.
export async function serveBoundedDelivery({ token, key, now, range, reserve, readImmutable }) {
  const claims = verifyDeliveryCapability(token, key, now);
  const requested = parseRange(range);
  const receipt = await reserve(claims);
  if (!receipt || !id(receipt.reservation) || !Number.isSafeInteger(receipt.bytes) || receipt.bytes < 1 || receipt.bytes > limit[claims.kind] ||
      !digest(receipt.sha256) || typeof receipt.version !== "string" || !receipt.version || receipt.version.length > 1024 ||
      typeof receipt.path !== "string" || receipt.path !== `reel-processed/${receipt.owner}/${claims.post}/${claims.fence}/${claims.kind === "video" ? "video.mp4" : "thumbnail.jpg"}` || !id(receipt.owner)) fail();
  const stream = await readImmutable(receipt);
  if (!stream || stream.version !== receipt.version || !stream.body?.getReader) {
    await stream?.body?.cancel?.().catch(() => {});
    fail();
  }
  const reader = stream.body.getReader(), chunks = [], hash = createHash("sha256");
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array) || value.byteLength > receipt.bytes - size) fail();
      size += value.byteLength;
      const copy = Buffer.from(value);
      chunks.push(copy);
      hash.update(copy);
    }
    if (size !== receipt.bytes || hash.digest("hex") !== receipt.sha256) fail();
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
  const body = Buffer.concat(chunks, size);
  const headers = { "Cache-Control": "private, no-store", "Content-Type": claims.kind === "video" ? "video/mp4" : "image/jpeg", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff" };
  if (!requested) return new Response(body, { status: 200, headers: { ...headers, "Content-Length": String(size) } });
  if (requested.start >= size) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  const end = Math.min(requested.end ?? size - 1, size - 1), part = body.subarray(requested.start, end + 1);
  return new Response(part, { status: 206, headers: { ...headers, "Content-Length": String(part.length), "Content-Range": `bytes ${requested.start}-${end}/${size}` } });
}
