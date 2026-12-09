import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {getHoopCheckEntitlements} from "../../../../lib/membership-tier";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Self check-in unavailable"},{status,headers});
export async function POST(request:Request){
 if(process.env.NATIVE2_ARENA_SELF_CHECKIN_ENABLED!=="true")return fail(404);
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 try{
  const body=await readJsonBody(request,1024);
  if(!body||typeof body!=="object"||Array.isArray(body))return fail(400);
  const row=body as Record<string,unknown>;
  const history=row.action==="history"&&Object.keys(row).length===1;
  const gameId=typeof row.gameId==="string"&&uuid.test(row.gameId)?row.gameId.toLowerCase():null;
  const submit=row.action==="checkin"&&Object.keys(row).length===3&&row.consent===true&&gameId!==null;
  if(!history&&!submit)return fail(400);
  const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const scoped=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),user=identity.data.user;
  if(identity.error||!user)return fail(401);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  const [profile,subscription]=await Promise.all([
   scoped.from("profiles").select("account_type").eq("id",user.id).maybeSingle(),
   scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id",user.id).maybeSingle()
  ]);
  if(profile.error||subscription.error)return fail(503);
  if(!["player","fan"].includes(profile.data?.account_type??"")||!getHoopCheckEntitlements({accountType:profile.data?.account_type,subscription:subscription.data}).canUseLiveGameHub)return fail(403);
  if(submit){
   const game=await scoped.from("fan_live_games").select("id").eq("id",gameId!).maybeSingle();
   if(game.error)return fail(503);
   if(game.data?.id!==gameId)return fail(403);
  }
  const admin=createClient(url,service,{auth});
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  if(history){
   const result=await admin.from("native2_arena_self_checkins").select("game_id,recorded_at").eq("user_id",user.id).order("recorded_at",{ascending:false}).order("game_id",{ascending:true}).limit(50);
   if(result.error||!Array.isArray(result.data)||result.data.length>50)return fail(503);
   if(!result.data.every(r=>typeof r.game_id==="string"&&uuid.test(r.game_id)&&typeof r.recorded_at==="string"&&Number.isFinite(Date.parse(r.recorded_at))))return fail(503);
   if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
   return NextResponse.json({mode:"self_reported",attendance:result.data.map(r=>({gameId:r.game_id,recordedAt:r.recorded_at,status:"self_reported"}))},{headers});
  }
  const result=await admin.rpc("request_native2_arena_self_checkin",{p_owner:user.id,p_game:gameId});
  if(result.error)return fail(503);
  if(result.data==="rate_limited")return fail(429);
  if(result.data!=="self_reported")return fail(409);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  return NextResponse.json({mode:"self_reported",gameId,status:"self_reported"},{headers});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:503);}
}
