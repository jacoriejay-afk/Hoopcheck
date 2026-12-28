import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { GET as bootstrap } from "../../mobile/bootstrap/route";
import { issueStorageReelCatalog, readStorageReelManifest, type StorageReelManifestEntry } from "../../../../lib/hoopreels/storage-reel-catalog";
import { muxPilotCatalog } from "../../../../lib/hoopreels/mux-pilot";
import { requestedReelId } from "../../../../lib/hoopreels/share-link";
import { assuranceForVerifiedUser } from "../../../../lib/auth/mfa-core";

import { privacyMediaIssueAllowed } from "../../../../lib/server/follow-content-privacy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const validId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** A curated, read-only catalog linked to existing approved feed_posts.
 * No caller-supplied asset IDs or URLs. Server-only manifest read; no raw storage
 * paths. Same authoritative entitlement resolver as native bootstrap.
 */
export async function GET(request: Request) {
  if (process.env.HOOPREELS_CATALOG_ACCEPTED !== "true" || process.env.HOOPREELS_DURABLE_PUBLICATION_ENABLED !== "true") return reply({ configured: false, posts: [] });
  const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") || "")?.[1];
  if (!token || token.length > 16384) return reply({ error: "Authentication required." }, 401);
  try {
    const params = new URL(request.url).searchParams;
    const hints = params.getAll("post");
    const profileHints = params.getAll("player");
    const player = requestedReelId(profileHints);
    if (profileHints.length && (!player || hints.length)) return reply({ error: "Invalid player highlight collection." }, 400);
    const requested = requestedReelId(hints);
    if (hints.length && !requested) return reply({ error: "Invalid reel link." }, 400);
    const access = await bootstrap(request);
    if (!access.ok) return reply({ error: "Account access could not be verified." }, access.status);
    const account = await access.json();
    if (account?.entitlements?.canReadHoopFeed !== true || !validId(account?.user?.id)) return reply({ error: "Membership required." }, 403);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return reply({ error: "Reels unavailable." }, 503);
    const scoped = createClient(url, key, { global: { headers: { Authorization: "Bearer " + token } }, auth: { autoRefreshToken: false, persistSession: false } });
    const verified = await scoped.auth.getUser(token);
    const user = verified.data.user;
    if (verified.error || !user?.email_confirmed_at || user.id !== account.user.id || user.is_anonymous === true || assuranceForVerifiedUser(token, user).required) return reply({ error: "Account access could not be verified." }, 403);
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.role !== "authenticated" || (claims.is_anonymous !== undefined && claims.is_anonymous !== false) || "client_id" in claims) return reply({ error: "Account access could not be verified." }, 403);
    async function sessionAllowed() {
      const [active, profile] = await Promise.all([
        scoped.rpc("confirm_active_account_session"),
        scoped.from("profiles").select("moderation_status").eq("id", account.user.id).maybeSingle(),
      ]);
      return !active.error && active.data === true && !profile.error && profile.data?.moderation_status === "normal";
    }
    if (!await sessionAllowed()) return reply({ error: "Account access could not be verified." }, 403);
    const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!serviceKey)return reply({error:"Reels unavailable."},503);
    const manifestClient=createClient(url,serviceKey,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
    // Never fall back to a manually configured environment catalog: all
    // signed sources must have current durable consent and review evidence.
    async function readPlayerVisibility() {
      if (!player) return true;
      // The profile RPC remains the authority (public/players-only, role,
      // moderation, and caller visibility), not the requested URL.
      if(typeof account.user.accountType!=="string"||!account.user.accountType||account.user.accountType==="fan")return false;
      if(account.user.accountType==="player"&&player!==account.user.id){
        const connection=await scoped.from("player_contact_requests").select("id").eq("player_id",player).eq("requester_id",account.user.id).eq("status","accepted").limit(1).maybeSingle();
        if(connection.error)throw Error("Player connection unavailable");
        if(!connection.data?.id)return false;
      }
      const r=await scoped.rpc("get_public_player_profile",{p_user_id:player});
      if(r.error||!Array.isArray(r.data)||r.data.length>1)throw Error("Profile visibility unavailable");
      return r.data.length===1 && r.data[0]?.id===player;
    }
    if (!await readPlayerVisibility()) return reply({ configured: true, highlights: [] });
    const storageDelivery=process.env.HOOPREELS_STORAGE_DELIVERY_ENABLED==="true" && request.headers.get("X-HoopCheck-Reel-Delivery")==="storage-v1";
    async function readManifest(){
      if(storageDelivery)return readStorageReelManifest(manifestClient);
      const covers=process.env.HOOPREELS_CUSTOM_COVERS_ENABLED==="true";
      const r=await manifestClient.rpc(covers?"read_durable_reel_catalog_with_covers":"read_durable_reel_catalog");
      if(r.error||!Array.isArray(r.data)||r.data.length>10)throw Error("Reel manifest unavailable");
      const ids=new Set<string>(),assets=new Set<string>(),playbacks=new Set<string>(),jobs=new Set<string>();
      const providerId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{8,120}$/.test(v);
      for(const e of r.data){
        if(!e||Object.keys(e).some(key=>!["postId","assetId","playbackId","moderationJobId","reviewed",...(covers?["coverMs"]:[])].includes(key))||(e.coverMs!==undefined&&(!Number.isSafeInteger(e.coverMs)||e.coverMs<0||e.coverMs>=60000))||!validId(e.postId)||!providerId(e.assetId)||!providerId(e.playbackId)||!providerId(e.moderationJobId)||e.reviewed!==true||ids.has(e.postId)||assets.has(e.assetId)||playbacks.has(e.playbackId)||jobs.has(e.moderationJobId))throw Error("Reel manifest unavailable");
        ids.add(e.postId);assets.add(e.assetId);playbacks.add(e.playbackId);jobs.add(e.moderationJobId);
      }
      return r.data.map(e=>({postId:e.postId,assetId:e.assetId,playbackId:e.playbackId,moderationJobId:e.moderationJobId,reviewed:true,...(covers&&e.coverMs!==undefined?{coverMs:e.coverMs}:{})}));
    }
    const manifest=await readManifest();
    // Validate the entire pilot before narrowing; an exact URL cannot bypass
    // the cap, review checks or the viewer allowlist. Avoid unrelated Mux reads.
    const selected = requested ? manifest.filter(entry => entry.postId.toLowerCase() === requested) : manifest;
    const ids = selected.map(entry => entry.postId);
    async function readVisiblePosts() {
    const postQuery = scoped.from("feed_posts").select("id,author_id,body,created_at,expires_at,post_kind,status,shared_post_id,club_id,womens_club_id,league_id,womens_league_id,profiles:profiles!feed_posts_author_id_fkey(display_name,username,account_type,avatar_url,avatar_moderation_status)")
        .eq("status", "approved").is("shared_post_id", null).in("id", ids).is("expires_at", null).or("post_kind.is.null,post_kind.neq.story");
    const [posts, blocks, archives] = await Promise.all([
      player ? postQuery.eq("author_id",player) : postQuery,
      scoped.from("user_blocks").select("blocked_id").eq("blocker_id", account.user.id).limit(501),
      scoped.from("feed_post_archives").select("post_id").eq("user_id", account.user.id).in("post_id", ids),
    ]);
    if (posts.error || blocks.error || archives.error || !Array.isArray(posts.data) || posts.data.length > ids.length || !Array.isArray(blocks.data) || blocks.data.length > 500 || !Array.isArray(archives.data) || archives.data.length > ids.length || blocks.data.some(row => !row || !validId(row.blocked_id)) || archives.data.some(row => !row || !validId(row.post_id))) throw Error("Reel visibility unavailable");
    const blocked = new Set((blocks.data || []).map(row => row.blocked_id));
    const archived = new Set((archives.data || []).map(row => row.post_id));
    const sourceIds = new Set(ids);
    if (posts.data.some(post => !post || !validId(post.id) || !validId(post.author_id) || !sourceIds.has(post.id)) ||
        new Set(posts.data.map(post=>post.id)).size!==posts.data.length) throw Error("Invalid reel visibility response");
    return posts.data.filter(post => post.status === "approved" && post.shared_post_id === null && post.expires_at === null && post.post_kind !== "story" && (!player || post.author_id===player) && !blocked.has(post.author_id) && !archived.has(post.id));
    }
    async function readIssuablePosts() {
      const before = ids.length ? await readVisiblePosts() : [];
      const gated = new Map<string,string>();
      for (const post of before) {
        if (!await privacyMediaIssueAllowed(manifestClient, post.author_id, false)) throw Error("Reel privacy unavailable");
        gated.set(post.id,post.author_id);
      }
      return ids.length ? (await readVisiblePosts()).filter(post=>gated.get(post.id)===post.author_id) : [];
    }
    const allowed = await readIssuablePosts();
    const visibleIds = new Set(allowed.map(post => post.id));
    const catalog = storageDelivery
      ? await issueStorageReelCatalog(manifestClient,selected.filter(entry=>visibleIds.has(entry.postId)) as StorageReelManifestEntry[],new Map(allowed.map(post=>[post.id,post.author_id])),account.user.id,url)
      : await muxPilotCatalog({...process.env,HOOPREELS_MUX_PILOT_ASSETS:JSON.stringify(selected.filter(entry=>visibleIds.has(entry.postId)))}, account.user.id, undefined, undefined, user.id);
    if (player) {
      if (!catalog.configured || !allowed.length) return reply({configured:catalog.configured,highlights:[]});
      const playable=new Set(catalog.assets.map(source=>source.postId));
      // Profile cards are only navigation hints. Recheck all authority, then
      // return minimal public labels, never signed media or provider identifiers.
      const refreshed=await bootstrap(request);
      if(!refreshed.ok)return reply({error:"Account access could not be verified."},refreshed.status);
      const current=await refreshed.json();
      if(current?.user?.id!==account.user.id||current?.user?.accountType!==account.user.accountType||current?.entitlements?.canReadHoopFeed!==true)return reply({error:"Membership required."},403);
      const reviewed=new Map((await readManifest()).map(e=>[e.postId,JSON.stringify(e)]));
      const stillReviewed=new Set(manifest.filter(e=>reviewed.get(e.postId)===JSON.stringify(e)).map(e=>e.postId));
      const initial=new Set(allowed.map(post=>post.id));
      const latest=await readIssuablePosts();
      if(!await readPlayerVisibility())return reply({configured:true,highlights:[]});
      if(!await sessionAllowed())return reply({error:"Account access could not be verified."},403);
      const visibleReviewed=latest.filter(post=>initial.has(post.id)&&stillReviewed.has(post.id));
      if (!visibleReviewed.some(post=>playable.has(post.id)) && visibleReviewed.some(post=>catalog.unavailablePostIds.includes(post.id)))
        return reply({error:"Reel access could not be verified."},503);
      const highlights=visibleReviewed.filter(post=>playable.has(post.id))
        .sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||a.id.localeCompare(b.id))
        .slice(0,6).map(post=>({id:post.id,caption:typeof post.body==="string"?post.body.slice(0,120).trim():""}));
      return reply({configured:true,highlights});
    }
    if (!catalog.configured || !allowed.length) return reply({ configured: catalog.configured, posts: [] });
    const sources = new Map(catalog.assets.map(source => [source.postId, source]));
    const teamIds = [...new Set(allowed.map(post => post.club_id).filter(Boolean))];
    const womenIds = [...new Set(allowed.map(post => post.womens_club_id).filter(Boolean))];
    const [teams, women] = await Promise.all([
      teamIds.length ? scoped.from("teams").select("id,name").in("id", teamIds) : Promise.resolve({ data: [], error: null }),
      womenIds.length ? scoped.from("womens_teams").select("id,name").in("id", womenIds) : Promise.resolve({ data: [], error: null }),
    ]);
    const teamNames = new Map((teams.error ? [] : teams.data || []).map(row => [row.id, row.name]));
    const womenNames = new Map((women.error ? [] : women.data || []).map(row => [row.id, row.name]));
    if (!await sessionAllowed()) return reply({ error: "Account access could not be verified." }, 403);
    const refreshed = await bootstrap(request);
    if (!refreshed.ok) return reply({ error: "Account access could not be verified." }, refreshed.status);
    const current = await refreshed.json();
    if (current?.user?.id !== account.user.id || current?.entitlements?.canReadHoopFeed !== true) return reply({ error: "Membership required." }, 403);
    // Re-read visibility after asynchronous enrichment and entitlement checks.
    // New blocks, archives, moderation removals and lost RLS access must not
    // inherit a previously prepared signed playback source.
    const initial = new Map(allowed.map(post=>[post.id,post.author_id]));
    const latest = (await readIssuablePosts()).filter(post=>initial.get(post.id)===post.author_id);
    const currentManifest=new Map((await readManifest()).map(e=>[e.postId,JSON.stringify(e)]));
    const stillReviewed=new Set(manifest.filter(e=>currentManifest.get(e.postId)===JSON.stringify(e)).map(e=>e.postId));
    // The final visibility read is asynchronous; recheck the session before
    // returning any previously signed playback URL.
    if (!await sessionAllowed()) return reply({ error: "Account access could not be verified." }, 403);
    const visibleReviewed = latest.filter(post=>stillReviewed.has(post.id));
    const result = visibleReviewed.filter(post=>sources.has(post.id)).map(post => {
      const teamId = post.club_id || post.womens_club_id;
      const name = post.club_id ? teamNames.get(post.club_id) : womenNames.get(post.womens_club_id);
      return {
        id:post.id,author_id:post.author_id,body:post.body,created_at:post.created_at,
        expires_at:post.expires_at,post_kind:post.post_kind,status:post.status,shared_post_id:post.shared_post_id,
        club_id:post.club_id,womens_club_id:post.womens_club_id,league_id:post.league_id,womens_league_id:post.womens_league_id,
        image_url: null, image_urls: null, video_url: null, poll_options: null,
        profiles: Array.isArray(post.profiles) ? post.profiles[0] || null : post.profiles,
        reel_source: sources.get(post.id),
        reel_team: teamId && typeof name === "string" && name.trim() ? { id: teamId, name, women: !post.club_id } : null,
      };
    });
    // Don't turn a provider outage into a misleading empty state, and don't
    // distinguish failures for posts no longer visible to this viewer.
    const unavailable = new Set(catalog.unavailablePostIds);
    if (!result.length && visibleReviewed.some(post=>unavailable.has(post.id))) return reply({ error: "Reel access could not be verified." }, 503);
    return reply({ configured: true, posts: result });
  } catch { return reply({ error: "Reel access could not be verified." }, 503); }
}
