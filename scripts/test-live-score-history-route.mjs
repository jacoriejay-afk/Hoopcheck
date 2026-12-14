import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
const compile = path => ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const route = compile("../app/api/cron/live-basketball/route.ts");
const day = "2026-11-29", now = "2026-12-11T18:00:00Z";
const game = {id:123,date:day+"T18:00:00Z",league:{id:10},status:{short:"FT"},teams:{home:{id:100,name:"Home"},away:{id:200,name:"Away"}},scores:{home:{total:80},away:{total:90}}};
const live = {id:"row-123",provider_source:"api-sports-basketball",provider_game_id:"123",provider_league_id:10,team_id:"home",opponent_team_id:"away",scheduled_at:day+"T18:00:00.000Z",status:"live",home_score:35,away_score:40,score_updated_at:day+"T19:00:00Z",ends_at:null,period_label:"Q2"};
function harness(opts={}) {
  let clock=Date.parse(now),fetches=0,reservations=0,updates=0,cooldowns=0;
  const config={LIVE_SCORES_CRON_SECRET:"fixture-secret",API_SPORTS_BASKETBALL_KEY:"fixture-provider",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.example",SUPABASE_SERVICE_ROLE_KEY:"fixture-service",API_SPORTS_APPROVED_BASKETBALL_LEAGUE_IDS:"10",HOOPDATA_QUOTA_GUARD_ENABLED:"true",HOOPDATA_HISTORICAL_RECONCILIATION_DATES:day,HOOPDATA_HISTORICAL_RECONCILIATION_EXPIRES_AT:"2026-12-11T18:01:00Z",...opts.config};
  const targets=(opts.targets??[live]).map(row=>({...row})),events=[];
  class Clock extends Date { constructor(...args){super(...(args.length?args:[clock]));} static now(){return clock;} }
  const expire=()=>{clock=Date.parse("2026-12-11T18:02:00Z");};
  const mappings=[{provider_team_id:100,team_id:"home"},{provider_team_id:200,team_id:"away"}];
  const db={rpc:async(name,args)=>{
    assert.equal(args.p_pool,"api-sports-basketball");
    if(name==="hoopdata_block_provider"){cooldowns++;events.push("cooldown");return {data:true,error:null};}
    assert.equal(name,"hoopdata_reserve_request");reservations++;events.push("reserve");
    if(opts.expireOnReserve)expire();
    return {data:opts.reserve??true,error:opts.reservationError??null};
  },from(table){
    assert.ok(["fan_live_team_provider_map","fan_live_games"].includes(table),"History must not touch reminders or unrelated tables");
    const filters=[];let patch=null;
    const matches=row=>filters.every(([op,k,v])=>op==="eq"||op==="is"?row[k]===v:op==="gte"?Date.parse(row[k])>=Date.parse(v):Date.parse(row[k])<Date.parse(v));
    return {eq(k,v){filters.push(["eq",k,v]);return this;},is(k,v){filters.push(["is",k,v]);return this;},gte(k,v){filters.push(["gte",k,v]);return this;},lt(k,v){filters.push(["lt",k,v]);return this;},order(){return this;},
      range:async()=>({data:mappings,count:mappings.length,error:null}),
      limit:async()=>{assert.equal(table,"fan_live_games");const selected=targets.filter(matches).map(row=>({...row}));if(opts.expireOnRead)expire();return {data:selected,count:opts.targetCount??selected.length,error:null};},
      update(value){assert.equal(table,"fan_live_games");patch=value;return this;},
      select(columns){if(!patch)return this;
        assert.equal(columns,"id");updates++;events.push("update");
        assert.deepEqual(Object.keys(patch).sort(),["away_score","home_score","period_label","score_updated_at","status"]);
        if(opts.concurrent && updates===1)Object.assign(targets[0],{home_score:99,score_updated_at:now});
        if(opts.failUpdate===updates)return Promise.resolve({data:null,error:{code:"fixture-failure"}});
        const changed=targets.filter(matches);for(const row of changed)Object.assign(row,patch);
        return Promise.resolve({data:changed.map(row=>({id:row.id})),error:null});
      },upsert(){throw Error("History cannot insert fixtures");},insert(){throw Error("History cannot insert rows");}
    };
  }};
  function load(path){const e={};new Function("exports","Date",compile(path))(e,Clock);return e;}
  const exports={};new Function("require","exports","process","fetch","Date","console",route)(name=>{
    if(name==="next/server")return {NextResponse:Response};
    if(name==="@supabase/supabase-js")return {createClient:()=>db};
    if(name.endsWith("/pregame-reminders"))return {sendPregameReminders:()=>{throw Error("Historical repair must not run reminders");}};
    if(name.endsWith("game-availability"))return {GAME_CHAT_OPEN_EARLY_MINUTES:60};
    if(name.endsWith("live-score-schedule"))return load("../lib/live-score-schedule.ts");
    if(name.endsWith("live-score-history"))return load("../lib/live-score-history.ts");
    if(name.endsWith("hoopdata-ingestion"))return load("../lib/hoopdata-ingestion.ts");
    if(name.endsWith("hoopdata-provider-fetch"))return {retryAfterTime:()=>"2026-12-11T18:03:00Z"};
    throw Error(name);
  },exports,{env:config},async(url,init)=>{
    fetches++;events.push("fetch");assert.equal(new URL(url).searchParams.get("date"),day);assert.equal(init.redirect,"error");
    if(opts.expireOnFetch)expire();
    if(opts.providerStatus)return Response.json({},{status:opts.providerStatus});
    return Response.json(opts.payload??{results:1,response:[game]});
  },Clock,{error(){}});
  const run=(query="reconcile_date="+day,auth="Bearer fixture-secret")=>exports.GET(new Request("https://fixture.example?"+query,{headers:{Authorization:auth}}));
  return {run,targets,events,counts:()=>({fetches,reservations,updates,cooldowns})};
}
test("historical route denies unauthorized, unapproved and unguarded requests before fetch",async()=>{
  for(const [opts,status,q,auth] of [[{},401,undefined,"Bearer invalid"],[{config:{API_SPORTS_APPROVED_BASKETBALL_LEAGUE_IDS:""}},503],[{config:{HOOPDATA_HISTORICAL_RECONCILIATION_DATES:""}},400],[{config:{HOOPDATA_HISTORICAL_RECONCILIATION_EXPIRES_AT:now}},400],[{config:{HOOPDATA_QUOTA_GUARD_ENABLED:"false"}},503],[{},400,"reconcile_date="+day+"&reconcile_date="+day]]){
    const h=harness(opts);assert.equal((await h.run(q,auth)).status,status);assert.deepEqual(h.counts(),{fetches:0,reservations:0,updates:0,cooldowns:0});
  }
});
test("quota exhaustion and reservation error never fetch or mutate",async()=>{
  for(const [opts,status] of [[{reserve:false},429],[{reservationError:{code:"fixture"}},503]]){const h=harness(opts);assert.equal((await h.run()).status,status);assert.deepEqual(h.events,["reserve"]);}
  const h=harness({providerStatus:429});assert.equal((await h.run()).status,502);assert.deepEqual(h.events,["reserve","fetch","cooldown"]);
});
test("approval expiry during reservation, fetch or target read prevents updates",async()=>{
  for(const opts of [{expireOnReserve:true},{expireOnFetch:true},{expireOnRead:true}]){const h=harness(opts);assert.equal((await h.run()).status,400);assert.equal(h.counts().updates,0);if(opts.expireOnReserve)assert.equal(h.counts().fetches,0);}
});
test("incomplete or malformed provider envelopes and target inventories fail closed",async()=>{
  for(const payload of [{response:[game]},{results:2,response:[game]},{results:1,response:[game],errors:{limit:"fixture"}},{results:2,response:[game,game]},{results:1,response:[game],paging:{current:1,total:2}}]){const h=harness({payload});assert.equal((await h.run()).status,502);assert.equal(h.counts().updates,0);}
  const h=harness({targetCount:2});assert.equal((await h.run()).status,500);assert.equal(h.counts().updates,0);
});
test("historical repair updates only existing verified finals and replay cannot mutate twice",async()=>{
  const h=harness({payload:{results:3,response:[game,{...game,id:456},{...game,id:789,league:{id:11}}]},targets:[live,{...live,id:"unlicensed",provider_game_id:"789",provider_league_id:11},{...live,id:"missing",provider_game_id:"321"}]});
  const r=await h.run();assert.equal(r.status,200);const b=await r.json();assert.equal(b.matchedGames,1);assert.equal(b.historicalUnresolvedGames,2);assert.equal(h.targets[0].status,"final");assert.equal(h.targets[0].ends_at,null);assert.equal(h.targets[1].status,"live");assert.equal(h.targets[2].status,"live");assert.deepEqual(h.events,["reserve","fetch","update"]);
  const replay=await h.run();assert.equal(replay.status,200);assert.equal((await replay.json()).matchedGames,0);assert.equal(h.counts().updates,1);
});
test("compare-and-set protects a concurrent correction and a failed write can safely resume",async()=>{
  const h=harness({concurrent:true});const r=await h.run();assert.equal(r.status,200);assert.equal((await r.json()).historicalUnresolvedGames,1);assert.equal(h.targets[0].home_score,99);assert.equal(h.targets[0].status,"live");
  const partial=harness({targets:[live,{...live,id:"row-456",provider_game_id:"456"}],payload:{results:2,response:[game,{...game,id:456}]},failUpdate:2});
  assert.equal((await partial.run()).status,500);assert.equal(partial.targets[0].status,"final");assert.equal(partial.targets[1].status,"live");
  const resumed=await partial.run();assert.equal(resumed.status,200);assert.equal((await resumed.json()).matchedGames,1);assert.equal(partial.targets[1].status,"final");assert.equal(partial.counts().updates,3);
});
