import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
const cache=new Map();
function load(name){
 if(cache.has(name))return cache.get(name);
 const m={exports:{}};cache.set(name,m.exports);
 const source=readFileSync(new URL("../lib/"+name+".ts",import.meta.url),"utf8");
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","exports",compiled)(n=>load(n.replace(/^\.\//,"")),m.exports);return m.exports;
}
const {fixtureRequest,parseFixtureDay,fetchInternationalFixtureDay}=load("hoopdata-international-fixtures");
const date="2026-12-14", time=date+"T18:00:00Z", league={id:7}, home={id:1},away={id:2};
const h={id:1,league,homeTeam:home,awayTeam:away,date:time,state:{description:"Not started",score:{current:"0 - 0"}}};
const s={id:1,league,home,away,start:time,status:"NS"};
const d={fixture:{id:1,date:time,status:{short:"NS"}},league,teams:{home,away}};
const payloads={highlightly:{data:[h],pagination:{totalCount:1,offset:0,limit:100}},sportapi:{success:true,date,count:1,data:[s]},sportdb:{response:[d],errors:[],results:1,paging:{current:1,total:1}}};
test("three providers normalize to isolated fixture IDs with no score fields",()=>{for(const [p,body] of Object.entries(payloads)){const f=parseFixtureDay(p,body,date,"7");assert.deepEqual(f,[{provider:p,gameId:"1",leagueId:"7",homeId:"1",awayId:"2",tipoff:"2026-12-14T18:00:00.000Z",status:"scheduled"}]);assert.equal(new URL(fixtureRequest(p,date,"7","test-secret").url).href.includes("test-secret"),false);}});
test("partial pages, invalid league and duplicate games fail closed",()=>{assert.equal(parseFixtureDay("highlightly",{...payloads.highlightly,pagination:{totalCount:2,offset:0,limit:100}},date,"7"),null);assert.equal(parseFixtureDay("sportapi",{...payloads.sportapi,count:2,data:[s,s]},date,"7"),null);assert.equal(parseFixtureDay("sportdb",payloads.sportdb,date,"8"),null);});
test("missing credentials or grants never consume quota or contact a provider",async()=>{const deps={reserve:async()=>{throw Error("unexpected reserve")},fetcher:async()=>{throw Error("unexpected fetch")},blockUntil:async()=>{},now:()=>new Date(date)};const input={provider:"sportapi",date,leagueId:"7",plan:"free",grants:[]};assert.equal((await fetchInternationalFixtureDay(input,deps)).state,"not-configured");assert.equal((await fetchInternationalFixtureDay({...input,key:"test"},deps)).state,"rights-blocked");});

test("valid offsets normalize to viewer-independent UTC and invalid wall dates never roll forward",()=>{
 const parse=(start,day)=>parseFixtureDay("sportapi",{success:true,date:day,count:1,data:[{...s,start}]},day,"7");
 assert.equal(parse("2026-12-15T00:30:00+04:00","2026-12-14")?.[0].tipoff,"2026-12-14T20:30:00.000Z");
 assert.equal(parse("2026-02-30T00:30:00Z","2026-03-02"),null);
 assert.equal(parse("2026-12-14T20:30:00","2026-12-14"),null);
});

test("a claimed slot is not charged or fetched again",async()=>{
 const grant={provider:"sportapi",competitionId:"7",kind:"fixtures",plan:"free",evidenceRef:"fixture",reviewerId:"fixture",reviewedAt:"2026-12-01T00:00:00Z",validUntil:"2027-01-01T00:00:00Z",uses:["evaluate"],status:"approved",retentionHours:1,attribution:"",upstreamRightsConfirmed:true,artworkPermissionConfirmed:false,appStorePermissionConfirmed:false};
 let reserves=0;
 const result=await fetchInternationalFixtureDay({provider:"sportapi",date,leagueId:"7",key:"fixture",plan:"free",grants:[grant]},{
   reserve:async()=>{reserves++;return "already-claimed";},fetcher:async()=>{throw Error("Duplicate request");},blockUntil:async()=>{throw Error("Unexpected cooldown");},now:()=>new Date(date)
 });
 assert.equal(reserves,1);
 assert.equal(result.state,"already-claimed");
});

test("international plans are independently configured, with no fallback for missing providers in explicit mode",()=>{
 const {resolveInternationalFixturePlan}=load("hoopdata-international-fixtures");
 assert.equal(resolveInternationalFixturePlan("highlightly",{HOOPDATA_INTERNATIONAL_PLAN:"free"}),"free");
 const env={HOOPDATA_INTERNATIONAL_PLAN:"paid",HOOPDATA_HIGHLIGHTLY_PLAN:"free",HOOPDATA_SPORTAPI_PLAN:"basic"};
 assert.equal(resolveInternationalFixturePlan("highlightly",env),"free");
 assert.equal(resolveInternationalFixturePlan("sportapi",env),"basic");
 assert.equal(resolveInternationalFixturePlan("sportdb",env),null);
 assert.equal(resolveInternationalFixturePlan("highlightly",{...env,HOOPDATA_HIGHLIGHTLY_PLAN:""}),null);
 assert.equal(resolveInternationalFixturePlan("sportapi",{...env,HOOPDATA_SPORTAPI_PLAN:" basic "}),null);
});
test("all three international entry points resolve the individual provider plan",()=>{
 for(const route of ["probe","stage","publish"]){
  const source=readFileSync(new URL("../app/api/cron/hoopdata-international-"+route+"/route.ts",import.meta.url),"utf8");
  assert.match(source,/resolveInternationalFixturePlan\(/);
  assert.doesNotMatch(source,/process\.env\.HOOPDATA_INTERNATIONAL_PLAN/);
 }
});
