import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
import {getHoopCheckEntitlements} from "../../../../lib/membership-tier";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Personal check-in unavailable"},{status,headers});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const date=/^\d{4}-\d{2}-\d{2}$/;
const label=(v:unknown)=>typeof v==="string"&&Array.from(v).length<=120&&!/[\u0000-\u001f\u007f-\u009f]/.test(v)&&v===v.trim();
export async function POST(request:Request){
 if(process.env.NATIVE2_ARENA_PERSONAL_CHECKIN_ENABLED!=="true")return fail(404);
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return fail(503);
 try{
  const raw=await readJsonBody(request,4096);
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail(400);
  const input=raw as Record<string,unknown>;
  const history=input.action==="history"&&Object.keys(input).length===1;
  const write=input.action==="record"&&Object.keys(input).length===5&&typeof input.attendedOn==="string"&&date.test(input.attendedOn)&&label(input.gameLabel)&&label(input.venueLabel)&&input.consent===true;
  if(!history&&!write)return fail(400);
  const scoped=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),user=identity.data.user;
  if(identity.error||!user)return fail(401);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  if(history){
   const result=await scoped.rpc("list_native2_arena_personal_checkins");
   if(result.error||!Array.isArray(result.data)||result.data.length>50)return fail(503);
   const seen=new Set<string>();
   for(const r of result.data){
    if(typeof r.id!=="string"||!uuid.test(r.id)||seen.has(r.id)||typeof r.attended_on!=="string"||!date.test(r.attended_on)||!label(r.game_label)||!label(r.venue_label)||typeof r.recorded_at!=="string"||!Number.isFinite(Date.parse(r.recorded_at)))return fail(503);
    seen.add(r.id);
   }
   if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
   return NextResponse.json({mode:"personal_unverified",entries:result.data.map(r=>({id:r.id,attendedOn:r.attended_on,gameLabel:r.game_label,venueLabel:r.venue_label,recordedAt:r.recorded_at}))},{headers});
  }
  const [profile,membership]=await Promise.all([scoped.from("profiles").select("account_type").eq("id",user.id).maybeSingle(),scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id",user.id).maybeSingle()]);
  if(profile.error||membership.error)return fail(503);
  if(!["player","fan"].includes(profile.data?.account_type??"")||!getHoopCheckEntitlements({accountType:profile.data?.account_type,subscription:membership.data}).canUseLiveGameHub)return fail(403);
  const result=await scoped.rpc("request_native2_arena_personal_checkin",{p_attended_on:input.attendedOn,p_game_label:input.gameLabel,p_venue_label:input.venueLabel,p_consent:true});
  if(result.error)return fail(result.error.code==="54000"?429:result.error.code==="42501"?403:["22007","22008","22023"].includes(result.error.code)?400:503);
  if(typeof result.data!=="string"||!uuid.test(result.data))return fail(503);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  return NextResponse.json({mode:"personal_unverified",id:result.data},{headers});
 }catch(e){return fail(e instanceof RequestBodyError?e.status:503);}
}
