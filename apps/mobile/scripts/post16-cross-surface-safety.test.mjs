import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("private conversation reports and blocking verify the exact participant pair",()=>{
  const safety=read("../components/ConversationSafety.tsx"),chat=read("../app/messages.tsx");
  assert.match(safety,/target\.data\.requester_id===uid&&target\.data\.player_id===peerId/);
  assert.match(safety,/target\.data\.player_id===uid&&target\.data\.requester_id===peerId/);
  assert.match(safety,/requester_id:uid,subject:"Report a private HoopChat conversation",category:"security"/);
  assert.match(safety,/insert\(\{blocker_id:uid,blocked_id:peerId\}\)\.setHeader/);
  const inbox=read("../src/native/hoopChatInbox.ts");
  assert.match(chat,/readChatInbox\(supabase,user\.id,header,signal,inboxPages\.current,blockedIds\)/);
  assert.match(inbox,/blocked\.has\(row\.requester_id===viewer\?row\.player_id:row\.requester_id\)/);
  assert.match(inbox,/\!\[row\.requester_id,row\.player_id\]\.includes\(viewer\)/);
  assert.match(chat,/await verifyChatPeer\(viewerId/);
  const respond=chat.slice(chat.indexOf("async function respond("),chat.indexOf("async function checkDelivery("));
  assert.match(respond,/withHoopChatDeadline\(async signal=>\{[\s\S]*?const header=await verifyChatPeer\(userId,peerId\(selected\),signal\);[\s\S]*?if\(signal\.aborted\|\|actionGeneration!==generation\.current\|\|!focused\.current\)throw Error/);
  assert.match(respond,/\.eq\("id",selected\.id\)\.eq\("player_id",userId\)\.eq\("status","pending"\)\.setHeader\("Authorization",header\)\.select\("id"\)\.abortSignal\(signal\)/);
  assert.match(chat,/async function send[\s\S]*?withHoopChatDeadline\(async signal=>\{[\s\S]*?const header=await verifyChatPeer\(userId,peerId\(selected\),signal\);[\s\S]*?await sendConversationMessage\(supabase,message,signal,header\)/);
});
test("group and game room reads apply account blocking in addition to existing local controls",()=>{
  const groups=read("../components/HoopGroupsChannels.tsx"),game=read("../src/native/liveGames.ts"),helper=read("../src/native/accountBlocking.ts"),ui=read("../components/GameChat.tsx");
  assert.match(groups,/readGroupBlockedIds\(supabase,userId,"Bearer "\+token,controller\.signal\)/);
  const groupBlockReader=read("../src/native/hoopGroupsChannelAccess.ts");
  assert.match(groupBlockReader,/\.eq\("blocker_id",owner\)\.order\("blocked_id",\{ascending:true\}\)\.limit\(100\)\.setHeader\("Authorization",bearer\)/);
  assert.match(groupBlockReader,/if\(!result\.data\.length\)return ids/);
  assert.match(groupBlockReader,/ids\.size>=500/);
  assert.match(groups,/filter\(post=>!blocked\.has\(post\.author_id\)\)/);
  assert.match(groups,/from\("hoop_group_reports"\)/);
  assert.match(groups,/blockNativeAccount\(supabase,userId,item\.author_id/);
  assert.match(game,/globalBlocksResult\.error \|\| !Array\.isArray\(globalBlocksResult\.data\) \|\| globalBlocksResult\.data\.length>500/);
  assert.match(game,/!blocked\.has\(row\.user_id\) && !globalBlocks\.has\(row\.user_id\)/);
  assert.match(ui,/confirmGlobalBlock/);
  assert.match(helper,/\.eq\("blocker_id",uid\)\.limit\(501\)\.setHeader/);
  assert.match(helper,/result\.data\.length>500/);
  assert.match(helper,/session\.data\.session\.user\.id!==uid/);
  assert.match(helper,/target===uid/);
});


test("shared blocking helper refuses replaced sessions, invalid bearers and ambiguous confirmation",async()=>{
 const {readOutgoingBlocks,blockNativeAccount}=await import("../src/native/accountBlocking.ts");
 const uid="11111111-1111-4111-8111-111111111111",target="22222222-2222-4222-8222-222222222222";
 const fixture=(tokens)=>{
  let reads=0;const requests=[];
  const client={auth:{getSession:async()=>({error:null,data:{session:{user:{id:uid},access_token:tokens[Math.min(reads++,tokens.length-1)]}}})},from(table){
   const request={table,header:null,operation:null};
   const query={
    select(){request.operation="read";return this;},insert(){request.operation="insert";return this;},eq(){return this;},limit(){return this;},setHeader(name,value){assert.equal(name,"Authorization");request.header=value;return this;},
    abortSignal(){return this;},maybeSingle(){request.single=true;return this;},
    then(resolve,reject){requests.push(request);return Promise.resolve({error:null,data:request.operation==="insert"?null:request.single?{blocked_id:target}:[{blocked_id:target}]}).then(resolve,reject);}
   };return query;
  }};
  return {client,requests};
 };
 const signal=new AbortController().signal;
 const stable=fixture(["valid-token"]);
 assert.deepEqual([...await readOutgoingBlocks(stable.client,uid,signal)],[target]);
 await blockNativeAccount(stable.client,uid,target,()=>true);
 assert.ok(stable.requests.every(r=>r.header==="Bearer valid-token"));
 assert.equal(stable.requests.length,3);
 const changedRead=fixture(["original","replacement"]);
 await assert.rejects(readOutgoingBlocks(changedRead.client,uid,signal),/session changed/);
 const changedWrite=fixture(["original","replacement"]);
 await assert.rejects(blockNativeAccount(changedWrite.client,uid,target,()=>true),/session changed/);
 assert.equal(changedWrite.requests.length,1,"Do not confirm an old mutation under a replaced session");
 const changedConfirmation=fixture(["original","original","replacement"]);
 await assert.rejects(blockNativeAccount(changedConfirmation.client,uid,target,()=>true),/session changed/);
 assert.equal(changedConfirmation.requests.length,2);
 for(const token of ["","bad token","x".repeat(16385)]){
  const invalid=fixture([token]);
  await assert.rejects(readOutgoingBlocks(invalid.client,uid,signal),/Verify your account/);
  await assert.rejects(blockNativeAccount(invalid.client,uid,target,()=>true),/Verify your account/);
  assert.equal(invalid.requests.length,0);
 }
});
