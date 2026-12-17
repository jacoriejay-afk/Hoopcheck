import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {achievementSubmission,achievementRpc,parseOwnAchievements,parsePublishedAchievements} from "./player.ts";
const id="22222222-2222-4222-8222-222222222222",owner="33333333-3333-4333-8333-333333333333";
const draft={kind:"award",title:" Finals MVP ",awardingBody:" Fixture League ",date:"2026-06-01",evidence:"https://league.example/award"};
const award={id,kind:"award",title:"Finals MVP",awarding_body:"Fixture League",awarded_on:"2026-06-01"};
const saved={...award,status:"pending",review_note:null,evidence_url:draft.evidence};
const now=new Date("2026-12-17T09:00:00Z");
test("claims require authoritative HTTPS evidence, an exact label and a real nonfuture date",()=>{
 const fields=achievementSubmission(draft,now);
 assert.deepEqual(fields,{p_kind:"award",p_title:"Finals MVP",p_awarding_body:"Fixture League",p_awarded_on:"2026-06-01",p_evidence_url:draft.evidence});
 for(const change of [{kind:"other"},{awardingBody:""},{date:"2026-06-31"},{date:"2026-12-18"},{evidence:"http://league.example/award"},{evidence:"https://token@league.example/award"}]){
  assert.throws(()=>achievementSubmission({...draft,...change},now));
 }
});
test("public projection refuses private details; own status never infers approval from a receipt",()=>{
 assert.equal(parsePublishedAchievements([award])[0].title,"Finals MVP");
 assert.throws(()=>parsePublishedAchievements([saved]));
 assert.equal(parseOwnAchievements([saved])[0].status,"pending");
 assert.throws(()=>parseOwnAchievements([{...saved,status:"verified"}]));
 assert.throws(()=>parseOwnAchievements([saved,saved]));
});
test("RPCs bind exact identifiers and validate saved receipts without automatically retrying",async()=>{
 const c=new AbortController();
 const submit=achievementSubmission(draft,now);
 for(const [op,name,args,data,out] of [
  [{kind:"submit",input:submit},"submit_player_achievement",submit,id,{kind:"submit",id}],
  [{kind:"withdraw",id},"withdraw_my_player_achievement",{p_claim:id},true,{kind:"withdraw",id}],
  [{kind:"public",player:owner},"read_published_player_achievements",{p_player:owner},[award],{kind:"public",rows:parsePublishedAchievements([award])}],
  [{kind:"list"},"list_my_player_achievements",{p_after:null},[saved],{kind:"list",rows:parseOwnAchievements([saved])}],
 ]){
  let count=0;
  assert.deepEqual(await achievementRpc(op,c.signal,async (actual,payload,signal)=>{
   ++count;assert.equal(actual,name);assert.deepEqual(payload,args);assert.equal(signal,c.signal);return {error:null,data};
  }),out);
  assert.equal(count,1);
 }
 await assert.rejects(()=>achievementRpc({kind:"withdraw",id},c.signal,async()=>({error:null,data:false})));
 await assert.rejects(()=>achievementRpc({kind:"submit",input:submit},c.signal,async()=>({error:{code:"23505"},data:null})),/already been submitted/);
 await assert.rejects(()=>achievementRpc({kind:"list",after:id},c.signal,async()=>({error:null,data:[saved]})));
 c.abort();
 await assert.rejects(()=>achievementRpc({kind:"public",player:owner},c.signal,async()=>{throw Error("Should not be called");}),/interrupted/);
});
test("both profile entry points default off; owner writes and published reads are session scoped",()=>{
 const web=readFileSync(new URL("../../app/players/[id]/page.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../../apps/mobile/app/players/[id].tsx",import.meta.url),"utf8");
 assert.match(web,/NEXT_PUBLIC_HOOPCHECK_PLAYER_ACHIEVEMENTS_ENABLED==="true".*player.id===params.id.*<PlayerAchievements/);
 assert.match(native,/EXPO_PUBLIC_HOOPCHECK_PLAYER_ACHIEVEMENTS_ENABLED==="true".*activeScreen.*NativePlayerAchievements/);
 for(const path of ["../../components/PlayerAchievements.tsx","../../apps/mobile/components/NativePlayerAchievements.tsx"]){
  const ui=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(ui,/achievementSubmission\(draft\)/);assert.match(ui,/Confirm withdrawal/);assert.match(ui,/abortSignal/);assert.doesNotMatch(ui,/service.role|AsyncStorage|localStorage/);
 }
});
