import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Club venue setup status unavailable"},{status,headers});
export async function POST(request:Request){
 if(process.env.NATIVE2_ARENA_CLUB_STATUS_ENABLED!=="true")return fail(404);
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 try{
  const body=await readJsonBody(request,1024);
  if(!body||typeof body!=="object"||Array.isArray(body))return fail(400);
  const input=body as Record<string,unknown>;
  if(Object.keys(input).length!==1||typeof input.teamId!=="string"||!uuid.test(input.teamId))return fail(400);
  const teamId=input.teamId.toLowerCase(),auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const scoped=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),user=identity.data.user;
  if(identity.error||!user)return fail(401);
  async function allowed(){
   if(!user||!await native2MediaSessionAllowed(scoped,token!,user))return false;
   const [profile,claims,team]=await Promise.all([
    scoped.from("profiles").select("account_type").eq("id",user.id).maybeSingle(),
    // fan_live_games.team_id references the legacy teams directory.
    // A bare claim or a women's-directory claim is not a grant here.
    scoped.from("profile_claim_requests").select("entity_id,team_directory").eq("requester_id",user.id).eq("entity_type","team").eq("entity_id",teamId).eq("team_directory","men").eq("status","approved").limit(1),
    scoped.from("teams").select("id,active,basketball_type").eq("id",teamId).eq("active",true).eq("basketball_type","mens").maybeSingle()
   ]);
   return !profile.error&&!claims.error&&!team.error&&team.data?.id===teamId&&team.data.active===true&&team.data.basketball_type==="mens"&&["coach","manager","club_admin","admin"].includes(profile.data?.account_type??"")&&Array.isArray(claims.data)&&claims.data.some(c=>c.entity_id===teamId&&c.team_directory==="men");
  }
  if(!await allowed())return fail(403);
  const admin=createClient(url,service,{auth});
  const now=Date.now();
  // This is a club setup view, not a participant/attestation queue.
  // Only home fixtures of the explicitly approved club; no away-club grants.
  const games=await admin.from("fan_live_games").select("id,team_id,opponent_name,scheduled_at,status").eq("team_id",teamId).in("status",["scheduled","live"]).gte("scheduled_at",new Date(now-4*3600000).toISOString()).lte("scheduled_at",new Date(now+7*86400000).toISOString()).order("scheduled_at",{ascending:true}).order("id",{ascending:true}).limit(50);
  if(games.error||!Array.isArray(games.data)||games.data.length>50||!games.data.every(g=>g.team_id===teamId&&typeof g.id==="string"&&uuid.test(g.id)&&typeof g.scheduled_at==="string"&&Number.isFinite(Date.parse(g.scheduled_at))))return fail(503);
  const ids=games.data.map(g=>g.id);
  const venues=ids.length?await admin.from("native2_arena_game_venues").select("game_id,venue_id,enabled").in("game_id",ids):{data:[],error:null};
  if(venues.error||!Array.isArray(venues.data)||venues.data.length>ids.length||!venues.data.every(v=>ids.includes(v.game_id)&&typeof v.venue_id==="string"&&uuid.test(v.venue_id)&&typeof v.enabled==="boolean"))return fail(503);
  const venueByGame=new Map(venues.data.map(v=>[v.game_id,v]));
  if(venueByGame.size!==venues.data.length)return fail(503);
  const venueIds=Array.from(new Set(venues.data.filter(v=>v.enabled).map(v=>v.venue_id)));
  const enabledVenues=new Set<string>();
  // Existence only. Never disclose issuer IDs or evidence.
  for(const venueId of venueIds){
   const issuers=await admin.from("native2_arena_attestation_issuers").select("venue_id").eq("venue_id",venueId).eq("enabled",true).limit(1);
   if(issuers.error||!Array.isArray(issuers.data)||issuers.data.length>1||issuers.data.some(i=>i.venue_id!==venueId))return fail(503);
   if(issuers.data.length===1)enabledVenues.add(venueId);
  }
  if(!await allowed())return fail(403);
  return NextResponse.json({teamId,limited:games.data.length===50,games:games.data.map(g=>{
   const venue=venueByGame.get(g.id);
   const setup=venue?.enabled?(enabledVenues.has(venue.venue_id)?"mapping_and_issuer_present":"issuer_required"):"venue_required";
   return {gameId:g.id,opponentName:typeof g.opponent_name==="string"?g.opponent_name.slice(0,200):"Opponent unavailable",scheduledAt:g.scheduled_at,setup};
  })},{headers});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:503);}
}
