import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
import {getHoopCheckEntitlements} from "../../../../lib/membership-tier";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
import {ARENA_FIXTURE_FIELDS,arenaGameWindowOpen,arenaGameSummary,arenaTeamIds,type ArenaTeamDisplay} from "../../../../lib/native2/arena-self-fixtures";
import {arenaPublicLogo} from "../../../../apps/mobile/src/native/arenaLogo";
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
  const eligible=row.action==="eligible"&&Object.keys(row).length===1;
  const gameId=typeof row.gameId==="string"&&uuid.test(row.gameId)?row.gameId.toLowerCase():null;
  const status=row.action==="status"&&Object.keys(row).length===2&&gameId!==null;
  const submit=row.action==="checkin"&&Object.keys(row).length===3&&row.consent===true&&gameId!==null;
  if(!history&&!submit&&!eligible&&!status)return fail(400);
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
  const entitlements=getHoopCheckEntitlements({accountType:profile.data?.account_type,subscription:subscription.data});
  if(!["player","fan"].includes(profile.data?.account_type??"")||!entitlements.canUseLiveGameHub)return fail(403);
  if(submit){
   const game=await scoped.from("fan_live_games").select("id").eq("id",gameId!).maybeSingle();
   if(game.error)return fail(503);
   if(game.data?.id!==gameId)return fail(403);
  }
  // Directory and fixture metadata are read only with the initiating user's
  // bearer. Never use service credentials to broaden fixture/team visibility.
  async function summaries(games:unknown[]){
   const ids=arenaTeamIds(games);
   const teams=new Map<string,ArenaTeamDisplay>();
   if(ids.length){
    for(const table of ["teams","womens_teams"] as const){
     for(let i=0;i<ids.length;i+=50){
      const result=await scoped.from(table).select("id,name,logo_url").in("id",ids.slice(i,i+50));
      if(result.error||!Array.isArray(result.data))continue;
      for(const t of result.data)if(typeof t.id==="string"&&typeof t.name==="string"&&!teams.has(t.id))teams.set(t.id,{name:t.name,logoUrl:arenaPublicLogo(t.logo_url,url)});
     }
    }
   }
   return games.map(g=>arenaGameSummary(g,teams)).filter(g=>g!==null);
  }
  if(eligible){
   const now=Date.now(),lower=new Date(now-4*3600000).toISOString(),upper=new Date(now+3600000).toISOString();
   const [scheduled,fallback]=await Promise.all([
    scoped.from("fan_live_games").select(ARENA_FIXTURE_FIELDS).in("status",["scheduled","live"]).gte("scheduled_at",lower).lte("scheduled_at",upper).order("scheduled_at",{ascending:true}).order("id",{ascending:true}).limit(100),
    scoped.from("fan_live_games").select(ARENA_FIXTURE_FIELDS).in("status",["scheduled","live"]).is("scheduled_at",null).gte("started_at",lower).lte("started_at",upper).order("started_at",{ascending:true}).order("id",{ascending:true}).limit(100)
   ]);
   if(scheduled.error||fallback.error||!Array.isArray(scheduled.data)||!Array.isArray(fallback.data))return fail(503);
   const rows=[...scheduled.data,...fallback.data].filter(g=>arenaGameWindowOpen(g,Date.now()));
   const games=await summaries(rows);
   const unique=Array.from(new Map(games.map(g=>[g.gameId,g])).values()).sort((a,b)=>(a.tipoff??"").localeCompare(b.tipoff??"")||a.gameId.localeCompare(b.gameId));
   if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
   return NextResponse.json({mode:"self_reported",games:unique.slice(0,100),limited:scheduled.data.length===100||fallback.data.length===100||unique.length>100},{headers});
  }
  const admin=createClient(url,service,{auth});
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  if(status){
   // An exact owner/game readback is authoritative even when the record is
   // outside the history limit or the fixture is no longer visible.
   const result=await admin.from("native2_arena_self_checkins").select("game_id")
     .eq("user_id",user.id).eq("game_id",gameId!).maybeSingle();
   if(result.error||result.data!==null&&result.data.game_id!==gameId)return fail(503);
   if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
   return NextResponse.json({mode:"self_reported",gameId,status:result.data===null?"not_recorded":"self_reported"},{headers});
  }
  if(history){
   const result=await admin.from("native2_arena_self_checkins").select("game_id,recorded_at").eq("user_id",user.id).order("recorded_at",{ascending:false}).order("game_id",{ascending:true}).limit(50);
   if(result.error||!Array.isArray(result.data)||result.data.length>50)return fail(503);
   if(!result.data.every(r=>typeof r.game_id==="string"&&uuid.test(r.game_id)&&typeof r.recorded_at==="string"&&Number.isFinite(Date.parse(r.recorded_at))))return fail(503);
   const ids=result.data.map(r=>r.game_id);
   const fixtures=ids.length?await scoped.from("fan_live_games").select(ARENA_FIXTURE_FIELDS).in("id",ids):null;
   const games=fixtures&&!fixtures.error&&Array.isArray(fixtures.data)?await summaries(fixtures.data):[];
   const metadata=new Map(games.map(g=>[g.gameId,g]));
   if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
   return NextResponse.json({mode:"self_reported",canShareToHoopFeed:entitlements.canWriteHoopFeed===true,attendance:result.data.map(r=>({gameId:r.game_id,recordedAt:r.recorded_at,status:"self_reported",game:metadata.get(r.game_id)??null}))},{headers});
  }
  const result=await admin.rpc("request_native2_arena_self_checkin",{p_owner:user.id,p_game:gameId});
  if(result.error)return fail(503);
  if(result.data==="rate_limited")return fail(429);
  if(result.data!=="self_reported")return fail(409);
  if(!await native2MediaSessionAllowed(scoped,token,user))return fail(403);
  return NextResponse.json({mode:"self_reported",gameId,status:"self_reported"},{headers});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:503);}
}
