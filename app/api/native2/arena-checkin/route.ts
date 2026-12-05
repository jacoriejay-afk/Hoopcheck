import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {getHoopCheckEntitlements} from "../../../../lib/membership-tier";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Arena check-in unavailable"},{status,headers});
// Advisory mirror of request_native2_arena_checkin's server-clock window.
// The transactional RPC still decides submission, eligibility and consent.
function checkinWindowOpen(game: {status?:unknown;scheduled_at?:unknown;started_at?:unknown;ends_at?:unknown}, now:number):boolean {
 const date=(value:unknown)=>typeof value==="string"?Date.parse(value):NaN;
 const start=date(game.scheduled_at??game.started_at);
 const end=game.ends_at===null?Infinity:date(game.ends_at);
 return (game.status==="scheduled"||game.status==="live")&&Number.isFinite(now)&&Number.isFinite(start)&&
  start>=now-4*3600000&&start<=now+3600000&&end>=now;
}
export async function POST(request:Request){
 if(process.env.NATIVE2_ARENA_CHECKIN_ENABLED!=="true")return fail(404);
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 try{
  const body=await readJsonBody(request,1024);
  if(!body||typeof body!=="object"||Array.isArray(body))return fail(400);
  const row=body as Record<string,unknown>;
  if(typeof row.gameId!=="string"||!uuid.test(row.gameId))return fail(400);
  const lookup=row.action==="venue"&&Object.keys(row).length===2;
  const submit=row.action==="checkin"&&Object.keys(row).length===4&&row.consent===true&&typeof row.venueId==="string"&&uuid.test(row.venueId);
  if(!lookup&&!submit)return fail(400);
  const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const scoped=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),user=identity.data.user;
  if(identity.error||!user)return fail(401);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  const [profile,subscription,game]=await Promise.all([
   scoped.from("profiles").select("account_type").eq("id",user.id).maybeSingle(),
   scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id",user.id).maybeSingle(),
   scoped.from("fan_live_games").select("id,status,scheduled_at,started_at,ends_at").eq("id",row.gameId).maybeSingle()
  ]);
  if(profile.error||subscription.error||game.error)return fail(503);
  if(!["player","fan"].includes(profile.data?.account_type??"")||!getHoopCheckEntitlements({accountType:profile.data?.account_type,subscription:subscription.data}).canUseLiveGameHub||game.data?.id!==row.gameId)return fail(403);
  const admin=createClient(url,service,{auth});
  const venue=await admin.from("native2_arena_game_venues").select("game_id,venue_id,venue_name").eq("game_id",row.gameId).eq("enabled",true).maybeSingle();
  if(venue.error)return fail(503);
  if(!venue.data||venue.data.game_id!==row.gameId||typeof venue.data.venue_id!=="string"||!uuid.test(venue.data.venue_id)||typeof venue.data.venue_name!=="string"||!venue.data.venue_name.trim()||venue.data.venue_name.length>160)return fail(404);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  if(!checkinWindowOpen(game.data,Date.now()))return fail(409);
  if(lookup)return NextResponse.json({gameId:row.gameId,venueId:venue.data.venue_id,venueName:venue.data.venue_name},{headers});
  if(row.venueId!==venue.data.venue_id)return fail(409);
  const result=await admin.rpc("request_native2_arena_checkin",{p_owner:user.id,p_game:row.gameId,p_venue:row.venueId});
  if(result.error)return fail(503);
  if(!["pending","verified","rejected"].includes(result.data))return fail(409);
  return NextResponse.json({gameId:row.gameId,venueId:row.venueId,status:result.data},{headers});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:503);}
}
