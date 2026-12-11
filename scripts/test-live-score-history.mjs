import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../lib/live-score-history.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};new Function("exports",code)(exports);
const {selectHistoricalReconciliationDay:select,historicalFinalPatch:patch}=exports;
const now=new Date("2026-12-11T18:00:00Z"),expiry="2026-12-12T17:00:00Z",dates="2026-11-24,2026-11-25,2026-11-28,2026-11-29";
const live={provider_game_id:"123",provider_league_id:10,team_id:"home",opponent_team_id:"away",scheduled_at:"2026-11-29T18:00:00Z",status:"live",home_score:35,away_score:40,score_updated_at:"2026-11-29T19:00:00Z",ends_at:null};
const final={...live,status:"final",home_score:80,away_score:90,score_updated_at:now.toISOString()};
test("historical repair is explicitly dated and expires within 24 hours",()=>{
  assert.deepEqual(select("2026-11-29",dates,expiry,now),{date:"2026-11-29",dayOffset:-12});
  for(const [d,e] of [[undefined,expiry],[dates,undefined],[dates,"2026-12-11T18:00:00Z"],[dates,"2026-12-13T18:00:00Z"],[dates,"2026-02-30T18:00:00Z"],[dates+",2026-11-28",expiry],["2026-11-29,2026-11-29",expiry]])assert.equal(select("2026-11-29",d,e,now),null);
  assert.equal(select("2026-11-30",dates,expiry,now),null);
});
test("historical dates are bounded and calendar-valid in Baku",()=>{
  for(const d of ["2026-11-10","2026-12-04","2026-12-11","2026-12-12","2026-11-31","2026-11-00"])assert.equal(select(d,d,expiry,now),null);
  assert.equal(select("2026-11-11","2026-11-11",expiry,now).dayOffset,-30);
  assert.equal(select("2026-12-03","2026-12-03",expiry,now).dayOffset,-8);
  assert.equal(select("2026-12-04","2026-12-04",expiry,new Date("2026-12-11T20:00:00Z")).dayOffset,-8);
});
test("confirmed historical final updates only result fields, never time or identities",()=>{
  assert.deepEqual(patch(live,final,now),{status:"final",home_score:80,away_score:90,score_updated_at:now.toISOString(),period_label:null});
  assert.equal(patch(live,{...final,home_score:0},now).home_score,0);
});
test("missing, stale, conflicting or non-final provider records cannot repair a game",()=>{
  for(const change of [{status:"live"},{status:"scheduled"},{status:"cancelled"},{provider_game_id:"456"},{provider_league_id:11},{team_id:"other"},{opponent_team_id:null},{scheduled_at:"2026-11-30T18:00:00Z"},{home_score:null},{away_score:-1},{home_score:1.5},{score_updated_at:live.score_updated_at},{score_updated_at:"2026-12-12T00:00:00Z"}])assert.equal(patch(live,{...final,...change},now),null);
  for(const change of [{status:"final"},{ends_at:"2026-11-29T20:00:00Z"},{score_updated_at:"invalid"},{opponent_team_id:null}])assert.equal(patch({...live,...change},final,now),null);
});
