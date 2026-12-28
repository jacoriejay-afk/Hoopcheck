import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
import * as contract from "../../../lib/hoopchat/dm1-contract.ts";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core.ts";

const owner="00000000-0000-4000-8000-000000000010",peer="00000000-0000-4000-8000-000000000020",thread="00000000-0000-4000-8000-000000000030",message="00000000-0000-4000-8000-000000000040";
const date="2026-12-19T12:00:00.010001Z";
const source=readFileSync(new URL("../../../lib/hoopchat/dm1-client.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const exports={};
new Function("require","exports",js)(name=>name.endsWith("dm1-contract")?contract:{sameAuthSessionToken},exports);
function fixture(){
 const observed=[];let response=null,error=null;
 const client={
  auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:"session-token"}},error:null})},
  rpc:(name,args)=>({setHeader:()=>({abortSignal:async()=>{observed.push([name,args]);return error?{data:null,error}:{data:response,error:null};}})}),
 };
 return {observed,client,setResponse:v=>{response=v;},setError:e=>{error=e;}};
}
const clubRow={conversation_id:thread,member_id:peer,display_name:"Club Insider",avatar_url:null,account_type:"club",role_class:"club",verified:true,team_label:"Baku Flames",is_club:true,last_message_at:date,last_message_preview:"Pro Hooper, welcome",last_message_sender_id:peer,unread_count:2,can_send:true,status:"accepted",pinned:true,pin_rank:1,muted:false};

test("inbox_v2 rows parse club + verified identity and thread state",()=>{
 const row=contract.dmThread(clubRow);
 assert.equal(row.peer.is_club,true);
 assert.equal(row.peer.verified,true);
 assert.equal(row.peer.team_label,"Baku Flames");
 assert.equal(row.peer.role_class,"club");
 assert.equal(row.pinned,true);
 assert.equal(row.pin_rank,1);
 assert.equal(row.status,"accepted");
 assert.deepEqual(contract.dmInboxCursorOf(row),{section:0,pin_rank:1,last_message_at:date,id:thread});
});

test("v1-shaped rows still parse with safe defaults",()=>{
 const row=contract.dmThread({conversation_id:thread,member_id:peer,display_name:"Pro Hooper",avatar_url:null,last_message_at:date,last_message_preview:null,unread_count:0,can_send:true});
 assert.equal(row.peer.role_class,"other");
 assert.equal(row.peer.verified,false);
 assert.equal(row.peer.is_club,false);
 assert.equal(row.status,"accepted");
 assert.equal(row.pinned,false);
});

test("request rows parse identity, counts and preview",()=>{
 const row=contract.dmRequest({conversation_id:thread,member_id:peer,display_name:"Club Insider",avatar_url:null,account_type:"club",role_class:"club",verified:true,team_label:"Baku Flames",is_club:true,first_message_at:date,last_message_at:date,message_count:3,preview:"Trial invite"});
 assert.equal(row.id,thread);
 assert.equal(row.message_count,3);
 assert.equal(row.peer.is_club,true);
 assert.equal(row.preview,"Trial invite");
});

test("privacy and peer-state parsers reject malformed permission receipts",()=>{
 assert.deepEqual(contract.dmPrivacy({who_can_message:"verified",presence_visible:false,typing_visible:true,read_receipts:true}),{who_can_message:"verified",presence_visible:false,typing_visible:true,read_receipts:true});
 assert.throws(()=>contract.dmPrivacy({}),/could not be verified/);
 assert.throws(()=>contract.dmPeerState({}),/could not be verified/);
 const state=contract.dmPeerState({status:"accepted",receipts_allowed:true,peer_read_through_at:date,peer_read_through_id:message,presence_allowed:true,peer_last_seen_at:date,typing_allowed:false,peer_role_class:"agent_scout",peer_is_club:false});
 assert.equal(state.peer_role_class,"agent_scout");
 assert.equal(state.receipts_allowed,true);
 assert.equal(state.peer_read_through_id,message);
});

test("entry tolerates status and route when present, and stays exact when absent",()=>{
 assert.deepEqual(contract.dmEntry({kind:"direct",conversation_id:thread,member_id:peer,status:"pending",route:"request"}),{kind:"direct",id:thread,member:peer,status:"pending",route:"request"});
 assert.deepEqual(contract.dmEntry({kind:"direct",conversation_id:thread,member_id:peer}),{kind:"direct",id:thread,member:peer});
});

test("client sends exact RPC shapes for accept, decline, check and conversation state",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse(true);await api.accept(thread);
 f.setResponse(true);await api.decline(thread);
 f.setResponse(3);assert.equal(await api.check(message,true),3);
 f.setResponse(true);await api.conversationState(thread,{pinned:true,muted:false});
 assert.deepEqual(f.observed,[
  ["hoop_dm_accept",{p_conversation_id:thread}],
  ["hoop_dm_decline",{p_conversation_id:thread}],
  ["hoop_dm_check",{p_message_id:message,p_on:true}],
  ["hoop_dm_conversation_state",{p_conversation_id:thread,p_pinned:true,p_muted:false}],
 ]);
});

test("client send passes the reply target only when one is set",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 const serverMessage={id:message,conversation_id:thread,sender_id:owner,body:"Hello",created_at:date,reply_to_id:message,check_count:0,checked_by_me:false};
 f.setResponse(serverMessage);
 await api.send(thread,message,"Hello",message);
 assert.deepEqual(f.observed[0][1],{p_conversation_id:thread,p_message_id:message,p_body:"Hello",p_reply_to_id:message});
 f.setResponse({...serverMessage,reply_to_id:null});
 await api.send(thread,message,"Hello");
 assert.deepEqual(f.observed[1][1],{p_conversation_id:thread,p_message_id:message,p_body:"Hello"});
});

test("verification-required and rate-limit errors stay distinct",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setError({code:"42501",message:"Verification required before first contact"});
 await assert.rejects(api.begin(peer),error=>error.code==="DM_VERIFICATION_REQUIRED"&&/Verification required/.test(error.message));
 f.setError({code:"54000",message:"rate limited"});
 await assert.rejects(api.begin(peer),error=>error.code==="DM_RATE_LIMIT");
 f.setError({code:"42501",message:"not available"});
 await assert.rejects(api.begin(peer),/not available for your account/);
});

test("inboxV2 first page sends an all-null cursor; privacy set sends only the patch",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse([clubRow]);const rows=await api.inboxV2(null);
 assert.equal(rows[0].peer.is_club,true);
 assert.deepEqual(f.observed[0][1],{p_limit:30,p_before_section:null,p_before_pin_rank:null,p_before_at:null,p_before_id:null});
 f.setResponse({who_can_message:"everyone",presence_visible:true,typing_visible:true,read_receipts:false});
 await api.privacySet({read_receipts:false});
 assert.deepEqual(f.observed[1][1],{p_read_receipts:false});
});



test("DM-1 consent requests and DM-2 pending conversations use distinct RPCs",async()=>{
 const f=fixture(),api=exports.directMessagesClient(f.client,owner);
 f.setResponse([]);assert.deepEqual(await api.requests(),[]);
 assert.deepEqual(await api.requestsV2(null),[]);
 assert.deepEqual(f.observed,[
  ["hoop_dm_requests",{}],
  ["hoop_dm_pending_conversations",{p_limit:30,p_before_at:null,p_before_id:null}],
 ]);
});

test("native DM v2 remains held by default, DM typing is accepted, and legacy messaging is preserved",()=>{
 const native=readFileSync(new URL("../components/NativeDirectMessages.tsx",import.meta.url),"utf8");
 const conversation=readFileSync(new URL("../components/chat/DmConversation.tsx",import.meta.url),"utf8");
 const nativeFlags=readFileSync(new URL("../src/native/dm2NativeCapability.ts",import.meta.url),"utf8");
 const transport=readFileSync(new URL("../src/lib/supabase.ts",import.meta.url),"utf8");
 assert.match(nativeFlags,/export const nativeBasicDmEnabled = process\.env\.EXPO_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED === "true"/);
 assert.match(nativeFlags,/export const nativeDmRequestsEnabled = process\.env\.EXPO_PUBLIC_HOOPCHECK_DM_REQUESTS_ENABLED === "true"/);
 assert.match(nativeFlags,/export const nativeDm2InboxEnabled = nativeBasicDmEnabled && nativeDmRequestsEnabled &&\s*process\.env\.EXPO_PUBLIC_HOOPCHECK_DM_V2_ENABLED === "true"/);
 assert.match(native,/nativeDm2InboxEnabled\?<NativeDirectMessagesV2/);
 assert.match(transport,/!supabaseConfigurationError && !runtime\.review && Platform\.OS === "ios" && nativeDm2InboxEnabled\s*\? withNativeDm2NotificationCapability\(effectiveProjectUrl, fetch\)/);
 assert.match(native,/<LegacyNativeDirectMessages peer=\{peer\}/);
 assert.match(conversation,/const typingRealtimeAccepted=true/);
});
