import {gameDisplayState} from "./gameFreshness.ts";
import type {LiveGame} from "./liveGames";
export type GameSection = "current"|"results"|"delayed";
/** Display partition only; never mutates provider data, predictions or canonical results. */
export function partitionGameSections(games: readonly LiveGame[], nowMs:number, checkedAtMs:number|null):Record<GameSection,LiveGame[]>{
 const result:Record<GameSection,LiveGame[]>={current:[],results:[],delayed:[]};
 const tip=(g:LiveGame)=>{const v=Date.parse(g.scheduled_at||g.started_at||"");return Number.isFinite(v)?v:0;};
 for(const game of games){
  const state=gameDisplayState(game,nowMs,checkedAtMs);
  const bucket=state.kind==="live"||state.kind==="upcoming"?"current":state.kind==="final"||state.kind==="cancelled"||state.kind==="postponed"?"results":"delayed";
  result[bucket].push(game);
 }
 result.current.sort((a,b)=>Number(gameDisplayState(b,nowMs,checkedAtMs).isLive)-Number(gameDisplayState(a,nowMs,checkedAtMs).isLive)||tip(a)-tip(b)||a.id.localeCompare(b.id));
 for(const key of ["results","delayed"] as const)result[key].sort((a,b)=>tip(b)-tip(a)||a.id.localeCompare(b.id));
 return result;
}
