import {timingSafeEqual} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {fixtureProviders,resolveInternationalFixturePlan,type FixtureProvider} from "../../../../lib/hoopdata-international-fixtures";
import {evaluateProviderRights,type RightsGrant} from "../../../../lib/hoopdata-provider-rights";
export const dynamic="force-dynamic";
export const maxDuration=30;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req:NextRequest){
 if(process.env.HOOPDATA_INTERNATIONAL_PUBLICATION_ENABLED!=="true")return reply({error:"Disabled"},404);
 const secret=process.env.LIVE_SCORES_CRON_SECRET,a=Buffer.from(req.headers.get("authorization")??""),b=Buffer.from("Bearer "+(secret??""));
 if(!secret||a.length!==b.length||!timingSafeEqual(a,b))return reply({error:"Unauthorized"},401);
 try{
 const input=await req.json(),provider=input?.provider as FixtureProvider,gameId=input?.gameId;
 if(!fixtureProviders.includes(provider)||typeof gameId!=="string"||! /^[1-9][0-9]{0,17}$/.test(gameId))return reply({error:"Invalid fixture"},400);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,plan=resolveInternationalFixturePlan(provider,process.env),raw=process.env.HOOPDATA_INTERNATIONAL_RIGHTS??"";
 if(!url||!key||!plan||!raw||raw.length>100000||provider==="sportdb"&&["free","basic"].includes(plan.trim().toLowerCase()))return reply({error:"Reviewed configuration required"},503);
 const grants:RightsGrant[]=JSON.parse(raw);if(!Array.isArray(grants)||grants.length<1||grants.length>1000)return reply({error:"Reviewed rights required"},503);
 const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
 const {data:approval,error:readError}=await db.from("hoopdata_international_publication_approvals").select("provider_league_id,valid_until").eq("provider",provider).eq("provider_game_id",gameId).maybeSingle();
 if(readError||!approval||Date.parse(approval.valid_until)<=Date.now())return reply({error:"Fixture review required"},409);
 const base={provider,competitionId:approval.provider_league_id,kind:"fixtures" as const,plan};
 // The separate per-fixture approval must also record durable retention and
 // attribution evidence; ordinary cache permission is not sufficient.
 for(const use of ["evaluate","web-display","app-display","notifications"] as const){if(!evaluateProviderRights({...base,use},grants,new Date()).allowed)return reply({error:"Publication rights required"},403);}
 const cache=evaluateProviderRights({...base,use:"cache",retentionHours:24},grants,new Date());
 if(!cache.allowed)return reply({error:"Cache rights required"},403);
 const {data,error}=await db.rpc("hoopdata_publish_reviewed_fixture",{p_provider:provider,p_game:gameId});
 if(error||!data)return reply({error:"Publication unavailable"},503);
 return reply(data,["published","existing"].includes(data.state)?200:409);
 }catch{return reply({error:"Publication unavailable"},503);}
}
