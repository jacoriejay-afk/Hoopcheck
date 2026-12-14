import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name);const m={exports:{}};cache.set(name,m.exports);const source=readFileSync(new URL("../lib/"+name+".ts",import.meta.url),"utf8");new Function("require","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>load(n.replace(/^\.\//,"")),m.exports);return m.exports;}
const {fixtureJobs,matchFixture,fixtureCacheExpiry}=load("hoopdata-international-sync");
const now=new Date("2026-12-14T00:00:00Z");
const f={provider:"sportapi",gameId:"1",leagueId:"2",homeId:"3",awayId:"4",tipoff:"2026-12-14T15:00:00Z",status:"scheduled"};
const h="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",a="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",l="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const teams=[{provider:"sportapi",leagueId:"2",providerTeamId:"3",teamId:h},{provider:"sportapi",leagueId:"2",providerTeamId:"4",teamId:a}];
const leagues=[{provider:"sportapi",leagueId:"2",canonicalLeagueId:l}];
test("canonical identity requires both reviewed mappings and prevents nearby duplicates",()=>{
 assert.equal(matchFixture(f,[],leagues,[]).state,"review-required");
 assert.equal(matchFixture(f,teams,leagues,[]).state,"new-candidate");
 const g={id:"existing",leagueId:l,teamId:a,opponentId:h,scheduledAt:f.tipoff,status:"scheduled"};
 assert.deepEqual(matchFixture(f,teams,leagues,[g]),{state:"existing",gameId:"existing"});
 assert.equal(matchFixture(f,teams,leagues,[{...g,scheduledAt:"2026-12-14T17:00:00Z"}]).state,"review-required");
 assert.equal(matchFixture({...f,status:"cancelled"},teams,leagues,[]).state,"review-required");
});
test("bounded deterministic schedule, no cache rights means no expiry",()=>{
 const jobs=fixtureJobs(now,[{provider:"sportapi",leagueId:"2"},{provider:"sportapi",leagueId:"2"},{provider:"highlightly",leagueId:"7"}]);
 assert.equal(jobs.length,2);assert.ok(jobs.every(j=>j.date==="2026-12-14"));
 assert.equal(fixtureCacheExpiry(jobs[0],"free",[],now),null);
});

test("SportDB free plan cannot stage commercial schedules",()=>{const job={provider:"sportdb",leagueId:"2",date:"2026-12-14"};const grants=[{provider:"sportdb",competitionId:"2",kind:"fixtures",plan:"free",evidenceRef:"test",reviewerId:"test",reviewedAt:"2026-12-01T00:00:00Z",validUntil:"2027-01-01T00:00:00Z",uses:["evaluate","cache"],status:"approved",retentionHours:48,attribution:"",upstreamRightsConfirmed:true,artworkPermissionConfirmed:false,appStorePermissionConfirmed:false}];assert.equal(fixtureCacheExpiry(job,"free",grants,now),null);});
