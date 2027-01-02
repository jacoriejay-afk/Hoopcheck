// Protected, opt-in transport. Importing this module has no side effects.
// The caller supplies already-approved Test credentials and the signed permit.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "../provider/node_modules/@supabase/supabase-js/dist/index.mjs";

const project = "oibsppyngtbfaitlxlvl";
const origin = `https://${project}.supabase.co`;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const digest = "d7b1230106239b464ccf7038d6b5a1142d9caaebbbc6b05db66fae80ee1c96e7";
const buckets = ["hoop-dm-media", "hoopchat-group-private"];
const fail = () => { throw new Error("Protected synthetic fixture held for review"); };
const requireProof = value => { if (!value) fail(); };
const hash = b => createHash("sha256").update(b).digest("hex");
const decode = key => {
  try {
    const parts = key.split(".");
    requireProof(parts.length === 3 && parts.every(p => /^[A-Za-z0-9_-]+$/.test(p)));
    return JSON.parse(Buffer.from(parts[1], "base64url").toString());
  } catch { fail(); }
};
const exactSlots = b => [
  [1, buckets[0], `${b.conversation}/${b.owner}/${b.dmLink}/photo.jpg`, "linked"],
  [2, buckets[0], `${b.conversation}/${b.owner}/${b.dmOrphan}/photo.jpg`, "orphan"],
  [3, buckets[1], `${b.owner}/${b.groupLink}.jpg`, "linked"],
  [4, buckets[1], `${b.owner}/${b.groupOrphan}.jpg`, "orphan"],
];
function validateBinding(b) {
  const keys = ["run","fence","owner","peer","session","conversation","dmMessage","dmLink","dmOrphan","group","groupMessage","groupLink","groupOrphan"];
  requireProof(b && keys.every(k => uuid.test(b[k])) && new Set(keys.map(k => b[k])).size === keys.length &&
    b.scope === "private-media-four-v1" && /^[a-f0-9]{40}$/.test(b.revision) &&
    /^[1-9][0-9]{0,19}$/.test(b.githubRun) && Object.keys(b).length === 16);
}
function clients({ projectOrigin, serviceKey, publicKey, accessToken, fetchImpl = fetch }) {
  requireProof(projectOrigin === origin && typeof fetchImpl === "function");
  const service = decode(serviceKey);
  requireProof(service.role === "service_role" && service.ref === project);
  const scopedFetch = (input, init = {}) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    requireProof(url.origin === origin);
    const timeout = AbortSignal.timeout(15000);
    return fetchImpl(input, { ...init, redirect: "error", cache: "no-store",
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
  const options = { global: { fetch: scopedFetch }, auth: { persistSession: false,
    autoRefreshToken: false, detectSessionInUrl: false } };
  const admin = createClient(origin, serviceKey, options);
  if (!accessToken) return { admin };
  const signed = decode(accessToken), pub = decode(publicKey);
  requireProof(signed.role === "authenticated" && signed.iss === origin + "/auth/v1" &&
    signed.aal === "aal2" && pub.ref === project &&
    (pub.role === "anon" || (publicKey === serviceKey && pub.role === "service_role")));
  const user = createClient(origin, publicKey, { ...options, global: {
    fetch: scopedFetch, headers: { Authorization: `Bearer ${accessToken}` } } });
  return { admin, user, claims: signed };
}
export function createSignedFixture(options) {
  const { binding: b, signature } = options;
  validateBinding(b);
  const { admin, user, claims } = clients(options);
  if (user) requireProof(claims.sub === b.owner && claims.session_id === b.session);
  const expected = exactSlots(b);
  async function control(action, slot = null, receipt = null) {
    const { data, error } = await admin.rpc("hc_private_fixture_control", {
      action, p_run: b.run, p_fence: b.fence, p_slot: slot?.slot ?? null,
      p_id: slot?.id ?? null, p_version: slot?.version ?? null, p_digest: receipt,
    });
    requireProof(!error && data && typeof data === "object");
    return data;
  }
  async function manifest() {
    const m = await control("manifest");
    requireProof(Array.isArray(m.slots) && m.slots.length === 4);
    m.slots.forEach((s, i) => {
      const [n, bucket, path, kind] = expected[i];
      requireProof(s.slot === n && s.bucket === bucket && s.path === path && s.kind === kind &&
        ["pending", "uploaded", "verified", "deleting", "absent"].includes(s.state));
      if (s.state !== "pending") requireProof(uuid.test(s.id) && /^[A-Za-z0-9._:-]{1,256}$/.test(s.version));
    });
    return m;
  }
  async function list(s) {
    const bucket = await admin.storage.getBucket(s.bucket);
    requireProof(!bucket.error && bucket.data?.id === s.bucket && bucket.data.public === false);
    const r = await admin.storage.from(s.bucket).listV2({ prefix: s.path, exactMatch: true,
      noncurrentVersions: "include", deleteMarkers: "include", limit: 2, with_delimiter: false });
    requireProof(!r.error && r.data?.hasNext === false && !r.data.nextCursor &&
      Array.isArray(r.data.objects) && Array.isArray(r.data.folders) && !r.data.folders.length);
    return r.data.objects;
  }
  async function identity(s) {
    const entries = await list(s), e = entries[0];
    requireProof(entries.length === 1 && (e.key ?? e.name) === s.path && e.id === s.id &&
      e.version === s.version && e.archived_at == null && e.is_delete_marker === false);
    const r = await admin.storage.from(s.bucket).info(s.path, { versionId: s.version });
    const i = r.data;
    requireProof(!r.error && i?.id === s.id && i.version === s.version && i.bucketId === s.bucket &&
      (i.name === s.path || i.name === s.path.split("/").at(-1)) &&
      i.archivedAt == null && i.isDeleteMarker === false);
  }
  // Also callable after an interrupted run with the same protected binding.
  // Uncertain identity or an open #2071 permit leaves the journal held.
  async function rollback(afterObjects=null) {
    const h = await control("hold");
    if (h.phase === "retired") return;
    requireProof(h.phase === "rollback");
    const m = await manifest();
    for (const s of m.slots) {
      const entries = await list(s);
      if (s.state === "pending" || s.state === "absent") { requireProof(entries.length === 0); continue; }
      if (entries.length) {
        await identity(s);
        if (s.state !== "deleting") requireProof((await control("intent", s)).intent === true);
        const removed = await admin.storage.from(s.bucket).remove([{ path: s.path, versionId: s.version }]);
        requireProof(!removed.error && Array.isArray(removed.data) && removed.data.length === 1 &&
          removed.data[0].id === s.id && removed.data[0].version === s.version);
      }
      requireProof((await list(s)).length === 0);
      requireProof((await control("absent", s, "independent-storage-absence")).absent === true);
    }
    if(afterObjects) await afterObjects();
    requireProof((await control("retire")).retired === true);
  }
  async function run(qualify) {
    requireProof(user && typeof qualify === "function" && typeof signature === "string" && /^[a-f0-9]{64}$/.test(signature));
    const bytes = Buffer.from((await readFile(new URL("./image.b64", import.meta.url), "utf8")).trim(), "base64");
    requireProof(bytes.length === 633 && hash(bytes) === digest);
    const current = await user.auth.getUser(options.accessToken);
    requireProof(!current.error && current.data.user?.id === b.owner &&
      current.data.user?.email === `hc-private-media-${b.run}@example.test`);
    const initial = await manifest();
    requireProof(initial.phase === "prepared" && initial.slots.every(s => s.state === "pending"));
    try {
      const start = await user.rpc("hc_private_fixture_begin", {
        p_run: b.run, p_fence: b.fence, p_signature: signature,
      });
      requireProof(!start.error && start.data?.started === true);
      for (let index = 0; index < 4; index++) {
        const [, bucket, path] = expected[index];
        const ticket = await user.rpc("hc_private_fixture_upload_ticket", {
          p_run: b.run, p_fence: b.fence, p_slot: index + 1,
        });
        requireProof(!ticket.error && typeof ticket.data === "string" && /^[a-f0-9]{64}$/.test(ticket.data));
        // The one-use, exact-path MAC is never logged. Storage carries it
        // through user_metadata to the elevated final write.
        const uploaded = await user.storage.from(bucket).upload(path, bytes, {
          contentType: "image/jpeg", upsert: false, cacheControl: "0",
          metadata: { hc_fixture_ticket: ticket.data },
        });
        requireProof(!uploaded.error);
        const s = (await manifest()).slots[index];
        requireProof(s.state === "uploaded");
        await identity(s);
        const downloaded = await admin.storage.from(bucket).download(path, { versionId: s.version });
        requireProof(!downloaded.error && downloaded.data);
        const actual = Buffer.from(await downloaded.data.arrayBuffer());
        requireProof(actual.length === 633 && hash(actual) === digest);
        await identity(s);
        requireProof((await control("record", s, digest)).recorded === true);
      }
      const sealed = await manifest();
      requireProof(sealed.phase === "sealed" && sealed.slots.every(s => s.state === "verified"));
      // The separately approved #2071 coordinator must close its own permit
      // before returning. No qualification is dispatched by this module.
      return await qualify();
    } finally {
      await rollback();
    }
  }
  return Object.freeze({ run, rollback });
}
