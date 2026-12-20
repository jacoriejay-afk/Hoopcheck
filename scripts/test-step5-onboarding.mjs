import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const source=ts.transpileModule(read("../lib/onboarding-boundary.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};new Function("exports",source)(exports);
const {isOnboardingRole,safeOnboardingReturn,initialOnboardingTeam,saveOnboardingTeam,canAddOnboardingCareer}=exports;
test("all six profile roles are recognized; arbitrary roles are rejected",()=>{
 for(const role of ["player","coach","scout","agent","fan","manager"])assert.equal(isOnboardingRole(role),true);
 for(const role of ["admin","owner","moderator","",null,{}])assert.equal(isOnboardingRole(role),false);
});
test("return path cannot leave origin or loop to login",()=>{
 const origin="https://fixture.invalid";
 for(const path of ["//evil.invalid","/\\evil.invalid","/\t/evil.invalid","/%2fevil.invalid","/login","/login/extra","/x/../login","https://evil.invalid",null])assert.equal(safeOnboardingReturn(path,origin),"",String(path));
 assert.equal(safeOnboardingReturn("/teams?country=France#results",origin),"/teams?country=France#results");
});
test("onboarding verifies owner and role, pins write session, and requires confirmed row",()=>{
 const page=read("../app/onboarding/page.tsx");
 assert.doesNotMatch(page,/user_metadata/);
 assert.match(page,/manager:"Team Manager"/);
 assert.match(page,/readOwnProfile/);
 assert.match(page,/profile\.account_type!==accountType/);
 assert.match(page,/\.eq\("id",owner\)\.setHeader\("Authorization",/);
 assert.match(page,/data\?\.id!==owner/);
 assert.match(page,/finally\{saveLock\.current=false;setSaving\(false\);\}/);
});

const owner="player-a", blank={id:owner,account_type:"player",current_team:null,free_agent:false};
const ok=data=>({data,error:null});
test("only a first empty roster-independent field can be written",async()=>{
 for(const current_team of [null,""]){
  const calls=[];
  await saveOnboardingTeam(owner,{...blank,current_team}," Fixture Club ",{
   hasSession:async()=>true,read:async()=>assert.fail("unexpected readback"),
   writeIfEmpty:async(team,expected)=>{calls.push([team,expected]);return ok({...blank,current_team:team});},
  });
  assert.deepEqual(calls,[["Fixture Club",current_team]]);
 }
 for(const profile of [{...blank,id:"another"}, {...blank,account_type:"fan"}, {...blank,current_team:"Old Club"}, {...blank,free_agent:true}, {...blank,free_agent:undefined}]){
  await saveOnboardingTeam(owner,profile,"Fixture Club",{
   hasSession:async()=>assert.fail("unexpected session"),read:async()=>assert.fail("unexpected read"),
   writeIfEmpty:async()=>assert.fail("unexpected write"),
  });
 }
 assert.equal(initialOnboardingTeam(blank),"blank");
});
test("a concurrent team or free-agent choice is retained without a retry write",async()=>{
 for(const latest of [{...blank,current_team:"Concurrent Club"},{...blank,free_agent:true}]){
  let writes=0;
  await saveOnboardingTeam(owner,blank,"Fixture Club",{
   hasSession:async()=>true,read:async()=>ok(latest),
   writeIfEmpty:async()=>{writes++;return ok(null);},
  });
  assert.equal(writes,1);
 }
});
test("missing session, unconfirmed writes, and another owner's row fail closed",async()=>{
 let writes=0;
 const base={hasSession:async()=>true,read:async()=>ok(blank),writeIfEmpty:async()=>{writes++;return ok(null);}};
 await assert.rejects(saveOnboardingTeam(owner,blank,"Fixture Club",{...base,hasSession:async()=>false}));
 assert.equal(writes,0);
 await assert.rejects(saveOnboardingTeam(owner,blank,"Fixture Club",base));
 await assert.rejects(saveOnboardingTeam(owner,blank,"Fixture Club",{...base,read:async()=>ok({...blank,id:"another",current_team:"Other Club"})}));
 await assert.rejects(saveOnboardingTeam(owner,blank,"Fixture Club",{...base,writeIfEmpty:async()=>ok({...blank,current_team:"Different"})}));
});
test("only eligible player onboarding offers past teams; no roster or review writes",()=>{
 for(const role of ["coach","scout","agent","fan","manager",null])assert.equal(canAddOnboardingCareer(role,true),false);
 assert.equal(canAddOnboardingCareer("player",false),false);
 assert.equal(canAddOnboardingCareer("player",true),true);
 const page=read("../app/onboarding/page.tsx");
 assert.match(page,/NEXT_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true"/);
 assert.match(page,/addPastTeams&&canAddOnboardingCareer\(accountType,claimsEnabled\)\?"\/career-history"/);
 assert.match(page,/\.update\(\{current_team:team\}\)\.eq\("id",owner\)\s*\.eq\("account_type","player"\)\.or\("free_agent\.is\.null,free_agent\.eq\.false"\)/);
 assert.match(page,/expected===null\?write\.is\("current_team",null\):write\.eq\("current_team",expected\)/);
 assert.doesNotMatch(page,/\.from\("(?:.*roster.*|.*claims.*|reviews)"\)|\.rpc\(/);
});
