import { evaluateProviderRights, type RightsGrant } from "./hoopdata-provider-rights";
import { fixtureProviders, type FixtureProvider, type ScheduleFixture } from "./hoopdata-international-fixtures";

export type FixtureJob={provider:FixtureProvider;leagueId:string;date:string};
export type VerifiedClubMap={provider:FixtureProvider;leagueId:string;providerTeamId:string;teamId:string};
export type VerifiedLeagueMap={provider:FixtureProvider;leagueId:string;canonicalLeagueId:string};
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const pid=(v:string)=>/^[1-9][0-9]*$/.test(v);
const day=(n:number)=>new Date(n).toISOString().slice(0,10);

/** Bounded daily rotation: one league/date pair per provider per six-hour slot.
 * Stable scheduling is best-effort; no catch-up request bursts. */
export function fixtureJobs(now:Date, leagues:readonly {provider:FixtureProvider;leagueId:string}[]):FixtureJob[]{
 const at=now.getTime();if(!Number.isFinite(at))throw Error("Invalid clock");
 const slot=Math.floor(at/21600000),daily=Math.floor(at/86400000);
 const jobs:FixtureJob[]=[];
 for(const provider of fixtureProviders){
   const ids=[...new Set(leagues.filter(l=>l.provider===provider&&pid(l.leagueId)).map(l=>l.leagueId))].sort();
   if(!ids.length)continue;
   // Today's schedule is always included once per day, remaining slots rotate 1-29.
   const phase=slot%4;
   const futureIndex=daily*3+phase-1;
   const offset=phase===0?0:1+((futureIndex%29+29)%29);
   // Rotate current-day leagues independently. For each future offset, the
   // league advances on its next occurrence, even when total leagues divides four.
   const leagueCursor=phase===0?daily:Math.floor(futureIndex/29)+offset-1;
   const index=(leagueCursor%ids.length+ids.length)%ids.length;
   jobs.push({provider,leagueId:ids[index],date:day(daily*86400000+offset*86400000)});
 }
 return jobs;
}
export function fixtureCacheExpiry(job:FixtureJob,plan:string,grants:readonly RightsGrant[],now:Date):string|null{
 // SportDB free plan restricts commercial use; do not stage it for HoopCheck.
 if(job.provider==="sportdb"&&["free","basic"].includes(plan.trim().toLowerCase()))return null;
 const base={provider:job.provider,competitionId:job.leagueId,kind:"fixtures" as const,plan};
 const evalRight=evaluateProviderRights({...base,use:"evaluate"},grants,now);
 const cache=evaluateProviderRights({...base,use:"cache",retentionHours:24},grants,now);
 if(!evalRight.allowed||!cache.allowed)return null;
 return new Date(Math.min(now.getTime()+86400000,Date.parse(cache.expiresAt))).toISOString();
}
export type CanonicalMatch={id:string;leagueId:string|null;teamId:string;opponentId:string|null;scheduledAt:string|null;status:string};
export function matchFixture(f:ScheduleFixture,teams:readonly VerifiedClubMap[],leagues:readonly VerifiedLeagueMap[],existing:readonly CanonicalMatch[]){
 const matchLeague=leagues.filter(m=>m.provider===f.provider&&m.leagueId===f.leagueId);
 const find=(id:string)=>teams.filter(m=>m.provider===f.provider&&m.leagueId===f.leagueId&&m.providerTeamId===id);
 const h=find(f.homeId),a=find(f.awayId);
 if(matchLeague.length!==1||h.length!==1||a.length!==1||!uuid(matchLeague[0].canonicalLeagueId)||!uuid(h[0].teamId)||!uuid(a[0].teamId)||h[0].teamId===a[0].teamId)return {state:"review-required" as const};
 const leagueId=matchLeague[0].canonicalLeagueId,homeId=h[0].teamId,awayId=a[0].teamId;
 const tip=Date.parse(f.tipoff);
 if(!Number.isFinite(tip))return {state:"review-required" as const};
 const nearby=existing.filter(g=>g.scheduledAt&&Math.abs(Date.parse(g.scheduledAt)-tip)<=36*3600000);
 const pair=nearby.filter(g=>(g.teamId===homeId&&g.opponentId===awayId)||(g.teamId===awayId&&g.opponentId===homeId));
 const exact=pair.filter(g=>g.leagueId===leagueId&&Date.parse(g.scheduledAt!)===Date.parse(f.tipoff));
 if(exact.length===1&&pair.length===1)return {state:"existing" as const,gameId:exact[0].id};
 // Existing exact reuse is read-only; creating near an unresolved opponent must be held.
 if(pair.length||f.status!=="scheduled"||nearby.some(g=>g.opponentId===null&&(g.teamId===homeId||g.teamId===awayId)))return {state:"review-required" as const};
 return {state:"new-candidate" as const,leagueId,homeId,awayId};
}

/** Publishing is a separate authorization from evaluation and staging. */
export function fixturePublicationExpiry(job:FixtureJob,plan:string,grants:readonly RightsGrant[],now:Date):string|null{
 if(job.provider==="sportdb"&&["free","basic"].includes(plan.trim().toLowerCase()))return null;
 const base={provider:job.provider,competitionId:job.leagueId,kind:"fixtures" as const,plan};
 const cache=fixtureCacheExpiry(job,plan,grants,now);if(!cache)return null;
 const times=[Date.parse(cache)];
 for(const use of ["web-display","app-display","notifications"] as const){
  const right=evaluateProviderRights({...base,use},grants,now);if(!right.allowed)return null;
  times.push(Date.parse(right.expiresAt));
 }
 return new Date(Math.min(...times)).toISOString();
}
