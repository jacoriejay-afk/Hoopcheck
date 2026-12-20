import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {saveOwnSignupCurrentTeam} from "../src/native/signupCurrentTeam.ts";

const owner="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222";
function fixture({empty=null,role="player",free_agent=false,switchAfter=99,race=false,ownerId=owner,unconfirmed=false}={}){
 let persisted={id:owner,account_type:role,current_team:empty,free_agent},sessions=0,updates=[];
 const signal=new AbortController().signal;
 const reader=async()=>({...persisted,current_team:persisted.current_team??""});
 const client={auth:{getSession:async()=>({data:{session:{user:{id:++sessions>=switchAfter?other:ownerId},access_token:"signed"}}})},
  from(table){assert.equal(table,"profiles");return {
   update(values){
    assert.deepEqual(values,{current_team:"Real Team"});
    const filters=[[]];const chain={
     eq(key,value){filters.push([key,value]);return this},
     is(key,value){filters.push([key,value]);return this},
     not(k,condition,v){assert.deepEqual([k,condition,v],["free_agent","is",true]);return this},
     select(pick){assert.equal(pick,"id");return this},
     setHeader(k,v){assert.deepEqual([k,v],["Authorization","Bearer signed"]);return this},
     abortSignal(provided){assert.equal(provided,signal);return this},
     async maybeSingle(){
      assert.deepEqual(filters.slice(1,3),[["id",owner],["account_type","player"]]);
      updates.push(filters.at(-1));
      if(race)persisted={...persisted,current_team:"Team already set elsewhere"};
      if(filters.at(-1)[1]!==persisted.current_team)return {data:null};
      if(!unconfirmed)persisted={...persisted,...values};
      return {data:{id:owner}};
     }
    };return chain;
   }
  }}
 };
 return {client,reader,signal,updates,run:()=>saveOwnSignupCurrentTeam(client,owner,"Real Team",signal,reader)};
}
test("first signup team saves only the owner’s unset player profile field for null or empty",async()=>{
 for(const empty of [null,""]){
  const f=fixture({empty});assert.equal((await f.run()).current_team,"Real Team");
  assert.deepEqual(f.updates,empty===null?[["current_team",null]]:[["current_team",null],["current_team",""]]);
 }
});
test("does not replace an existing team, free-agent choice, non-player, or lost session",async()=>{
 for(const options of [{empty:"Existing Team"},{free_agent:true},{role:"coach"},{ownerId:other},{switchAfter:2}]){
  const f=fixture(options);await assert.rejects(f.run());assert.deepEqual(f.updates,[]);
 }
});
test("another device’s team wins the compare-and-set; absent readback is not confirmed",async()=>{
 for(const options of [{race:true},{unconfirmed:true},{switchAfter:3}]){
  const f=fixture(options);await assert.rejects(f.run());
  if(options.race)assert.equal((await f.reader()).current_team,"Team already set elsewhere");
 }
});
test("optional signup prompt preserves the existing claims rollout gate, role checks and verified review links",()=>{
 const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
 const career=read("../app/account/career-history.tsx"),signin=read("../app/sign-in.tsx"),signup=read("../app/sign-up.tsx");
 assert.ok(career.includes('account?.user.accountType!=="player"'));
 assert.ok(career.includes('nativeCareerClaimsEnabled?<Intake'));
 assert.ok(career.includes('verifiedClubReviewLinks(history.claims)'));
 assert.ok(career.includes("Past teams (optional)"));
 assert.ok(career.includes('params:{section:"career"}'));
 assert.ok(signup.includes('signupMembershipRoute(accountType === "player")'));
 assert.match(signin,/const careerNext=profile\?\.data\?\.account_type\s*===\s*"player"/);
 assert.match(signin,/const completeProfile=!profile\?\.error&&!!profile\?\.data\?\.username\?\.trim\(\)/);
 assert.match(signin,/completeProfile\?await Promise\.all\(\[consumeSignupMembership\(hintStore,owner\),careerNext\?consumeCareerSignup\(hintStore,owner\):Promise\.resolve\(false\)\]\)/);
});
