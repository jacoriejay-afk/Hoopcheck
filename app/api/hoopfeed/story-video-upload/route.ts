import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getHoopCheckEntitlements } from "../../../../lib/membership-tier";
import { assuranceForVerifiedUser } from "../../../../lib/auth/mfa-core";
import { validateStoryVideoInput, storyVideoPath, storyVideoMetadataMatches } from "../../../../lib/story-video-staging";
import { readJsonBody, RequestBodyError } from "../../../../lib/server/read-json-body";

export const runtime = "nodejs";


export async function POST(request: Request) {
  if (process.env.HOOPCHECK_VIDEO_STORY_STAGING_ENABLED !== "true") return NextResponse.json({error:"Video Story staging unavailable"},{status:503});
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token || token.length > 16384) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !publishableKey) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const scoped = createClient(url, publishableKey, { global: { headers: { Authorization: "Bearer " + token } }, auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data: { user }, error: authError } = await scoped.auth.getUser(token);
  const ticketLedgerEnabled = process.env.HOOPCHECK_STORY_TICKET_LEDGER_ENABLED === "true";
  let ticketSession: string | null = null;
  if (authError || !user?.email_confirmed_at || user.is_anonymous === true) return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  try {
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.role !== "authenticated" || (claims.is_anonymous !== undefined && claims.is_anonymous !== false) || "client_id" in claims) return NextResponse.json({ error: "Invalid session" }, { status: 403 });
    if (assuranceForVerifiedUser(token, user).required) return NextResponse.json({ error: "Verify your authenticator" }, { status: 403 });
    if (ticketLedgerEnabled) {
      if (typeof claims.session_id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(claims.session_id)) return NextResponse.json({ error: "Invalid session" }, { status: 403 });
      ticketSession = claims.session_id;
    }
  } catch {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }

  // All eligibility reads use the verified caller, not service-role privileges.
  async function eligible() {
    try {
      const [active, profile, subscription, role] = await Promise.all([
        scoped.rpc("confirm_active_account_session"),
        scoped.from("profiles").select("account_type,moderation_status").eq("id", user!.id).maybeSingle(),
        scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id", user!.id).maybeSingle(),
        scoped.rpc("get_current_user_admin_role"),
      ]);
      if (active.error || active.data !== true || profile.error || subscription.error || role.error || profile.data?.moderation_status !== "normal") return false;
      return getHoopCheckEntitlements({ accountType: profile.data.account_type, subscription: subscription.data, isAdmin: role.data === "admin" }).canWriteHoopFeed === true;
    } catch { return false; }
  }
  if (!await eligible()) return NextResponse.json({ error: "HoopFeed posting is unavailable" }, { status: 403 });

  let body: unknown;
  try { body = await readJsonBody(request, 1024); } catch (error) {
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
  let input;
  try {input=validateStoryVideoInput(body);}catch{return NextResponse.json({error:"Invalid video metadata"},{status:400});}
  const path=storyVideoPath(user.id,input);
  if (!await eligible()) return NextResponse.json({ error: "Account access unavailable" }, { status: 403 });
  const headers={"Cache-Control":"no-store"};
  const bucket="hoopfeed-private-videos";
  const bucketInfo=await admin.storage.getBucket(bucket);
  if(bucketInfo.error||bucketInfo.data?.public!==false)return NextResponse.json({error:"Private staging unavailable"},{status:503,headers});
  if(!await eligible())return NextResponse.json({error:"Account access unavailable"},{status:403,headers});
  const expected={id:input.id,owner_id:user.id,object_path:path,content_type:input.content_type,size_bytes:input.size,declared_duration_ms:input.duration_ms};
  const ticketScope={p_owner:user.id,p_session:ticketSession,p_job:input.id};
  let legacyReadOnly=false;
  if(ticketLedgerEnabled){
    try{
      const reserved=await admin.rpc("prepare_story_upload_ticket_job",{...ticketScope,p_type:input.content_type,p_size:input.size,p_duration:input.duration_ms});
      if(reserved.error||(reserved.data!=="tracked"&&reserved.data!=="legacy_readonly"))return NextResponse.json({error:"Staging unavailable"},{status:503,headers});
      legacyReadOnly=reserved.data==="legacy_readonly";
    }catch{return NextResponse.json({error:"Staging unavailable"},{status:503,headers});}
  }else{
    const reserved=await admin.from("hoop_story_video_jobs").upsert(expected,{onConflict:"id",ignoreDuplicates:true});
    if(reserved.error)return NextResponse.json({error:"Staging unavailable"},{status:503,headers});
  }
  const job=await admin.from("hoop_story_video_jobs").select("id,owner_id,object_path,content_type,size_bytes,declared_duration_ms,state").eq("id",input.id).eq("owner_id",user.id).maybeSingle();
  if(job.error||!job.data||Object.entries(expected).some(([key,value])=>(job.data as unknown as Record<string,unknown>)[key]!==value))return NextResponse.json({error:"Staging request unavailable"},{status:409,headers});
  if(!["awaiting_upload","awaiting_moderation"].includes(job.data.state))return NextResponse.json({error:"Staging unavailable"},{status:503,headers});
  const folder=path.slice(0,path.lastIndexOf("/")),filename=path.slice(path.lastIndexOf("/")+1);
  const objects=await admin.storage.from(bucket).list(folder,{search:filename,limit:2});
  if(objects.error||!Array.isArray(objects.data))return NextResponse.json({error:"Staging unavailable"},{status:503,headers});
  const object=objects.data.find(row=>row.name===filename);
  if(!await eligible())return NextResponse.json({error:"Account session unavailable"},{status:403,headers});
  if(object){
    if(!storyVideoMetadataMatches(object.metadata,input))return NextResponse.json({error:"Staged file metadata mismatch"},{status:409,headers});
    if(job.data.state==="awaiting_upload"){
      const updated=await admin.from("hoop_story_video_jobs").update({state:"awaiting_moderation",uploaded_at:new Date().toISOString()}).eq("id",input.id).eq("owner_id",user.id).eq("state","awaiting_upload").select("id").maybeSingle();
      if(updated.error||updated.data?.id!==input.id)return NextResponse.json({error:"Staging confirmation unavailable; retry the same request"},{status:409,headers});
    }
    // The file's actual duration, format, frames and audio are NOT yet verified.
    // This status only acknowledges private bytes awaiting moderation.
    if(!await eligible())return NextResponse.json({error:"Account access unavailable"},{status:403,headers});
    return NextResponse.json({id:input.id,state:"awaiting_moderation"},{headers});
  }
  if(job.data.state!=="awaiting_upload")return NextResponse.json({error:"Staged object unavailable"},{status:409,headers});
  if(legacyReadOnly)return NextResponse.json({error:"Upload unavailable"},{status:503,headers});
  let uploadToken: string;
  if(ticketLedgerEnabled){
    // Reserve under the same owner lock as D5 freeze before contacting Storage.
    // Unknown reservation/mint/ack responses never yield or reissue a token.
    let attempt: string;
    try{
      const reserved=await admin.rpc("reserve_story_upload_ticket_attempt",ticketScope);
      if(reserved.error||typeof reserved.data!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reserved.data))return NextResponse.json({error:"Upload unavailable"},{status:503,headers});
      attempt=reserved.data;
    }catch{return NextResponse.json({error:"Upload unavailable"},{status:503,headers});}
    const settle=async(action:"issued"|"unknown")=>{
      try{const r=await admin.rpc("settle_story_upload_ticket_attempt",{...ticketScope,p_attempt:attempt,p_action:action});return !r.error&&r.data===true;}catch{return false;}
    };
    try{
      const ticket=await admin.storage.from(bucket).createSignedUploadUrl(path,{upsert:false});
      if(ticket.error||ticket.data?.path!==path||typeof ticket.data.token!=="string"||!ticket.data.token||ticket.data.token.length>8192){
        await settle("unknown");return NextResponse.json({error:"Upload unavailable"},{status:503,headers});
      }
      uploadToken=ticket.data.token;
    }catch{await settle("unknown");return NextResponse.json({error:"Upload unavailable"},{status:503,headers});}
    // Persist potential exposure before disclosure, even if the final response is lost.
    if(!await settle("issued"))return NextResponse.json({error:"Upload unavailable"},{status:503,headers});
  }else{
    const ticket=await admin.storage.from(bucket).createSignedUploadUrl(path,{upsert:false});
    if(ticket.error||!ticket.data?.token)return NextResponse.json({error:"Upload unavailable"},{status:503,headers});
    uploadToken=ticket.data.token;
  }
  if(!await eligible())return NextResponse.json({error:"Account access unavailable"},{status:403,headers});
  return NextResponse.json({id:input.id,state:"awaiting_upload",path,token:uploadToken,bucket},{headers});
}
