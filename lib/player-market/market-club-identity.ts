import type {SupabaseClient} from "@supabase/supabase-js";
import {type MarketJob,marketPageSize,validMarketId} from "./player-market-client";
export type MarketClubIdentity={teamId:string;logo:string|null};
export type MarketClubSnapshot={owner:string;rows:readonly MarketJob[];values:Readonly<Record<string,MarketClubIdentity>>};
function publicLogo(value:unknown,project:string|undefined):string|null{
 if(typeof value!=="string"||value.length>2048||!project)return null;
 try{const url=new URL(value),origin=new URL(project);
  return url.protocol==="https:"&&url.origin===origin.origin&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname.startsWith("/storage/v1/object/public/team-logos/")&&/\.(png|jpe?g|webp)$/i.test(url.pathname)?url.href:null;
 }catch{return null;}
}
export function subscribeMarketClubIdentity(client:SupabaseClient,ownerId:string,rows:readonly MarketJob[],enabled:boolean,project:string|undefined,update:(value:MarketClubSnapshot|null)=>void){
 update(null);
 if(!enabled||!validMarketId(ownerId)||!rows.length||rows.length>marketPageSize)return;
 const ids=[...new Set(rows.map(row=>row.id).filter(validMarketId))];
 if(ids.length!==rows.length)return;
 let live=true;const controller=new AbortController(),signal=controller.signal;
 const timer=setTimeout(()=>controller.abort(),6500),active=()=>live&&!signal.aborted;
 const {data:subscription}=client.auth.onAuthStateChange(event=>{if(event==="INITIAL_SESSION")return;controller.abort();if(live)update(null);});
 void(async()=>{try{
  const {data,error}=await client.auth.getSession(),session=data.session;
  if(error||session?.user.id!==ownerId||!session.access_token||!active())return;
  const token=session.access_token,verified=await client.auth.getUser(token);
  if(!active()||verified.error||verified.data.user?.id!==ownerId)return;
  const mapping=await client.rpc("player_market_job_team_ids",{p_jobs:ids}).setHeader("Authorization","Bearer "+token).abortSignal(signal);
  if(!active()||mapping.error||!Array.isArray(mapping.data)||mapping.data.length>ids.length)return;
  const pairs=new Map<string,string>();
  for(const row of mapping.data){
   if(!row||!validMarketId(row.job_id)||!ids.includes(row.job_id)||!validMarketId(row.team_id)||pairs.has(row.job_id))return;
   pairs.set(row.job_id,row.team_id);
  }
  if(!pairs.size)return;
  const teamIds=[...new Set(pairs.values())];
  const teams=await client.from("teams").select("id,logo_url").in("id",teamIds).setHeader("Authorization","Bearer "+token).abortSignal(signal);
  if(!active()||teams.error||!Array.isArray(teams.data)||teams.data.length>teamIds.length)return;
  const logos=new Map<string,string|null>();
  for(const row of teams.data){if(!row||!teamIds.includes(row.id)||logos.has(row.id))return;logos.set(row.id,publicLogo(row.logo_url,project));}
  const current=await client.auth.getSession();
  if(!active()||current.error||current.data.session?.user.id!==ownerId||current.data.session.access_token!==token)return;
  const values:Record<string,MarketClubIdentity>={};
  for(const [jobId,teamId] of pairs){if(logos.has(teamId))values[jobId]={teamId,logo:logos.get(teamId)??null};}
  update({owner:ownerId,rows,values});
 }catch{/* optional public directory imagery; keep initials */}finally{clearTimeout(timer);}})();
 return()=>{live=false;controller.abort();clearTimeout(timer);subscription.subscription.unsubscribe();};
}
