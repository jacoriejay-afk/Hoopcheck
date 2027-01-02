import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { GET as bootstrap } from "../../mobile/bootstrap/route";
import { assuranceForVerifiedUser } from "../../../../lib/auth/mfa-core";
import { privacyMediaIssueAllowed } from "../../../../lib/server/follow-content-privacy";
import { readStorageReelManifest } from "../../../../lib/hoopreels/storage-reel-catalog";
import { verifyDeliveryCapability, serveBoundedDelivery } from "../../../../lib/hoopreels/bounded-delivery.mjs";
import { createBoundedReelStorageReader } from "../../../../lib/hoopreels/bounded-storage-reader.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const ORIGIN = "https://ucbdceaieyenljcwlhnj.supabase.co";
const denied = (status: number) => NextResponse.json({ error: "Reel delivery unavailable." }, {
  status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
});

// Dormant until the independently reviewed hosting, Storage, database and client
// release is qualified. No catalog currently issues these capabilities.
export async function GET(request: Request) {
  if (process.env.HOOPREELS_BOUNDED_DELIVERY_ENABLED !== "true" ||
      process.env.HOOPREELS_BOUNDED_STORAGE_READER_VERIFIED !== "true" ||
      process.env.HOOPREELS_STORAGE_DELIVERY_ENABLED !== "true" ||
      process.env.HOOPREELS_CATALOG_ACCEPTED !== "true" ||
      process.env.HOOPREELS_DURABLE_PUBLICATION_ENABLED !== "true") return denied(503);
  const origin = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const encodedKey = process.env.HOOPREELS_BOUNDED_DELIVERY_KEY;
  const bearer = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const capability = request.headers.get("x-hoopcheck-reel-capability");
  const callerOrigin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      (callerOrigin !== null && callerOrigin !== "https://hoopcheck.online")) return denied(403);
  if (origin !== ORIGIN || !publicKey || !serviceKey || !encodedKey ||
      !/^[A-Za-z0-9_-]{43}$/.test(encodedKey)) return denied(503);
  const key = Buffer.from(encodedKey, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== encodedKey) return denied(503);
  if (!bearer || bearer.length > 16384 || !capability) return denied(401);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
  const scopedFetch: typeof fetch = (input, init) => {
    const target = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (target.origin !== ORIGIN) throw Error("Reel target held");
    return fetch(input, { ...init, redirect: "error",
      signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal });
  };
  const scoped = createClient(ORIGIN, publicKey, { global: { fetch: scopedFetch,
    headers: { Authorization: "Bearer " + bearer } }, auth: { autoRefreshToken: false, persistSession: false } });
  const service = createClient(ORIGIN, serviceKey, { global: { fetch: scopedFetch },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  try {
    const claims = verifyDeliveryCapability(capability, key, Math.floor(Date.now() / 1000));
    const jwt = JSON.parse(Buffer.from(bearer.split(".")[1] ?? "", "base64url").toString("utf8"));
    if (jwt.role !== "authenticated" || (jwt.is_anonymous !== undefined && jwt.is_anonymous !== false) ||
        "client_id" in jwt) return denied(403);
    async function authorize() {
      signal.throwIfAborted();
      const [access, verified] = await Promise.all([bootstrap(request), scoped.auth.getUser(bearer)]);
      if (!access.ok || verified.error) throw Error("Reel access held");
      const account = await access.json(), user = verified.data.user;
      if (!user?.email_confirmed_at || user.is_anonymous === true || user.id !== claims.viewer ||
          account?.user?.id !== user.id || account?.entitlements?.canReadHoopFeed !== true ||
          assuranceForVerifiedUser(bearer!, user).required) throw Error("Reel access held");
      const [active, profile, post, blocks, archive] = await Promise.all([
        scoped.rpc("confirm_active_account_session"),
        scoped.from("profiles").select("moderation_status").eq("id", user.id).maybeSingle(),
        scoped.from("feed_posts").select("id,author_id,status,shared_post_id,expires_at,post_kind")
          .eq("id", claims.post).maybeSingle(),
        scoped.from("user_blocks").select("blocked_id").eq("blocker_id", user.id).limit(501),
        scoped.from("feed_post_archives").select("post_id").eq("user_id", user.id).eq("post_id", claims.post).maybeSingle(),
      ]);
      if (active.error || active.data !== true || profile.error || profile.data?.moderation_status !== "normal" ||
          post.error || !post.data || post.data.id !== claims.post || post.data.status !== "approved" ||
          post.data.shared_post_id !== null || post.data.expires_at !== null || post.data.post_kind === "story" ||
          blocks.error || !Array.isArray(blocks.data) || blocks.data.length > 500 ||
          blocks.data.some(b => b.blocked_id === post.data!.author_id) || archive.error || archive.data)
        throw Error("Reel access held");
      if (!await privacyMediaIssueAllowed(service, post.data.author_id, false)) throw Error("Reel access held");
      const manifest = await readStorageReelManifest(service);
      const entry = manifest.find(e => e.postId === claims.post && e.fence === claims.fence && e.ownerId === post.data!.author_id);
      if (!entry) throw Error("Reel access held");
      return entry;
    }
    const initial = await authorize();
    const readImmutable = createBoundedReelStorageReader({ origin: ORIGIN, approved: true,
      fetchStorage: (url: string, init: RequestInit) => {
        if (new URL(url).origin !== ORIGIN) throw Error("Reel target held");
        const headers = new Headers(init.headers);
        headers.set("apikey", serviceKey);
        headers.set("Authorization", "Bearer " + serviceKey);
        return scopedFetch(url, { ...init, headers });
      },
    });
    const response = await serveBoundedDelivery({
      token: capability, key, now: Math.floor(Date.now() / 1000), range: request.headers.get("range"), signal,
      reserve: async (c, options) => {
        const result = await service.rpc("reserve_bounded_reel_delivery", {
          p_post: c.post, p_fence: c.fence, p_viewer: c.viewer, p_kind: c.kind,
        }).abortSignal(options.signal);
        const r = result.data;
        if (result.error || !r || r.owner !== initial.ownerId ||
            r.version !== (c.kind === "video" ? initial.videoVersion : initial.thumbnailVersion)) return null;
        return r;
      },
      readImmutable,
    });
    // Recheck authorization and the durable source after all Storage I/O.
    if (JSON.stringify(await authorize()) !== JSON.stringify(initial)) return denied(403);
    if (Math.floor(Date.now() / 1000) >= claims.exp) return denied(403);
    return response;
  } catch {
    return denied(503);
  } finally {
    key.fill(0);
  }
}
