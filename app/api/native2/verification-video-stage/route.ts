import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { native2MediaSessionAllowed } from "../../../../lib/native2/media-session";
import { readJsonBody, RequestBodyError } from "../../../../lib/server/read-json-body";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUCKET = "native2-verification-staging";
const headers = {"Cache-Control":"private, no-store"};
const fail = (status:number) => NextResponse.json({error:"Verification upload unavailable"},{status,headers});

/** Reservation only; the staged object is not evidence and cannot approve or
 * enter reviewer/owner download paths. Activation requires finalization and
 * cleanup, actual storage/session testing and retention approval. */
export async function POST(request:Request) {
 if (process.env.NATIVE2_VERIFICATION_VIDEO_STAGING_ENABLED !== "true") return fail(404);
 const token = /^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
 if (!token) return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if (!url || !key || !service) return fail(503);
 try {
  const body=await readJsonBody(request,1024);
  if (!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length!==4) return fail(400);
  const {requestId,contentType,size,consent}=body as Record<string,unknown>;
  if (typeof requestId!=="string" || !UUID.test(requestId) || (contentType!=="video/mp4" && contentType!=="video/quicktime") || typeof size!=="number" || !Number.isSafeInteger(size) || size<1 || size>50*1024*1024 || consent!==true) return fail(400);
  const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const scoped=createClient(url,key,{auth,global:{headers:{Authorization:`Bearer ${token}`}}});
  const identity=await scoped.auth.getUser(token);
  const user=identity.data.user;
  if(identity.error || !user || !UUID.test(user.id))return fail(401);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  const admin=createClient(url,service,{auth});
  const reservationId=randomUUID();
  const path=`${user.id}/${reservationId}.${contentType==="video/mp4"?"mp4":"mov"}`;
  // Server-only RPC checks owner, pending request, player role, deletion freeze,
  // serialized quota and current reservation before allocating a canonical path.
  const reserved=await admin.rpc("reserve_native2_verification_staging",{p_owner:user.id,p_request:requestId,p_reservation:reservationId,p_type:contentType,p_size:size});
  if(reserved.error)return fail(503);
  if(reserved.data!==path)return fail(409);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  const grant=await admin.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
  if(grant.error || !grant.data?.token || grant.data.path!==path)return fail(503);
  return NextResponse.json({reservationId,bucket:BUCKET,path,token:grant.data.token,expiresIn:7200,state:"staging_only"},{headers});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:503);}
}
