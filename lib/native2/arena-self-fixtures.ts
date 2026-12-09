// Pure display helpers; the transactional self check-in RPC remains authoritative.
export const ARENA_FIXTURE_FIELDS="id,team_id,opponent_team_id,opponent_name,status,scheduled_at,started_at,ends_at,league_name" as const;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type ArenaGameSummary={gameId:string;homeName:string;awayName:string;leagueName:string|null;tipoff:string|null};
const object=(v:unknown):Record<string,unknown>|null=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
const date=(v:unknown)=>typeof v==="string"?Date.parse(v):NaN;
const name=(v:unknown)=>typeof v==="string"&&v.trim()&&v.length<=200?v.trim():null;
export function arenaGameWindowOpen(value:unknown,now:number):boolean{
 const g=object(value);if(!g||!Number.isFinite(now))return false;
 const start=date(g.scheduled_at??g.started_at),end=g.ends_at===null?Infinity:date(g.ends_at);
 return (g.status==="scheduled"||g.status==="live")&&Number.isFinite(start)&&start>=now-4*3600000&&start<=now+3600000&&end>=now;
}
export function arenaGameSummary(value:unknown,teams:ReadonlyMap<string,string>):ArenaGameSummary|null{
 const g=object(value);
 if(!g||typeof g.id!=="string"||!uuid.test(g.id))return null;
 const home=typeof g.team_id==="string"?name(teams.get(g.team_id)):null;
 const away=typeof g.opponent_team_id==="string"?name(teams.get(g.opponent_team_id)):null;
 const start=g.scheduled_at??g.started_at;
 return {gameId:g.id.toLowerCase(),homeName:home??"Home team",awayName:away??name(g.opponent_name)??"Away team",leagueName:name(g.league_name),tipoff:typeof start==="string"&&Number.isFinite(date(start))?new Date(start).toISOString():null};
}
export function arenaTeamIds(games:readonly unknown[]):string[]{
 return Array.from(new Set(games.flatMap(v=>{
  const g=object(v);return g?[g.team_id,g.opponent_team_id].filter((id):id is string=>typeof id==="string"&&uuid.test(id)):[];
 })));
}
