import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
import * as contract from "../../../lib/hoopchat/dm1-contract.ts";
import * as mediaTransport from "../../../lib/hoopchat/dm-media-transport.ts";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core.ts";

const owner="00000000-0000-4000-8000-000000000010",peer="00000000-0000-4000-8000-000000000020",thread="00000000-0000-4000-8000-000000000030",message="00000000-0000-4000-8000-000000000040";
const date="2026-12-17T12:00:00.010001Z";
const body="Hello, Pro Hooper";
const serverMessage={id:message,conversation_id:thread,sender_id:owner,body,created_at:date};
const source=readFileSync(new URL("../../../lib/hoopchat/dm1-client.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const exports={};
new Function("require","exports",js)(name=>name.endsWith("dm1-contract")?contract:name.endsWith("dm-media-transport")?mediaTransport:{sameAuthSessionToken},exports);
function fixture(){
 const observed=[];let actor=owner, response=null, reject=false;
 const client={
  auth:{getSession:async()=>({data:{session:{user:{id:actor},access_token:"session-token"}},error:null})},
  rpc:(name,args)=>({setHeader:(k,v)=>({abortSignal:async()=>{observed.push([name,args,k,v]);return reject?{data:null,error:{code:"err"}}:{data:response,error:null};}})}),
 };
 return {observed,client,setResponse:value=>{response=value;},fail:()=>{reject=true;},recover:()=>{reject=false;},switch:()=>{actor=peer;}};
}
test("free basic DM loads a canonical route and accepts existing authorized legacy chat without changing consent",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse({kind:"legacy",conversation_id:thread,member_id:peer});
 assert.deepEqual(await api.begin(peer),{kind:"legacy",id:thread,member:peer});
 assert.deepEqual(f.observed[0],["hoop_dm_open",{p_member_id:peer},"Authorization","Bearer session-token"]);
});
test("delivery retry reuses the supplied message id, and invalid body cannot reach RPC",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);f.fail();
 await assert.rejects(api.send(thread,message,body));
 f.recover();f.setResponse(serverMessage);
 assert.deepEqual(await api.send(thread,message,body),serverMessage);
 assert.deepEqual(f.observed[0],f.observed[1]);
 await assert.rejects(api.send(thread,message,"x".repeat(2001)),/2,000/);
 assert.equal(f.observed.length,2);
});
test("a mismatched conversation and account-switch are fail closed",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse([{...serverMessage,conversation_id:peer}]);
 await assert.rejects(api.messages(thread),/changed/);
 f.switch();f.setResponse([serverMessage]);
 await assert.rejects(api.messages(thread),/Sign in/);
 assert.equal(f.observed.length,1);
});
test("ordered merge deduplicates, preserves limits, and only makes HTTP(S) links tappable",()=>{
 assert.equal(contract.mergeDirectMessages([serverMessage],[serverMessage]).length,1);
 assert.equal(contract.dmMessageBody("🏀".repeat(2000)).length,4000);
 assert.throws(()=>contract.dmMessageBody("🏀".repeat(2001)));
 assert.deepEqual(contract.dmLinkParts("javascript:alert(1) https://hoopcheck.online").map(x=>x.url),[null,"https://hoopcheck.online/",null]);
 const later={...serverMessage,id:"00000000-0000-4000-8000-000000000031",created_at:"2026-12-17T12:00:00.010002Z"};
 assert.deepEqual(contract.mergeDirectMessages([later],[serverMessage]).map(row=>row.id),[serverMessage.id,later.id]);
});
test("server pagination keeps exact tuple and read receipts cannot mark unrequested future rows",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse([serverMessage]);await api.messages(thread,{id:message,created_at:date});
 assert.equal(f.observed[0][1].p_after_at,date);
 assert.equal(f.observed[0][1].p_after_id,message);
 f.setResponse(1);await api.mark(thread,serverMessage);
 assert.deepEqual(f.observed[1][1],{p_conversation_id:thread,p_through_at:date,p_through_id:message});
});
test("new clients are held by independent flags, never populate legacy consent or cache private text",()=>{
 const shared=readFileSync(new URL("../../../lib/hoopchat/use-direct-messages.ts",import.meta.url),"utf8");
 const native=readFileSync(new URL("../components/NativeDirectMessages.tsx",import.meta.url),"utf8");
 const web=readFileSync(new URL("../../../components/HoopChatDirectMessages.tsx",import.meta.url),"utf8");
 const nativeFlags=readFileSync(new URL("../src/native/dm2NativeCapability.ts",import.meta.url),"utf8");
 assert.match(nativeFlags,/export const nativeBasicDmEnabled = process\.env\.EXPO_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED === "true"/);
 assert.match(native,/export \{nativeBasicDmEnabled\} from "\.\.\/src\/native\/dm2NativeCapability"/);
 assert.match(web,/NEXT_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED==="true"/);
 assert.doesNotMatch(source+shared,/player_contact_requests|AsyncStorage|localStorage/);
 assert.match(shared,/schema:"public",table:"hoop_dm_signals",filter:"member_id=eq."\+owner/);
 assert.match(shared,/if\(last\)serverCursor.current=last/);
});
test("checking a peer does not send a request; explicit send has no message content",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse({kind:"available",member_id:peer});
 assert.deepEqual(await api.request(peer,false),{kind:"available",member:peer});
 f.setResponse({kind:"sent",member_id:peer});
 assert.deepEqual(await api.request(peer,true),{kind:"sent",member:peer});
 assert.deepEqual(f.observed.map(([name,args])=>[name,args]),[
  ["hoop_dm_request_open",{p_member_id:peer,p_send:false}],["hoop_dm_request_open",{p_member_id:peer,p_send:true}]
 ]);
 f.setResponse({kind:"sent",member_id:peer,conversation_id:thread});
 await assert.rejects(api.request(peer,true),/could not be verified/);
});
test("requests use exact recipient actions and lose access when the account changes",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse([{request_id:message,member_id:peer,display_name:"Pro Hooper",direction:"incoming",created_at:date}]);
 assert.equal((await api.requests())[0].id,message);
 f.setResponse({kind:"direct",member_id:peer,conversation_id:thread});
 assert.equal((await api.respond(message,"accept")).id,thread);
 assert.deepEqual(f.observed[1],["hoop_dm_request_respond",{p_request_id:message,p_action:"accept"},"Authorization","Bearer session-token"]);
 f.switch();
 await assert.rejects(api.requests(),/Sign in/);
 assert.equal(f.observed.length,2);
});

test("self is absent from signed people, inbox and request data, and never dispatches an open",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 await assert.rejects(api.begin(owner),/can’t message yourself/);
 await assert.rejects(api.request(owner,true),/can’t message yourself/);
 assert.equal(f.observed.length,0);
 const profile=member_id=>({member_id,display_name:"Pro Hooper",avatar_url:null});
 f.setResponse([profile(owner),profile(peer)]);
 assert.deepEqual((await api.search("Pro")).map(row=>row.id),[peer]);
 const inbox=(member,id)=>({...profile(member),conversation_id:id,last_message_preview:null,last_message_at:null,unread_count:0,can_send:false});
 f.setResponse([inbox(owner,message),inbox(peer,thread)]);
 assert.deepEqual((await api.inbox()).map(row=>row.peer.id),[peer]);
 assert.equal(contract.dmIsSelf("00000000-0000-4000-8000-00000000abcd","00000000-0000-4000-8000-00000000ABCD"),true);
});

test("status derives one honest label and does not infer a block",()=>{
 const status=contract.dmConversationStatus, normal={self:false,online:true,offline:false,readOnly:false,error:"",notice:"",requestNotice:""};
 assert.equal(status(normal),"");
 assert.equal(status({...normal,readOnly:true}),"You can no longer send messages in this conversation.");
 assert.equal(status({...normal,error:"This conversation is not available for your account.",notice:"Report submitted.",readOnly:true}),"This conversation is not available for your account.");
 assert.equal(status({...normal,requestNotice:"Waiting for them to accept your request."}),"Waiting for them to accept your request.");
 assert.equal(status({...normal,self:true,online:false,offline:true}),"You can’t message yourself.");
 const native=readFileSync(new URL("../components/NativeDirectMessages.tsx",import.meta.url),"utf8");
 assert.equal(native.match(/testID="hoopchat-direct-status"/g)?.length,1);
 assert.match(native,/!dm.thread&&nativeDmRequestsEnabled\?<View accessibilityRole="tablist"/);
 assert.doesNotMatch(native,/>Message Requests<|This conversation is read-only\./);
});

test("delete for me confirms the exact member-only hide before removing a row",async()=>{
 const shared=readFileSync(new URL("../../../lib/hoopchat/use-direct-messages.ts",import.meta.url),"utf8");
 const start=shared.indexOf(" async function hideMessage("),end=shared.indexOf(" async function reportMessage(",start);
 assert.ok(start>0&&end>start);
 const currentSource=shared.slice(start,end).replace("message:DirectMessage","message");
 const makeHide=new Function("ctx",`
   const {alive,selectedLive,hiding,confirmedHidden,rowsLive,api,active,online,setHidingMessageId,setError,setRows,setReplyToState,note}=ctx;
   ${currentSource}
   return hideMessage;
 `);
 let resolve,reject,calls=0,rendered=[serverMessage],error="",reply=serverMessage;
 const ctx={alive:{current:new AbortController()},selectedLive:{current:thread},hiding:{current:null},confirmedHidden:{current:new Set()},rowsLive:{current:[serverMessage]},active:true,online:true,api:{hideMessage:async(id)=>{calls++;assert.equal(id,message);await new Promise((yes,no)=>{resolve=yes;reject=no;});}},setHidingMessageId:()=>{},setError:value=>{error=value;},setRows:value=>{rendered=value;},setReplyToState:update=>{reply=update(reply);},note:e=>e.message};
 const hide=makeHide(ctx);
 const pending=hide(serverMessage);
 assert.equal(rendered.length,1);assert.equal(calls,1);assert.equal(await hide(serverMessage),false);
 reject(Error("receipt unavailable"));assert.equal(await pending,false);assert.equal(rendered.length,1);assert.equal(error,"receipt unavailable");
 const confirmed=hide(serverMessage);assert.equal(rendered.length,1);resolve();assert.equal(await confirmed,true);
 assert.equal(rendered.length,0);assert.ok(ctx.confirmedHidden.current.has(message));assert.equal(reply,null);
 assert.equal(await hide({...serverMessage,conversation_id:peer}),false);assert.equal(calls,2);
 assert.match(shared,/mergeDirectMessages\(rowsLive.current,next\)\.filter\(row=>!confirmedHidden.current.has\(row.id\)\)/);
 assert.match(shared,/mergeDirectMessages\(rowsLive.current,page\)\.filter\(row=>!confirmedHidden.current.has\(row.id\)\)/);
 assert.doesNotMatch(currentSource,/hoop_dm_delete_message|\.storage\./);
 const native=readFileSync(new URL("../components/chat/DmConversation.tsx",import.meta.url),"utf8"),web=readFileSync(new URL("../../../components/HoopChatDirectMessages.tsx",import.meta.url),"utf8");
 assert.match(native,/Hold a message for options/);assert.match(native,/Delete for me removes the message only from your view/);
 assert.match(web,/Remove this message only from your view/);assert.match(web,/dm\.hideMessage\(message\)/);
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);f.setResponse(true);
 await api.hideMessage(message);assert.deepEqual(f.observed[0].slice(0,2),["hoop_dm_hide_message",{p_message_id:message}]);
});
