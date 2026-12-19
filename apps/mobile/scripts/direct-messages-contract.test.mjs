import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
import * as contract from "../../../lib/hoopchat/dm1-contract.ts";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core.ts";

const owner="00000000-0000-4000-8000-000000000010",peer="00000000-0000-4000-8000-000000000020",thread="00000000-0000-4000-8000-000000000030",message="00000000-0000-4000-8000-000000000040";
const date="2026-12-17T12:00:00.010001Z";
const body="Hello, Pro Hooper";
const serverMessage={id:message,conversation_id:thread,sender_id:owner,body,created_at:date};
const source=readFileSync(new URL("../../../lib/hoopchat/dm1-client.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const exports={};
new Function("require","exports",js)(name=>name.endsWith("dm1-contract")?contract:{sameAuthSessionToken},exports);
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
 assert.match(native,/EXPO_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED==="true"/);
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
