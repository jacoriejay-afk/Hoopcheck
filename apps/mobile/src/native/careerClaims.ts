import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
import {parseCareerSeason} from "../../../../lib/career/claim-input.ts";
export const nativeCareerClaimsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true";
export type Club={id:string;team_id:string|null;womens_team_id:string|null;historical_name:string;historical_league:string;historical_division:string|null;historical_country:string;club_state:string};
export type DirectoryClub={id:string;name:string;country:string|null;league_name:string|null;source:"teams"|"womens_teams"};
export type HistoricalClubLabel={name:string;league:string;division:string|null;country:string};
export type Claim={id:string;start_date?:string|null;end_date?:string|null;season_start_year:number;season_end_year:number;verification_status:string;team_id:string|null;womens_team_id:string|null;historicalClub?:HistoricalClubLabel|null;currentDirectoryClub?:{name:string}};
export type MissingClub={id:string;historical_name:string;season_start_year:number;season_end_year:number;status:string;country?:string;city?:string|null;league_name?:string;division?:string|null;basketball_type?:"mens"|"womens"};
export type History={claims:Claim[];missingClubs:MissingClub[];hasMore:boolean};
export function careerRequestUrl(origin:string,path:"claims"|"historical-clubs",query?:URLSearchParams){
 const u=new URL(origin);
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)throw Error("Invalid career service configuration.");
 u.pathname="/api/career/"+path;
 if(query)u.search=query.toString();
 return u.toString();
}
// A 2xx response is not proof that a claim was saved. Reject incompatible
// response shapes before React renders a history or reports a pending claim.
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const text=(value:unknown):value is string=>typeof value==="string";
const identifier=(value:unknown):value is string=>text(value)&&value.length>0&&value.length<=128;
const optionalText=(value:unknown)=>value==null||text(value);
const clubId=(value:unknown)=>value===null||identifier(value);
const seasons=(row:Record<string,unknown>)=>Number.isInteger(row.season_start_year)&&Number.isInteger(row.season_end_year);
export function validCareerReply(value:unknown,path:"claims"|"historical-clubs",body?:object):boolean{
 if(!record(value))return false;
 if(body){
  const kind=(body as Record<string,unknown>).kind;
  return path==="claims"&&(kind==="claim"||kind==="missing_club")&&value.kind===kind&&value.status==="pending"&&identifier(value.id);
 }
 if(typeof value.hasMore!=="boolean")return false;
 if(path==="historical-clubs")return Array.isArray(value.results)&&value.results.length<=30&&value.results.every(row=>
  record(row)&&identifier(row.id)&&clubId(row.team_id)&&clubId(row.womens_team_id)&&Boolean(row.team_id)!==Boolean(row.womens_team_id)&&
  text(row.historical_name)&&optionalText(row.historical_league)&&optionalText(row.historical_division)&&optionalText(row.historical_country)&&text(row.club_state))&& (value.directoryResults===undefined||(value.results.length===0&&Array.isArray(value.directoryResults)&&value.directoryResults.length<=8&&value.directoryResults.every(row=>record(row)&&identifier(row.id)&&text(row.name)&&optionalText(row.country)&&optionalText(row.league_name)&&(row.source==="teams"||row.source==="womens_teams"))));
 return Array.isArray(value.claims)&&value.claims.length<=100&&Array.isArray(value.missingClubs)&&value.missingClubs.length<=100&&
  value.claims.every(row=>record(row)&&identifier(row.id)&&clubId(row.team_id)&&clubId(row.womens_team_id)&&seasons(row)&&text(row.verification_status)&&optionalText(row.start_date)&&optionalText(row.end_date)&&
   (row.currentDirectoryClub===undefined||(row.verification_status==="pending"&&record(row.currentDirectoryClub)&&text(row.currentDirectoryClub.name)))&& (row.historicalClub==null||(record(row.historicalClub)&&optionalText(row.historicalClub.name)&&optionalText(row.historicalClub.league)&&optionalText(row.historicalClub.division)&&optionalText(row.historicalClub.country))))&&
  value.missingClubs.every(row=>record(row)&&identifier(row.id)&&text(row.historical_name)&&seasons(row)&&text(row.status));
}
export async function requestCareer<T>(origin:string,token:string,path:"claims"|"historical-clubs",options:{query?:URLSearchParams;body?:object;signal?:AbortSignal}={},request: NativeJsonFetch = fetch):Promise<T>{
 if(!token||token.length>16384||/\s/.test(token)||options.signal?.aborted)throw Error("Sign in to manage career history.");
 const endpoint=careerRequestUrl(origin,path,options.query);
 const signal=options.signal??new AbortController().signal;
 const cancelled=options.body?"Claim confirmation interrupted. Reload saved claims before retrying.":"Career history is not available to this session.";
 const response=await awaitAbortable(()=>request(endpoint,{method:options.body?"POST":"GET",cache:"no-store",redirect:"error",headers:{Authorization:"Bearer "+token,...(options.body?{"Content-Type":"application/json"}:{})},...(options.body?{body:JSON.stringify(options.body)}:{}),signal}),signal,cancelled);
 if(!response.ok){const message=response.status===404?"Career history is not available on this server. Try again later.":response.status===409?"This claim already exists.":response.status===401||response.status===403?"Career history is not available to this session.":response.status===400?"Check your team and season details.":"Career history is unavailable. Try again.";throw Error(message);}
 if(response.redirected||response.url!==endpoint||options.signal?.aborted)throw Error("Career history is not available to this session.");
 const result:unknown=await awaitAbortable(()=>response.json(),signal,cancelled);
 if(options.signal?.aborted)throw Error("Career history is not available to this session.");
 if(!validCareerReply(result,path,options.body))throw Error("Career service returned an unexpected response. Reload before retrying.");
 return result as T;
}

export function careerTimeline(rows:readonly Claim[]){
 return [...rows].sort((a,b)=>b.season_start_year-a.season_start_year||b.season_end_year-a.season_end_year).map(row=>{
  const club=row.historicalClub;
  const clean=(value:unknown)=>typeof value==="string"?value.trim():"";
  const season=row.season_start_year===row.season_end_year?String(row.season_start_year):row.season_start_year+"–"+row.season_end_year;
  const status=({pending:"Pending verification",verified:"Verified",rejected:"Rejected",revoked:"Verification revoked"} as Record<string,string>)[row.verification_status];
  return {id:row.id,name:clean(club?.name)||(row.verification_status==="pending"&&clean(row.currentDirectoryClub?.name)?clean(row.currentDirectoryClub?.name)+" (current directory; season unverified)":"Historical club name unavailable"),detail:[season,row.womens_team_id?"Women’s":"Men’s",clean(club?.league),clean(club?.division),clean(club?.country)].filter(Boolean).join(" · "),status:typeof status==="string"?status:"Verification status unavailable"};
 });
}

// Private, bounded summary of separately verified historical claims only.
// Not identity proof, travel evidence, or a complete career when truncated.
export function verifiedCareerPassport(rows: readonly Claim[], partial: boolean) {
 const clubs = new Set<string>(), countries = new Map<string,string>(), records = new Set<string>();
 let unresolved = 0;
 const seen = new Set<string>();
 for (const row of rows) {
  if (row.verification_status !== "verified" || seen.has(row.id)) continue;
  seen.add(row.id);
  const id = row.team_id ?? row.womens_team_id;
  const country = typeof row.historicalClub?.country === "string" ? row.historicalClub.country.trim().replace(/\s+/g," ") : "";
  const name = typeof row.historicalClub?.name === "string" ? row.historicalClub.name.trim() : "";
  if (!id || Boolean(row.team_id) === Boolean(row.womens_team_id) || !name || !country || country.length > 100 ||
      !Number.isInteger(row.season_start_year) || !Number.isInteger(row.season_end_year) ||
      row.season_end_year < row.season_start_year || row.season_end_year > row.season_start_year + 1) { unresolved++; continue; }
  const club = (row.womens_team_id ? "womens:" : "mens:") + id.toLowerCase();
  clubs.add(club);
  records.add(club + ":" + row.season_start_year + ":" + row.season_end_year);
  const key = country.toLocaleLowerCase();
  if (!countries.has(key)) countries.set(key,country);
 }
 return { clubs: clubs.size, seasons: records.size, countries: [...countries.values()].sort((a,b)=>a.localeCompare(b)), unresolved, partial };
}

export function careerHistoryPage(offset:number){
 if(!Number.isSafeInteger(offset)||offset<0||offset>10000||offset%100!==0)throw Error("Invalid career history page.");
 return new URLSearchParams({offset:String(offset)});
}
export function confirmCareerClaim(body:object,ack:{id:string;kind:string;status:string},saved:History|null,nowYear=new Date().getUTCFullYear()){
 const input=body as Record<string,unknown>,season=parseCareerSeason(input.season,nowYear);
 if(!season||!saved||ack.status!=="pending"||ack.kind!==input.kind||!ack.id)return false;
 const years=(r:{season_start_year:number;season_end_year:number})=>r.season_start_year===season.startYear&&r.season_end_year===season.endYear;
 if(ack.kind==="claim"){
  if(typeof input.id!=="string"||!input.id)return false;
  const id=input.id.toLowerCase();
  const matches=saved.claims.filter(r=>r.id===ack.id);
  return matches.length===1&&matches[0].verification_status==="pending"&&years(matches[0])&&(input.source==="teams"?matches[0].team_id?.toLowerCase()===id&&matches[0].womens_team_id===null:input.source==="womens_teams"&&matches[0].womens_team_id?.toLowerCase()===id&&matches[0].team_id===null);
 }
 if(ack.kind!=="missing_club")return false;
 const matches=saved.missingClubs.filter(r=>r.id===ack.id),clean=(v:unknown)=>typeof v==="string"?v.trim()||null:null;
 return matches.length===1&&matches[0].status==="pending"&&years(matches[0])&&matches[0].historical_name===clean(input.name)&&matches[0].country===clean(input.country)&&matches[0].league_name===clean(input.league)&&matches[0].city===clean(input.city)&&matches[0].division===clean(input.division)&&matches[0].basketball_type===input.basketballType;
}

/** Home for each exact verified club, without assuming permission to submit. */
export function verifiedClubReviewLinks(rows:readonly Claim[]) {
 const result=new Map<string,{id:string;name:string;directory:"men"|"women"}>();
 for(const row of rows){
  if(row.verification_status!=="verified" || Boolean(row.team_id)===Boolean(row.womens_team_id))continue;
  const id=row.team_id??row.womens_team_id;
  const name=row.historicalClub?.name?.trim();
  if(!id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || !name)continue;
  const directory=row.womens_team_id?"women":"men";
  const key=directory+":"+id.toLowerCase();
  if(!result.has(key))result.set(key,{id,name,directory});
 }
 return [...result.values()];
}
