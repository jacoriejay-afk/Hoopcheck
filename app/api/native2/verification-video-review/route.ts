import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { native2AuthorizeOwnerMedia } from "../../../../lib/native2/server-media-policy";
import { native2MediaSessionAllowed } from "../../../../lib/native2/media-session";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number) => NextResponse.json({ error: status === 404 ? "Not available" : "Unable to access verification evidence" }, { status, headers });

/** Independent, default-off reviewer entry. This does not approve a player.
 * Require a fresh verified administrator, linked pending request, canonical
 * private path and an audit record before issuing a short-lived attachment.
 */
export async function POST(request: Request) {
 if (process.env.NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED !== "true") return fail(404);
 const token = /^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
 if (!token) return fail(401);
 const verifiedBearer: string = token;
 const url = process.env.NEXT_PUBLIC_SUPABASE_URL, publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY;
 if (!url || !publicKey || !service) return fail(503);
 try {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (!Number.isFinite(length) || length > 1024) return fail(413);
  const raw = await request.text();
  if (raw.length > 1024) return fail(413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail(400); }
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1 || !("requestId" in body) || typeof body.requestId !== "string" || !UUID.test(body.requestId)) return fail(400);
  const requestId = body.requestId;
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  const scoped = createClient(url, publicKey, { auth, global: { headers: { Authorization: `Bearer ${token}` } } });
  const {data:identity,error:authError} = await scoped.auth.getUser(token);
  if (authError || !identity.user) return fail(401);
  const reviewer = identity.user;
  async function allowed() {
   if (!await native2MediaSessionAllowed(scoped, verifiedBearer, reviewer)) return false;
   const role = await scoped.from("admin_roles").select("role").eq("user_id", reviewer.id).maybeSingle();
   return !role.error && typeof role.data?.role === "string" && role.data.role.trim().toLowerCase() === "admin";
  }
  if (!await allowed()) return fail(403);
  const admin = createClient(url, service, { auth });
  const record = await admin.from("player_verification_requests").select("id,user_id,status").eq("id",requestId).eq("status","pending").maybeSingle();
  if (record.error) return fail(503);
  if (!record.data || record.data.id !== requestId || record.data.status !== "pending" || record.data.user_id === reviewer.id) return fail(404);
  const target = record.data;
  const found = await admin.from("native2_verification_video_assets").select("id,owner_id,request_id,private_storage_path,expires_at").eq("request_id",requestId).eq("owner_id",target.user_id).maybeSingle();
  if (found.error) return fail(503);
  const asset = found.data;
  // The owner helper validates trusted owner/request linkage and canonical path.
  // It is not reviewer authorization; the separate allowed() checks govern that.
  if (!asset || !native2AuthorizeOwnerMedia({kind:"verification",operation:"download",authenticatedUserId:target.user_id,recordOwnerId:asset.owner_id,recordId:asset.id,bucket:"native2-verification-videos",objectPath:asset.private_storage_path,requestOwnerId:target.user_id,requestId:asset.request_id,trustedRequestId:target.id,expiresAt:asset.expires_at,now:new Date().toISOString()}) || Date.parse(asset.expires_at)-Date.now()<=60000) return fail(404);
  if (!await allowed()) return fail(403);
  // Recheck the request's current state before recording the grant attempt.
  const current = await admin.from("player_verification_requests").select("id,user_id,status").eq("id",requestId).eq("user_id",target.user_id).eq("status","pending").maybeSingle();
  if (current.error) return fail(503);
  if (!current.data || current.data.id !== requestId || current.data.user_id !== target.user_id || current.data.status !== "pending") return fail(404);
  const audit = await admin.from("native2_verification_review_access_events").insert({reviewer_id:reviewer.id,request_id:requestId,asset_id:asset.id});
  if (audit.error) return fail(503);
  if (!await allowed()) return fail(403);
  if (Date.parse(asset.expires_at)-Date.now()<=60000) return fail(404);
  const name = asset.private_storage_path.endsWith(".mov") ? "hoopcheck-verification.mov" : "hoopcheck-verification.mp4";
  const signed = await admin.storage.from("native2-verification-videos").createSignedUrl(asset.private_storage_path,60,{download:name});
  if (signed.error || !signed.data?.signedUrl) return fail(503);
  // Signing is asynchronous. Never disclose the URL if access or evidence
  // changed while the provider was issuing it. A signed URL already returned
  // to a reviewer remains usable until expiry; these checks narrow that window.
  const [latestRequest, latestAsset] = await Promise.all([
   admin.from("player_verification_requests").select("id,user_id,status").eq("id",requestId).eq("user_id",target.user_id).eq("status","pending").maybeSingle(),
   admin.from("native2_verification_video_assets").select("id,owner_id,request_id,private_storage_path,expires_at").eq("request_id",requestId).eq("owner_id",target.user_id).maybeSingle(),
  ]);
  if (latestRequest.error || latestAsset.error) return fail(503);
  if (!latestRequest.data || latestRequest.data.id !== requestId || latestRequest.data.user_id !== target.user_id || latestRequest.data.status !== "pending") return fail(404);
  const freshAsset = latestAsset.data;
  if (!freshAsset || freshAsset.id !== asset.id || freshAsset.owner_id !== asset.owner_id || freshAsset.request_id !== asset.request_id || freshAsset.private_storage_path !== asset.private_storage_path || freshAsset.expires_at !== asset.expires_at) return fail(404);
  if (!await allowed()) return fail(403);
  if (Date.parse(freshAsset.expires_at)-Date.now()<=60000) return fail(404);
  return NextResponse.json({url:signed.data.signedUrl,expiresIn:60},{headers});
 } catch { return fail(503); }
}
