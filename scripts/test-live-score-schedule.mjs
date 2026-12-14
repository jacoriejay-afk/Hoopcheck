import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../lib/live-score-schedule.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exports = {};
new Function("exports", compiled)(exports);
const { selectFixtureSyncDay, selectReconciliationDay } = exports;
const historyExports = {};
new Function("exports", ts.transpileModule(readFileSync(new URL("../lib/live-score-history.ts", import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(historyExports);
function loadFixtureHelper(name){
  const paths={"../../../lib/fan-prediction-xp":"../lib/fan-prediction-xp.ts","../../../lib/live-game-status":"../lib/live-game-status.ts","../../../../lib/hoopdata-ingestion":"../lib/hoopdata-ingestion.ts"};
  if(!Object.hasOwn(paths,name))throw Error(name);
  const source=readFileSync(new URL(paths[name],import.meta.url),"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const loaded={exports:{}};
  new Function("exports",code)(loaded.exports);
  return loaded.exports;
}

const bakuDate = (day, hour, minute = 7) =>
  new Date(`2026-11-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+04:00`);

test("96 daily slots reserve seven future fixtures and three previous-day checks", () => {
  const distribution = new Map();
  for (let hour = 0; hour < 24; hour++) {
    for (const minute of [7, 22, 37, 52]) {
      const { date, dayOffset } = selectFixtureSyncDay(bakuDate(24, hour, minute));
      assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
      distribution.set(dayOffset, (distribution.get(dayOffset) || 0) + 1);
    }
  }
  assert.equal(distribution.get(0), 86, "Keep most calls for today's live scores");
  assert.equal(distribution.get(-1), 3, "Revisit yesterday across midnight and check for delayed finals");
  for (let offset = 1; offset <= 7; offset++) {
    assert.equal(distribution.get(offset), 1, `Coverage for future day +${offset}`);
  }
  assert.equal([...distribution.values()].reduce((n, x) => n + x, 0), 96);
});

test("fixture date rotates correctly through month and year boundaries in Asia/Baku", () => {
  assert.deepEqual(selectFixtureSyncDay(bakuDate(24, 0, 7)), { date: "2026-11-25", dayOffset: 1 });
  assert.deepEqual(selectFixtureSyncDay(bakuDate(24, 18, 7)), { date: "2026-12-01", dayOffset: 7 });
  assert.deepEqual(selectFixtureSyncDay(bakuDate(24, 21, 7)), { date: "2026-11-23", dayOffset: -1 });
  assert.deepEqual(selectFixtureSyncDay(bakuDate(24, 21, 22)), { date: "2026-11-24", dayOffset: 0 });
  assert.deepEqual(selectFixtureSyncDay(bakuDate(24, 0, 22)), { date: "2026-11-23", dayOffset: -1 });
  assert.deepEqual(selectFixtureSyncDay(bakuDate(24, 2, 7)), { date: "2026-11-23", dayOffset: -1 });
  assert.deepEqual(selectFixtureSyncDay(new Date("2026-12-31T20:07:00Z")), { date: "2027-01-02", dayOffset: 1 });
  assert.deepEqual(selectFixtureSyncDay(new Date("2028-02-28T20:07:00Z")), { date: "2028-03-01", dayOffset: 1 });
  assert.throws(() => selectFixtureSyncDay(new Date(NaN)), /Invalid sync time/);
});

test("cron uses one existing authenticated, bounded provider request per invocation", () => {
  const handler = readFileSync(new URL("../app/api/cron/live-basketball/route.ts", import.meta.url), "utf8");
  const workflow = readFileSync(new URL("../.github/workflows/live-basketball-score-sync.yml", import.meta.url), "utf8");
  assert.match(handler, /selectFixtureSyncDay\(\)/);
  assert.match(handler, /const \{ date: fixtureDate, dayOffset \} = recovery \?\? scheduledDay/);
  assert.match(handler, /const supplied = request\.headers\.get\("authorization"\)/);
  assert.match(handler, /supplied !== `Bearer \$\{secret\}`/);
  assert.match(handler, /AbortSignal\.timeout\(12000\)/);
  assert.match(handler, /cache: "no-store"/);
  assert.equal((handler.match(/await fetch\(/g) || []).length, 1, "Never expand provider calls per invocation");
  assert.match(handler, /upsert\(scheduleTick\?rows\.map\(fixtureFields\):rows, \{ onConflict: "provider_source,provider_game_id" \}\)/);
  assert.match(workflow, /cron: "7,22,37,52 \* \* \* \*"/);
  assert.match(workflow, /LIVE_SCORES_CRON_SECRET/);
  assert.match(workflow, /timeout-minutes: 1/);
  assert.ok(workflow.includes("if: github.ref == 'refs/heads/main'"),"Production sync must never execute from a candidate branch");
  const receipt = readFileSync(new URL("../scripts/live-score-sync-receipt.sh", import.meta.url), "utf8");
  assert.ok(workflow.includes('bash scripts/live-score-sync-receipt.sh "$status" "$body" "$RECONCILE_DATE"'));
  assert.ok(receipt.includes(".reconciliation == true and .fixtureDate == $requested"),"Recovery requires a matching date receipt");
  assert.ok(receipt.includes('--arg requested "$requested"'));
});

test("provider snapshots record receipt times and page through active provider mappings", () => {
  const source = readFileSync(new URL("../app/api/cron/live-basketball/route.ts", import.meta.url), "utf8");
  assert.match(source,/score_updated_at: receivedAt/);
  assert.match(source,/const receivedAt = new Date\(\).toISOString\(\)/);
  assert.match(source, /\.eq\("active", true\)[\s\S]*?\.range\(offset, offset \+ 499\)/);
  assert.match(source,/Object.keys\(payload.errors\).length > 0/);
  assert.doesNotMatch(source, /\.from\("teams"\)|\.insert\(newMappings\)/);
});

test("production prediction listing bounds dates before the limit and falls back only for missing freshness column", async () => {
  const src=readFileSync(new URL("../app/api/game-predictions/route.ts",import.meta.url),"utf8");
  const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const calls=[],fixture={id:"fixture-game"},token="fixture-token";
  const db={from(table){assert.equal(table,"fan_live_games");const attempt=[];calls.push(attempt);return {
    select(value){attempt.push(["select",value]);return this;},
    in(key,value){attempt.push(["in",key,value]);return this;},
    gte(key,value){attempt.push(["gte",key,value]);return this;},
    lte(key,value){attempt.push(["lte",key,value]);return this;},
    order(key,options){attempt.push(["order",key,options]);return this;},
    limit(value){attempt.push(["limit",value]);return Promise.resolve(attempt[0][1].includes("score_updated_at")?{data:null,error:{code:"42703"}}:{data:[fixture],error:null});}
  };}};
  let verified=false;
  const auth={auth:{getUser:async value=>{assert.equal(value,token);verified=true;return {data:{user:{id:"fixture-user"}}};}},rpc:async name=>{assert.equal(name,"confirm_active_account_session");return {data:true,error:null};}};
  process.env.NEXT_PUBLIC_SUPABASE_URL="https://fixture.example";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="fixture-publishable";
  process.env.SUPABASE_SERVICE_ROLE_KEY="fixture-service";
  const mod={exports:{}};
  new Function("require","module","exports",code)(name=>{
    if(name==="next/server")return {NextResponse:{json:(data,init)=>Response.json(data,init)}};
    if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="fixture-service"?db:auth};
    if(name.endsWith("/mfa-core"))return {assuranceForVerifiedUser:()=>({required:false})};
    return loadFixtureHelper(name);
  },mod,mod.exports);
  const denied=await mod.exports.GET(new Request("https://fixture.example/api/game-predictions?mode=games"));
  assert.equal(denied.status,401);assert.equal(calls.length,0);
  const before=Date.now();
  const result=await mod.exports.GET(new Request("https://fixture.example/api/game-predictions?mode=games",{headers:{Authorization:"Bearer "+token}}));
  assert.equal(result.status,200);assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(await result.json(),{games:[fixture]});assert.equal(verified,true);
  assert.equal(calls.length,3);assert.ok(calls[0][0][1].includes("score_updated_at,provider_source"));assert.ok(calls[1][0][1].includes("score_updated_at"));assert.ok(!calls[1][0][1].includes("provider_source"));assert.ok(!calls[2][0][1].includes("score_updated_at"));
  for(const attempt of calls){
    assert.deepEqual(attempt.map(row=>row[0]),["select","in","gte","lte","order","order","limit"]);
    assert.equal(attempt[2][1],"scheduled_at");assert.equal(attempt[3][1],"scheduled_at");
    assert.ok(Math.abs(Date.parse(attempt[2][2])-(before-36*3600000))<10000);
    assert.ok(Math.abs(Date.parse(attempt[3][2])-(before+14*86400000))<10000);
    assert.equal(attempt[5][1],"id");assert.equal(attempt[6][1],500);
  }
});

test("fixture country comes from provider country object and incomplete matchup diagnostics are bounded",()=>{
 const source=readFileSync(new URL("../app/api/cron/live-basketball/route.ts",import.meta.url),"utf8");
 assert.match(source,/country\?: \{ id\?: number; name\?: string \}/);
 assert.match(source,/const country = game\.country\?\.name/);
 assert.match(source,/country: countryOf\(game\)/);
 assert.match(source,/if \(!opponentId && scheduledStatuses\.has\(statusOf\(game\)\)\)/);
 assert.match(source,/missingMatchupMappings\.length < 20/);
 assert.match(source,/providerTeamId:Number\.isSafeInteger\(missingId\)/);
 assert.match(source,/incompleteMatchups,\s*missingMatchupMappings,/);
 assert.equal((source.match(/await fetch\(/g)||[]).length,1);
});

test("provider sync requires approved coverage and never links an inactive or cross-country alias", async () => {
  const source = readFileSync(new URL("../app/api/cron/live-basketball/route.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const config = {
    LIVE_SCORES_CRON_SECRET: "fixture-secret",
    API_SPORTS_BASKETBALL_KEY: "fixture-provider-key",
    NEXT_PUBLIC_SUPABASE_URL: "https://fixture.example",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
  };
  const fixture = (id, leagueId, away, status = "Q2") => ({
    id, timestamp: Number.MAX_VALUE, date: "2026-11-24T10:00:00Z",
    league: { id: leagueId }, country: { name: "Portugal" }, status: { short: status },
    teams: { home: { id: 100, name: "Home" }, away },
    scores: { home: { total: 0 }, away: { total: 36 } },
  });
  const data = {
    fan_live_team_provider_map: [
      { team_id: "home", provider_team_id: 100, active: true },
      { team_id: "inactive", provider_team_id: 101, active: false },
      { team_id: "reviewed", provider_team_id: 102, active: true },
    ],
    fan_live_game_reminders: [],
  };
  const writes = [], notifications=new Map();
  let markFails=false,marks=0;
  let fetches = 0, partialPayload;
  let mappingPageCap = 1, mappingCountDelta = 0, emptyMappingPage = false;
  const db = { from(table) {
    let filters={}, marking=false;
    return {
      select() { return this; }, or() { return this; }, order() { return this; },
      is(key) {
        if(table==="fan_live_game_reminders"&&marking&&key==="notified_at"){
          if(markFails)return Promise.resolve({error:{code:"fixture-lost-mark"}});
          marks++;return Promise.resolve({error:null});
        }
        return this;
      },
      eq(key, value) {
        if(table==="fan_live_team_provider_map"){assert.equal(key,"active");assert.equal(value,true);}
        filters[key]=value;return this;
      },
      in:async()=>({data:[{id:"fresh-game",scheduled_at:new Date(Date.now()+20*60_000).toISOString(),status:"scheduled",opponent_name:"Opponent"}],error:null}),
      update(){marking=true;return this;},
      maybeSingle:async()=>{
        if(table==="user_preferences")return {data:{notifications_enabled:true},error:null};
        const row=notifications.get(filters.id);
        return {data:row&&Object.entries(filters).every(([k,v])=>row[k]===v)?{id:row.id}:null,error:null};
      },
      range: async (start, end) => {
        const active = data[table].filter(row => row.active);
        const count = active.length + mappingCountDelta;
        const page = emptyMappingPage && start > 0 ? [] : active.slice(start, Math.min(end + 1, start + mappingPageCap));
        return { data: page, error: null, count };
      },
      limit: async () => ({ data: data[table], error: null }),
      insert: async () => { throw Error("Provider sync cannot create mappings"); },
      upsert: async (rows,options) => {
        if(table==="notifications"){
          assert.deepEqual(options,{onConflict:"id",ignoreDuplicates:true});
          if(!notifications.has(rows.id))notifications.set(rows.id,rows);
        }else writes.push(...rows);
        return {error:null};
      },
    };
  } };
  const syncFixture = { exports: {} };
  let games = [
    fixture(1, 10, { id: 101, name: "Inactive" }),
    fixture(2, 10, { id: 102, name: "Rival" }),
    fixture(3, 20, { id: 900, name: "Rival" }),
    fixture(4, 10, { id: 103, name: "Conflicted" }, "POST"),
    fixture(5, 10, { id: 104, name: "Conflicted" }, "ABD"),
  ];
  new Function("require", "exports", "process", "fetch", "console", code)(name => {
    if (name === "next/server") return { NextResponse: Response };
    if (name === "@supabase/supabase-js") return { createClient: () => db };
    if(name==="node:crypto")return {createHash};
    if (name.endsWith("game-availability")) return { GAME_CHAT_OPEN_EARLY_MINUTES: 60 };
    if (name.endsWith("live-score-schedule")) return { selectFixtureSyncDay, selectReconciliationDay };
    if (name.endsWith("live-score-history")) return historyExports;
    if (name.endsWith("hoopdata-provider-fetch")) return {};
    return loadFixtureHelper(name);
  }, syncFixture.exports, { env: config }, async () => { fetches++; return Response.json(partialPayload ?? { results: games.length, response: games }); },{error(){}});
  const request = new Request("https://fixture.example", { headers: { Authorization: "Bearer fixture-secret" } });
  assert.equal((await syncFixture.exports.GET(request)).status, 503);
  config.API_SPORTS_APPROVED_BASKETBALL_LEAGUE_IDS = "0xa";
  assert.equal((await syncFixture.exports.GET(request)).status, 503);
  assert.equal(fetches, 0);
  config.API_SPORTS_APPROVED_BASKETBALL_LEAGUE_IDS = "10";
  const recoveryDate = new Date(Date.now()-86400000).toISOString().slice(0,10);
  const recover = date=>new Request("https://fixture.example?reconcile_date="+encodeURIComponent(date),{headers:{Authorization:"Bearer fixture-secret"}});
  assert.equal((await syncFixture.exports.GET(recover("2026-02-30"))).status,400);
  assert.equal((await syncFixture.exports.GET(recover(recoveryDate))).status,503);
  assert.equal(fetches,0,"Recovery must not spend an unreserved provider request");
  for (const payload of [
    {response: games},
    {results: games.length + 1, response: games},
    {results: games.length, response: games, paging: {current:1,total:2}},
    {results: 0, response: [], paging: null},
  ]) {
    partialPayload = payload;
    assert.equal((await syncFixture.exports.GET(request)).status,502);
    assert.equal(writes.length,0,"A partial date snapshot must not write scores");
  }
  partialPayload = {results:0,response:[]};
  assert.equal((await syncFixture.exports.GET(request)).status,200,"A complete empty date is valid");
  assert.equal(writes.length,0);
  partialPayload = undefined;
  const response = await syncFixture.exports.GET(request);
  assert.equal(response.status, 200);
  const receipt = await response.json();
  assert.equal(receipt.providerGamesForDate, 5);
  assert.equal(receipt.approvedGamesForDate, 4);
  assert.deepEqual(writes.map(row => [row.provider_game_id, row.opponent_team_id, row.status]), [
    ["1", null, "live"], ["2", "reviewed", "live"], ["4", null, "postponed"], ["5", null, "abandoned"],
  ]);
  assert.equal(writes[0].home_score, 0);
  assert.equal(writes[0].scheduled_at, "2026-11-24T10:00:00.000Z");
  assert.equal(writes[2].away_score, null);

  // A short server page is not end-of-inventory: the mapped rival is
  // on page two even though the request asked for 500 records.
  assert.equal(writes[1].opponent_team_id, "reviewed");
  emptyMappingPage = true;
  assert.equal((await syncFixture.exports.GET(request)).status, 500);
  assert.equal(writes.length, 4, "Incomplete mapping inventory must not publish scores");
  emptyMappingPage = false;
  mappingCountDelta = 1;
  assert.equal((await syncFixture.exports.GET(request)).status, 500);
  assert.equal(writes.length, 4, "Unconfirmed count must not publish scores");
  mappingCountDelta = 0;

  games = [games[0], games[0]];
  assert.equal((await syncFixture.exports.GET(request)).status, 502);
  assert.equal(writes.length, 4);
  games = [games[0]];
  data.fan_live_team_provider_map.push({ team_id: "ambiguous", provider_team_id: 100, active: true });
  assert.equal((await syncFixture.exports.GET(request)).status, 500);
  assert.equal(writes.length, 4);
  data.fan_live_team_provider_map.pop();
  data.fan_live_game_reminders.push({id:"old-reminder-row",game_id:"fresh-game",user_id:"owner"});
  markFails=true;
  assert.equal((await syncFixture.exports.GET(request)).status,500);
  assert.equal(notifications.size,1);
  assert.equal(marks,0);
  // A retry after the reminder acknowledgement was lost cannot notify the
  // same user about the same game twice, even if the reminder row was recreated.
  data.fan_live_game_reminders[0].id="recreated-reminder-row";
  markFails=false;
  assert.equal((await syncFixture.exports.GET(request)).status,200);
  assert.equal(notifications.size,1);
  assert.equal(marks,1);
});

test("server rejects incomplete, cancelled and expired matchups consistently for both prediction reads and writes", async()=>{
 const src=readFileSync(new URL("../app/api/game-predictions/route.ts",import.meta.url),"utf8");
 const code=ts.transpileModule(src+"\nexport {predictionLocked,completeMatchup};",{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};
 new Function("require","module","exports",code)(name=>{
   if(name==="next/server")return {NextResponse:{json:(data,init)=>Response.json(data,init)}};
   if(name==="@supabase/supabase-js")return {};
   if(name.endsWith("/mfa-core"))return {assuranceForVerifiedUser:()=>({required:false})};
   return loadFixtureHelper(name);
 },m,m.exports);
 const home="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",away="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
 const valid={team_id:home,opponent_team_id:away,status:"scheduled",scheduled_at:new Date(Date.now()+3600000).toISOString()};
 assert.equal(m.exports.predictionLocked(valid),false);
 for(const status of ["cancelled","postponed","abandoned","live","final","unknown",null])assert.equal(m.exports.predictionLocked({...valid,status}),true);
 for(const opponent_team_id of [null,"invalid",home,home.toUpperCase()])assert.equal(m.exports.predictionLocked({...valid,opponent_team_id}),true);
 for(const scheduled_at of [null,"invalid",new Date(Date.now()-1000).toISOString()])assert.equal(m.exports.predictionLocked({...valid,scheduled_at}),true);
 assert.match(src,/const locked=predictionLocked\(game\)/);
 assert.match(src,/if\(predictionLocked\(game\)\)/);
 assert.match(src,/if\(!completeMatchup\(game\)\|\|!\[game.team_id,game.opponent_team_id\]/);
});

test("fan XP endpoint authenticates, scopes history to caller and fails closed on truncated results",async()=>{
 const src=readFileSync(new URL("../app/api/game-predictions/route.ts",import.meta.url),"utf8");
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const home="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",away="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
 const past=hours=>new Date(Date.now()-hours*3600000).toISOString();
 const picks=[{game_id:"game",picked_team_id:home,updated_at:past(6)}];
 const game={id:"game",team_id:home,opponent_team_id:away,status:"final",period_label:null,home_score:80,away_score:70,scheduled_at:past(5),ends_at:past(3)};
 let role="fan",truncated=false,reads=0;
 const db={from(table){
   if(table==="profiles")return {select(){return this},eq(key,value){assert.equal(key,"id");assert.equal(value,"fan-self");return this},maybeSingle:async()=>({data:{account_type:role},error:null})};
   if(table==="game_winner_picks"){reads++;return {select(_value,options){assert.equal(options.count,"exact");return this},eq(key,value){assert.equal(key,"user_id");assert.equal(value,"fan-self");return this},gte(){return this},lte(){return this},limit:async()=>({data:picks,error:null,count:truncated?2:1})};}
   assert.equal(table,"fan_live_games");
   return {select(){return this},in(key,values){if(key==="id"){assert.deepEqual(values,["game"]);return this}assert.equal(key,"status");return Promise.resolve({data:[game],error:null});}};
 }};
 const mod={exports:{}};
 new Function("require","module","exports",code)(name=>{
   if(name==="next/server")return {NextResponse:{json:(data,init)=>Response.json(data,init)}};
   if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="fixture-service"?db:{auth:{getUser:async()=>({data:{user:{id:"fan-self"}}})},rpc:async()=>({data:true,error:null})}};
   if(name.endsWith("/mfa-core"))return {assuranceForVerifiedUser:()=>({required:false})};
   return loadFixtureHelper(name);
 },mod,mod.exports);
 const url="https://fixture.example/api/game-predictions?mode=fan-xp";
 const request=()=>new Request(url,{headers:{Authorization:"Bearer fixture-token"}});
 assert.equal((await mod.exports.GET(new Request(url))).status,401);
 assert.equal(reads,0);
 role="player";assert.equal((await mod.exports.GET(request())).status,403);assert.equal(reads,0);
 role="fan";const response=await mod.exports.GET(request());
 assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"private, no-store");
 const summary=await response.json();assert.equal(summary.xp,10);
 assert.equal(summary.passport.recent.length,1);assert.equal(summary.passport.recent[0].correct,true);
 assert.equal(summary.passport.milestones.find(m=>m.id==="first-pick").earned,true);
 truncated=true;assert.equal((await mod.exports.GET(request())).status,500);
});

test("operator reconciliation only permits canonical past dates within seven Baku days",()=>{
 const now=new Date("2026-12-04T00:30:00+04:00");
 assert.deepEqual(selectReconciliationDay("2026-11-29",now),{date:"2026-11-29",dayOffset:-5});
 assert.deepEqual(selectReconciliationDay("2026-11-27",now),{date:"2026-11-27",dayOffset:-7});
 for(const date of ["2026-11-26","2026-12-04","2026-12-05","2026-11-31","2026-11-9","", "2026-11-29T00:00:00Z"])assert.equal(selectReconciliationDay(date,now),null,date);
 assert.equal(selectReconciliationDay("2026-11-29",new Date(NaN)),null);
});

test("predictions reject malformed bearer, MFA-required and revoked sessions before service-role reads or writes",async()=>{
 const src=readFileSync(new URL("../app/api/game-predictions/route.ts",import.meta.url),"utf8");
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 let active=false,required=false,authCalls=0,rpcCalls=0,dbCalls=0;
 const mod={exports:{}};
 new Function("require","module","exports",code)(name=>{
   if(name==="next/server")return {NextResponse:{json:(data,init)=>Response.json(data,init)}};
   if(name==="@supabase/supabase-js")return {createClient:(_url,key,options)=>key==="fixture-service"?{from(){dbCalls++;throw Error("Unexpected privileged access")}}:{auth:{getUser:async()=>{authCalls++;return {data:{user:{id:"fixture-user"}}}}},rpc:async name=>{assert.equal(name,"confirm_active_account_session");assert.equal(options.global.headers.Authorization,"Bearer fixture-token");rpcCalls++;return {data:active,error:null}}}};
   if(name.endsWith("/mfa-core"))return {assuranceForVerifiedUser:()=>({required})};
   return loadFixtureHelper(name);
 },mod,mod.exports);
 const request=(authorization,method="GET")=>new Request("https://fixture.example/api/game-predictions?mode=games",{method,headers:{Authorization:authorization},...(method==="POST"?{body:"{}"}:{})});
 assert.equal((await mod.exports.GET(request("fixture-token"))).status,401);assert.equal(authCalls,0);
 required=true;assert.equal((await mod.exports.GET(request("Bearer fixture-token"))).status,401);assert.equal(rpcCalls,0);
 required=false;assert.equal((await mod.exports.GET(request("Bearer fixture-token"))).status,401);
 assert.equal((await mod.exports.POST(request("Bearer fixture-token","POST"))).status,401);assert.equal(rpcCalls,2);assert.equal(dbCalls,0);
 active=true;assert.equal((await mod.exports.POST(request("Bearer fixture-token","POST"))).status,400);assert.equal(dbCalls,0);
});


test("game reminders retain pending state when notification preference verification fails",()=>{
 const source=readFileSync(new URL("../app/api/cron/live-basketball/route.ts",import.meta.url),"utf8");
 const block=source.slice(source.indexOf("const { data: preferences, error: preferenceError }"),source.indexOf("const { error: markReminderError }"));
 assert.match(block,/if \(preferenceError \|\| \(preferences && typeof preferences\.notifications_enabled !== "boolean"\)\) \{\s*continue;/);
 const send=block.indexOf('db.from("notifications").upsert(');
 assert.ok(send>block.indexOf("continue;")&&send>=0);
 assert.match(block,/onConflict:"id",ignoreDuplicates:true/);
 assert.match(block,/eq\("id",id\)\.eq\("user_id",reminder\.user_id\)\.eq\("target_type","game"\)\.eq\("target_id",game\.id\)/);
 assert.match(block,/saved\?\.id!==id/);
 const compiled=ts.transpileModule(source.slice(source.indexOf("function reminderNotificationId"),source.indexOf("function score")),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const id=new Function("createHash",compiled+";return reminderNotificationId;")(createHash);
 const token=id("user-a","game-a");
 assert.match(token,/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.equal(token,id("user-a","game-a"));
 assert.notEqual(token,id("user-b","game-a"));
 assert.notEqual(token,id("user-a","game-b"));
 assert.match(block,/if \(preferences\?\.notifications_enabled !== false\)/);
});
 
import "./test-live-score-sync-receipt.mjs";

import "./test-live-score-history.mjs";

import "./test-live-score-history-route.mjs";
