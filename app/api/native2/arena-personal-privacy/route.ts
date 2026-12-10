import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Personal attendance privacy action unavailable"},{status,headers});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const timestamp=(v:unknown):v is string=>typeof v==="string"&&iso.test(v)&&Number.isFinite(Date.parse(v));
const isId=(v:unknown):v is string=>typeof v==="string"&&uuid.test(v);
const label=(v:unknown):v is string=>typeof v==="string"&&Array.from(v).length<=120&&!/[\u0000-\u001f\u007f-\u009f]/.test(v);
export async function POST(request:Request){
 // Deliberately independent of the submission gate: privacy remains available
 // after a feature hold or membership lapse. Uninstalled RPCs fail closed.
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return fail(503);
 try{
  const raw=await readJsonBody(request,2048);
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail(400);
  const input=raw as Record<string,unknown>;
  const erase=input.action==="delete"&&Object.keys(input).length===2&&isId(input.id);
  const first=input.action==="export"&&Object.keys(input).length===1;
  const next=input.action==="export"&&Object.keys(input).length===3&&timestamp(input.beforeAt)&&isId(input.beforeId);
  if(!erase&&!first&&!next)return fail(400);
  const scoped=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),user=identity.data.user;
  if(identity.error||!user)return fail(401);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  if(erase){
   const result=await scoped.rpc("delete_native2_arena_personal_checkin",{p_id:input.id});
   if(result.error||typeof result.data!=="boolean")return fail(503);
   if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
   if(!result.data)return fail(404);
   return NextResponse.json({mode:"personal_unverified",deleted:true},{headers});
  }
  const result=await scoped.rpc("export_native2_arena_personal_checkins",{p_before_at:next?input.beforeAt:null,p_before_id:next?input.beforeId:null});
  if(result.error||!Array.isArray(result.data)||result.data.length>100)return fail(503);
  const seen=new Set<string>();
  for(const r of result.data){
   if(!r||!isId(r.id)||seen.has(r.id)||typeof r.attended_on!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.attended_on)||!label(r.game_label)||!label(r.venue_label)||!timestamp(r.recorded_at)||r.consent!==true)return fail(503);
   seen.add(r.id);
  }
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  const last=result.data.length===100?result.data[99]:null;
  // Preserve exact database timestamp precision in the cursor.
  return NextResponse.json({mode:"personal_unverified",entries:result.data.map(r=>({id:r.id,attendedOn:r.attended_on,gameLabel:r.game_label,venueLabel:r.venue_label,recordedAt:r.recorded_at,consent:r.consent})),nextCursor:last?{beforeAt:last.recorded_at,beforeId:last.id}:null},{headers});
 }catch(e){return fail(e instanceof RequestBodyError?e.status:503);}
}
