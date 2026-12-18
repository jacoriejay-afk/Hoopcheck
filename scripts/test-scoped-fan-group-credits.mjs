import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {requestScopedHistory,scopedFanCreditsAccepted} from "../lib/team-hq/scoped-group-history.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const stamp="2026-12-18T12:00:00.000001Z";
const base={id:id(4),authorId:id(1),body:"@clubinsider safe sample",createdAt:stamp};
const exact={mentions:["clubinsider"],collaborator:"prohooper"};
function setup({row=base,directory="men",kind="posts",group=id(3),creditsEnabled=false,after="session-one",member=true}={}){
 const scope={directory,clubId:id(2)},userId=id(1);
 const membership={...scope,userId,groupId:id(3),member};
 const comments=kind==="comments";
 let calls=0;
 return requestScopedHistory({enabled:true,creditsEnabled,scope,membership,userId,kind,postId:comments?id(8):undefined,
  getSession:async()=>({userId,token:calls++===0?"session-one":after}),
  rpc:async(name,args,token)=>{
   assert.equal(name,comments?"fan_group_scoped_history_comments":"fan_group_scoped_history_posts");
   assert.equal(token,"session-one");assert.equal(args.p_group,id(3));assert.equal(args.p_club,id(2));assert.equal(args.p_directory,directory);
   return {data:{...scope,userId,groupId:group,...(comments?{postId:id(8),comments:[row]}:{posts:[row]})},error:null};
  }
 });
}
test("scoped Fan Groups keep legacy history unchanged and reject premature metadata",async()=>{
 assert.equal(scopedFanCreditsAccepted,false);
 assert.deepEqual((await setup()).rows,[base]);
 assert.deepEqual((await setup({row:{...base,mediaKind:"photo"}})).rows,[{...base,mediaKind:"photo"}]);
 await assert.rejects(setup({row:{...base,credits:exact}}),/Invalid history page/);
});
test("review-accepted credits attach only to exact member-scoped posts",async()=>{
 const row={...base,mediaKind:"video",credits:exact};
 for(const directory of ["men","women"])assert.deepEqual((await setup({row,directory,creditsEnabled:true})).rows,[row]);
 await assert.rejects(setup({row,creditsEnabled:true,kind:"comments"}),/Invalid history page/);
 await assert.rejects(setup({row,creditsEnabled:true,group:id(9)}),/not confirmed/);
 await assert.rejects(setup({row,creditsEnabled:true,member:false}),/history unavailable/);
 await assert.rejects(setup({row,creditsEnabled:true,after:"changed"}),/not confirmed/);
});
test("metadata is bounded and has no IDs, private fields or links",async()=>{
 for(const credits of [null,{...exact,inviteeId:id(2)},{...exact,collaborator:"https://outside.invalid"},{...exact,mentions:["same","same"]},{...exact,mentions:[{id:id(2),name:"Pro Hooper"}]},{...exact,mentions:Array.from({length:9},(_,i)=>"name"+i)}]){
  await assert.rejects(setup({row:{...base,credits},creditsEnabled:true}),/Invalid history page/);
 }
});
test("web and mobile display server-bound credits as plain text only inside scoped post history",()=>{
 for(const path of ["../components/ScopedFanGroupHistory.tsx","../apps/mobile/components/ScopedFanGroupHistory.tsx"]){
  const source=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(source,/creditsEnabled:scopedFanCreditsAccepted/);
  assert.match(source,/key=\{\[membership\.directory,membership\.clubId,membership\.groupId,membership\.userId\]\.join\(":"\)\}/);
  const postOnly=source.split("{!postId&&<>")[1]?.split("</>")[0]??"";
  assert.match(postOnly,/\{scopedFanCreditsAccepted&&row\.credits&&/);
  assert.match(source,/row\.credits\.collaborator/);
 }
});
