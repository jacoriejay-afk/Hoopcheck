import { timingSafeEqual } from "node:crypto";
import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { fetchInternationalFixtureDay,fixtureProviders,resolveInternationalFixturePlan,type FixtureProvider } from "../../../../lib/hoopdata-international-fixtures";
import { fixtureJobs,fixtureCacheExpiry,fixturePublicationExpiry } from "../../../../lib/hoopdata-international-sync";
import type { RightsGrant } from "../../../../lib/hoopdata-provider-rights";
export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const keyNames:Record<FixtureProvider,string>={highlightly:"HIGHLIGHTLY_API_KEY",sportapi:"SPORTAPI_API_KEY",sportdb:"SPORTDB_API_KEY"};
export async function POST(req:NextRequest){
 if(process.env.HOOPDATA_INTERNATIONAL_STAGE_ENABLED!=="true")return reply({error:"Disabled"},404);
 const secret=process.env.LIVE_SCORES_CRON_SECRET;
 const a=Buffer.from(req.headers.get("authorization")??""),b=Buffer.from("Bearer "+(secret??""));
 if(!secret||a.length!==b.length||!timingSafeEqual(a,b))return reply({error:"Unauthorized"},401);
 try{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,raw=process.env.HOOPDATA_INTERNATIONAL_RIGHTS??"";
  if(!url||!key||!raw||raw.length>100000)return reply({error:"Configuration required"},503);
  const grants:RightsGrant[]=JSON.parse(raw);
  if(!Array.isArray(grants)||grants.length<1||grants.length>1000)return reply({error:"Reviewed rights required"},503);
  const runAt=new Date();
  const slot=Math.floor(runAt.getTime()/21600000);
  const eligible=grants.filter(g=>g.kind==="fixtures"&&fixtureProviders.includes(g.provider as FixtureProvider)).map(g=>({provider:g.provider as FixtureProvider,leagueId:g.competitionId})).filter(g=>{
   const plan=resolveInternationalFixturePlan(g.provider,process.env);
   return plan!==null&&fixtureCacheExpiry({...g,date:runAt.toISOString().slice(0,10)},plan,grants,runAt)!==null;
  });
  const jobs=fixtureJobs(runAt,eligible);
  const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
  // Retention cleanup also runs when no eligible jobs remain.
  const cleanup=await db.from("hoopdata_international_schedule_stage").delete().lte("expires_at",new Date().toISOString()).abortSignal(AbortSignal.timeout(5000));
  if(cleanup.error)return reply({error:"Retention cleanup unavailable"},503);
  const records=[];
  const publicationEnabled=process.env.HOOPDATA_INTERNATIONAL_AUTOPUBLISH_ENABLED==="true";
  let canonicalWrites=false;
  // Providers have independent quota/slot pools. Fetch concurrently, then stage
  // and publish in stable order to keep canonical database writers serialized.
  const fetched=await Promise.allSettled(jobs.map(async job=>{
   const plan=resolveInternationalFixturePlan(job.provider,process.env);
   if(!plan||!fixtureCacheExpiry(job,plan,grants,new Date()))return null;
   const signal=AbortSignal.timeout(16000);
   const result=await fetchInternationalFixtureDay({...job,key:process.env[keyNames[job.provider]],plan,grants},{
    now:()=>new Date(),fetcher:(input,init)=>fetch(input,{...init,signal:AbortSignal.any([signal,init?.signal??signal])}),
    reserve:async pool=>{
      // Claim before quota and network I/O. A repeated or concurrent tick is
      // a no-op, not a second provider request; ambiguous acknowledgement stays held.
      const claim=await db.rpc("hoopdata_claim_international_slot",{p_provider:pool,p_slot:slot}).abortSignal(signal);
      if(claim.error||typeof claim.data!=="boolean")throw Error("Slot unavailable");
      if(!claim.data)return "already-claimed";
      const {data,error}=await db.rpc("hoopdata_reserve_request",{p_pool:pool}).abortSignal(signal);
      if(error||typeof data!=="boolean")throw Error("Quota unavailable");
      return data;
    },
    blockUntil:async(pool,until)=>{const {data,error}=await db.rpc("hoopdata_block_provider",{p_pool:pool,p_until:until}).abortSignal(signal);if(error||data!==true)throw Error("Cooldown unavailable");}
   });
   return {plan,result,observed:new Date()};
  }));
  for(const [index,outcome] of fetched.entries()){
   const job=jobs[index];
   if(outcome.status==="rejected"){records.push({...job,state:"provider-error"});continue;}
   if(!outcome.value){records.push({...job,state:"rights-blocked"});continue;}
   const {plan,result,observed}=outcome.value;
   if(result.state!=="ok"){records.push({...job,state:result.state});continue;}
   const currentExpiry=resolveInternationalFixturePlan(job.provider,process.env)===plan?fixtureCacheExpiry(job,plan,grants,new Date()):null;
   // Time spent processing another provider must not extend this snapshot’s retention.
   const expiry=currentExpiry?new Date(Math.min(Date.parse(currentExpiry),observed.getTime()+86400000)).toISOString():null;
   if(!expiry||Date.parse(expiry)<=Date.now()){records.push({...job,state:"rights-blocked"});continue;}
   const {data,error}=await db.rpc("hoopdata_stage_international_day",{p_provider:job.provider,p_league:job.leagueId,p_date:job.date,p_observed:observed.toISOString(),p_expires:expiry,p_rows:result.fixtures}).abortSignal(AbortSignal.timeout(5000));
   if(error||data!==true){records.push({...job,state:"stage-failed",fixtureCount:result.fixtures.length});continue;}
   if(!publicationEnabled){records.push({...job,state:"staged",fixtureCount:result.fixtures.length});continue;}
   const currentPublicationExpiry=resolveInternationalFixturePlan(job.provider,process.env)===plan?fixturePublicationExpiry(job,plan,grants,new Date()):null;
   const publicationExpiry=currentPublicationExpiry?new Date(Math.min(Date.parse(currentPublicationExpiry),Date.parse(expiry))).toISOString():null;
   if(!publicationExpiry){records.push({...job,state:"publication-rights-blocked",fixtureCount:result.fixtures.length});continue;}
   const pub=await db.rpc("hoopdata_publish_mapped_schedule_day",{p_provider:job.provider,p_league:job.leagueId,p_date:job.date,p_observed:observed.toISOString(),p_rights_until:publicationExpiry}).abortSignal(AbortSignal.timeout(5000));
   if(pub.error||!pub.data||typeof pub.data.published!=="number"){records.push({...job,state:"publication-failed",fixtureCount:result.fixtures.length});continue;}
   canonicalWrites=canonicalWrites||pub.data.published>0||(typeof pub.data.updated==="number"&&pub.data.updated>0);
   records.push({...job,state:"staged",fixtureCount:result.fixtures.length,publication:pub.data});
  }
  return reply({records,canonicalWrites,publicationEnabled,coverageCertified:false},records.length>0&&records.every(r=>r.state==="staged"||r.state==="already-claimed")?200:503);
 }catch{return reply({error:"Schedule staging unavailable"},503);}
}
