import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { fetchInternationalFixtureDay, fixtureProviders, resolveInternationalFixturePlan, type FixtureProvider } from "../../../../lib/hoopdata-international-fixtures";
import type { RightsGrant } from "../../../../lib/hoopdata-provider-rights";

export const dynamic="force-dynamic";
export const maxDuration=20;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const keys:Record<FixtureProvider,string>={highlightly:"HIGHLIGHTLY_API_KEY",sportapi:"SPORTAPI_API_KEY",sportdb:"SPORTDB_API_KEY"};
/** Explicitly enabled, authenticated, quota-limited evaluation. No fixture writes or response payloads. */
export async function POST(request:NextRequest){
  if(process.env.HOOPDATA_INTERNATIONAL_PROBE_ENABLED!=="true")return reply({error:"Disabled"},404);
  const secret=process.env.LIVE_SCORES_CRON_SECRET;
  const provided=Buffer.from(request.headers.get("authorization")??"");
  const expected=Buffer.from("Bearer "+(secret??""));
  if(!secret||provided.length!==expected.length||!timingSafeEqual(provided,expected))return reply({error:"Unauthorized"},401);
  try{
    const body=await request.json();
    if(!body||typeof body!=="object"||!fixtureProviders.includes(body.provider)||typeof body.leagueId!=="string"||!/^[1-9]\d*$/.test(body.leagueId)||typeof body.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(body.date))return reply({error:"Invalid provider, league or date"},400);
    const {provider,leagueId,date}=body as {provider:FixtureProvider;leagueId:string;date:string};
    const now=new Date(),day=Date.parse(date+"T00:00:00Z"),today=Date.parse(now.toISOString().slice(0,10)+"T00:00:00Z");
    if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date||day<today||day>today+30*86400000)return reply({error:"Choose a valid upcoming date within 30 days"},400);
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,plan=resolveInternationalFixturePlan(provider,process.env),raw=process.env.HOOPDATA_INTERNATIONAL_RIGHTS??"";
    if(!url||!key||!plan||!raw||raw.length>100000)return reply({error:"Reviewed evaluation configuration required"},503);
    const grants:RightsGrant[]=JSON.parse(raw);
    if(!Array.isArray(grants)||grants.length<1||grants.length>1000)return reply({error:"Reviewed evaluation rights required"},503);
    const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
    const signal=AbortSignal.timeout(17000);
    const result=await fetchInternationalFixtureDay({provider,date,leagueId,key:process.env[keys[provider]],plan,grants,includeReviewRows:body.includeReviewRows===true},{
      now:()=>new Date(),fetcher:(input,init)=>fetch(input,{...init,signal:AbortSignal.any([signal,init?.signal??signal])}),
      reserve:async pool=>{const {data,error}=await db.rpc("hoopdata_reserve_request",{p_pool:pool}).abortSignal(signal);if(error)throw Error("Quota unavailable");return data===true;},
      blockUntil:async(pool,until)=>{const {data,error}=await db.rpc("hoopdata_block_provider",{p_pool:pool,p_until:until}).abortSignal(signal);if(error||data!==true)throw Error("Cooldown unavailable");}
    });
    return reply({provider,date,leagueId,state:result.state,fixtureCount:result.state==="ok"?result.fixtures.length:null,reviewRows:result.state==="ok"?result.reviewRows:undefined,canonicalWrites:false,coverageCertified:false},result.state==="ok"?200:503);
  }catch{return reply({error:"Evaluation unavailable"},503);}
}
