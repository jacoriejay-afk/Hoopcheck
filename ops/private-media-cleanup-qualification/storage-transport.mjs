// Server-only candidate. No default credential, endpoint or permit issuer.
// The broker must independently authenticate the caller and fence all writers
// before returning a manifest. Never expose this transport to a browser.
const origin = "https://oibsppyngtbfaitlxlvl.supabase.co";
const buckets = new Set(["hoop-dm-media", "hoopchat-group-private"]);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const version = /^[A-Za-z0-9._:-]{1,256}$/;
const fail = () => { throw Error("Protected Storage proof held; reconcile before retry"); };
const check = v => { if (!v) fail(); };

export function createStorageTransport({serviceKey, fetchImpl, assertFence}) {
  // Key validation is an additional destination check, never authentication.
  // The provider validates the actual credential on every request.
  check(typeof serviceKey === "string" && serviceKey.length <= 16384 &&
    typeof fetchImpl === "function" && typeof assertFence === "function");
  const parts = serviceKey.split(".");
  check(parts.length === 3);
  let claims;
  try { claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch { fail(); }
  check(claims?.ref === "oibsppyngtbfaitlxlvl" && claims.role === "service_role" &&
    Number.isFinite(claims.exp) && claims.exp * 1000 > Date.now());
  function urlFor(o, info) {
    check(o && buckets.has(o.bucket) && typeof o.id === "string" && uuid.test(o.id) &&
      typeof o.ownerId === "string" && uuid.test(o.ownerId) &&
      typeof o.runId === "string" && uuid.test(o.runId) &&
      typeof o.version === "string" && version.test(o.version) &&
      typeof o.path === "string" && o.path.length > 0 && o.path.length <= 1024 &&
      !/[\\\x00-\x1f\x7f]/.test(o.path) &&
      o.path.split("/").every(s => s && s !== "." && s !== ".."));
    const path = o.path.split("/").map(encodeURIComponent).join("/");
    const url = new URL((info ? "/storage/v1/object/info/authenticated/" :
      "/storage/v1/object/") + o.bucket + "/" + path, origin);
    url.searchParams.set("versionId", o.version);
    return url.href;
  }
  async function request(binding, o, info) {
    const url = urlFor(o, info);
    check(binding?.project === "oibsppyngtbfaitlxlvl" && binding.ownerId === o.ownerId &&
      binding.runId === o.runId && typeof binding.fence === "string" && uuid.test(binding.fence));
    // Must be an independently verified, durable writer fence, not a local flag.
    const fence = await assertFence(binding, o);
    check(fence?.current === true && fence.frozen === true &&
      fence.writersDrained === true && fence.exclusive === true &&
      fence.objectId === o.id && fence.version === o.version);
    const response = await fetchImpl(url, {
      method: info ? "GET" : "DELETE",
      headers: {apikey: serviceKey, Authorization: "Bearer " + serviceKey},
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000)
    });
    check(!response.redirected && response.url === url);
    return response;
  }
  async function metadata(response) {
    check(response.status === 200 && response.headers.get("content-type")?.split(";")[0] === "application/json");
    const reader = response.body?.getReader();
    check(reader);
    const chunks = []; let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.length; check(size <= 16384);
        chunks.push(Buffer.from(part.value));
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch { fail(); } finally { try { await reader.cancel(); } catch {} }
  }
  async function readIdentity(binding, o) {
    const response = await request(binding, o, true);
    const m = await metadata(response);
    check(m.id === o.id && m.name === o.path && m.bucket_id === o.bucket &&
      m.version === o.version && m.owner_id === o.ownerId &&
      m.archived_at === null && m.is_delete_marker === false);
    return Object.freeze({...o});
  }
  return Object.freeze({
    readIdentity,
    async removeExact(binding, o) {
      await readIdentity(binding, o);
      const response = await request(binding, o, false);
      // An ambiguous response never triggers a path-only fallback or retry.
      check(response.status === 200 || response.status === 204);
      try { await response.body?.cancel(); } catch {}
      return {removed:true, id:o.id, version:o.version};
    }
  });
}
