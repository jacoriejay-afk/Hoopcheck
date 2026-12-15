import { evaluateProviderRights, type RightsGrant } from "./hoopdata-provider-rights";
import { retryAfterTime } from "./hoopdata-provider-fetch";

export const fixtureProviders = ["highlightly","sportapi","sportdb"] as const;
export type FixtureProvider = typeof fixtureProviders[number];
export type ScheduleFixture = { provider: FixtureProvider; gameId: string; leagueId: string; homeId: string; awayId: string; tipoff: string; status: "scheduled" | "postponed" | "cancelled" };
const record = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : {};
const id = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? String(v) : null;
const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
export function fixtureRequest(provider: FixtureProvider, date: string, leagueId: string, key: string): {url:string;headers:Record<string,string>} {
  if (!fixtureProviders.includes(provider) || !validDate(date) || !/^[1-9]\d*$/.test(leagueId) || !key) throw Error("Invalid fixture request");
  const query = new URLSearchParams({date,timezone:"UTC",league:leagueId});
  if (provider === "highlightly") return {url:"https://basketball.highlightly.net/matches?" + new URLSearchParams({date,timezone:"Etc/UTC",leagueId,limit:"100",offset:"0"}),headers:{"x-rapidapi-key":key}};
  if (provider === "sportapi") return {url:"https://sportapi.ai/api/basketball/games/date/"+date+"?"+new URLSearchParams({tz:"UTC",league:leagueId}),headers:{"X-Api-Key":key}};
  query.set("per_page","100"); query.set("page","1");
  return {url:"https://sportdb.io/v1/basketball/fixtures?"+query,headers:{"X-API-Key":key}};
}
export function parseFixtureDay(provider:FixtureProvider,payload:unknown,date:string,leagueId:string):ScheduleFixture[]|null {
  if (!fixtureProviders.includes(provider) || !validDate(date)) return null;
  const body=record(payload), page=record(body.pagination), paging=record(body.paging);
  const rows=provider==="sportdb"?body.response:body.data;
  if (!Array.isArray(rows) || rows.length>1000) return null;
  if (provider==="highlightly" && (page.totalCount!==rows.length || page.offset!==0 || typeof page.limit!=="number" || page.limit<rows.length)) return null;
  if (provider==="sportapi" && (body.success!==true || body.count!==rows.length || body.date!==date)) return null;
  if (provider==="sportdb" && (!Array.isArray(body.errors) || body.errors.length!==0 || body.results!==rows.length || paging.current!==1 || (paging.total!==1 && !(rows.length===0 && paging.total===0)))) return null;
  const seen=new Set<string>(), out:ScheduleFixture[]=[];
  for(const item of rows){
    const row=record(item), league=record(row.league), fixture=provider==="sportdb"?record(row.fixture):row;
    const teams=record(row.teams);
    const home=record(provider==="highlightly"?row.homeTeam:provider==="sportapi"?row.home:teams.home);
    const away=record(provider==="highlightly"?row.awayTeam:provider==="sportapi"?row.away:teams.away);
    const gameId=id(fixture.id), lid=id(league.id), homeId=id(home.id), awayId=id(away.id);
    if(!gameId || seen.has(gameId) || lid!==leagueId || !homeId || !awayId || homeId===awayId) return null;
    seen.add(gameId);
    const rawStatus=provider==="highlightly"?record(row.state).description:provider==="sportapi"?row.status:record(fixture.status).short;
    if(typeof rawStatus!=="string") return null;
    const raw=rawStatus.toLowerCase();
    const status= ["ns","not started"].includes(raw)?"scheduled": ["post","pst","postponed"].includes(raw)?"postponed": ["canc","cancelled","canceled"].includes(raw)?"cancelled":null;
    if(!status) continue; // Never import scores, periods, unconfirmed or finished games.
    const time=provider==="sportapi"?row.start:fixture.date;
    if(typeof time!=="string" || !validDate(time.slice(0,10)) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(time) || !Number.isFinite(Date.parse(time))) return null;
    const tipoff=new Date(time).toISOString();
    if(tipoff.slice(0,10)!==date) return null;
    out.push({provider,gameId,leagueId,homeId,awayId,tipoff,status});
  }
  return out;
}
type Dependencies = {reserve:(provider:FixtureProvider)=>Promise<boolean|"already-claimed">; blockUntil:(provider:FixtureProvider,until:string)=>Promise<void>; fetcher:typeof fetch; now:()=>Date};
/** One approved league/date, one request. Never publish or persist a raw payload. */
export async function fetchInternationalFixtureDay(input:{provider:FixtureProvider; date:string; leagueId:string; key?:string; plan:string; grants:readonly RightsGrant[]; includeReviewRows?:boolean},deps:Dependencies) {
  const {provider,date,leagueId,key,plan,grants}=input;
  if(!key) return {state:"not-configured" as const};
  const authorized=()=>evaluateProviderRights({provider,competitionId:leagueId,kind:"fixtures",use:"evaluate",plan},grants,deps.now()).allowed;
  if(!authorized()) return {state:"rights-blocked" as const};
  const request=fixtureRequest(provider,date,leagueId,key);
  try {
    const reservation=await deps.reserve(provider);
    if(reservation==="already-claimed")return {state:"already-claimed" as const};
    if(reservation!==true)return {state:"budget-blocked" as const};
  } catch {return {state:"budget-unavailable" as const};}
  if(!authorized()) return {state:"rights-blocked" as const};
  let response:Response;
  try {response=await deps.fetcher(request.url,{headers:{...request.headers,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});}
  catch {try {await deps.blockUntil(provider,retryAfterTime(null,deps.now()));} catch {return {state:"budget-unavailable" as const};} return {state:"provider-error" as const};}
  if(!response.ok){
    if(response.status===408 || response.status===429 || response.status>=500){try{await deps.blockUntil(provider,retryAfterTime(response.headers.get("Retry-After"),deps.now()));}catch{return {state:"budget-unavailable" as const};}}
    return {state:"provider-error" as const};
  }
  try {
    const payload:unknown=await response.json();
    const fixtures=parseFixtureDay(provider,payload,date,leagueId);
    if(!authorized()) return {state:"rights-blocked" as const};
    if(!fixtures)return {state:"invalid-response" as const};
    const reviewRows=input.includeReviewRows?fixtureReviewRows(provider,payload,fixtures):undefined;
    return {state:"ok" as const,fixtures,reviewRows};
  } catch {return {state:"invalid-response" as const};}
}

/** Minimal evaluation-only identities; never stage labels or provider artwork. */
function fixtureReviewRows(provider:FixtureProvider,payload:unknown,fixtures:readonly ScheduleFixture[]){
 const wanted=new Set(fixtures.map(f=>f.gameId)),body=record(payload);
 const rows=provider==="sportdb"?body.response:body.data;
 const label=(v:unknown)=>typeof v==="string"?v.trim().slice(0,120):"";
 if(!Array.isArray(rows))return [];
 return rows.flatMap(item=>{
   const r=record(item),f=provider==="sportdb"?record(r.fixture):r,teams=record(r.teams);
   const gameId=id(f.id);if(!gameId||!wanted.has(gameId))return [];
   const home=record(provider==="highlightly"?r.homeTeam:provider==="sportapi"?r.home:teams.home);
   const away=record(provider==="highlightly"?r.awayTeam:provider==="sportapi"?r.away:teams.away);
   return [{gameId,leagueName:label(record(r.league).name),homeId:id(home.id),homeName:label(home.name),awayId:id(away.id),awayName:label(away.name)}];
 }).slice(0,100);
}

/** Provider plans are independent. Once any explicit provider setting is present,
 * a missing plan must never inherit a different provider's legacy plan. */
export function resolveInternationalFixturePlan(provider:FixtureProvider,env:Record<string,string|undefined>):string|null {
 const names:Record<FixtureProvider,string>={highlightly:"HOOPDATA_HIGHLIGHTLY_PLAN",sportapi:"HOOPDATA_SPORTAPI_PLAN",sportdb:"HOOPDATA_SPORTDB_PLAN"};
 if(!fixtureProviders.includes(provider))return null;
 const explicit=Object.values(names).some(name=>env[name]!==undefined);
 const value=explicit?env[names[provider]]:env.HOOPDATA_INTERNATIONAL_PLAN;
 return typeof value==="string"&&value.length>0&&value.length<=100&&value.trim()===value&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
}
