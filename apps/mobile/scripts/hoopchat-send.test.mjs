import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { prepareConversationMessage, sendConversationMessage } from "../src/native/hoopChatSend.ts";

const viewer = "11111111-1111-4111-8111-111111111111";
const thread = "22222222-2222-4222-8222-222222222222";
const bearer = "Bearer fixture-session";
const signal = new AbortController().signal;

test("retries only reuse the identifier of the same account's pending draft", () => {
  const pending = new Map();
  let attempts = 0;
  const createId = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++attempts).padStart(12,"0")}`;
  const first = prepareConversationMessage(pending, thread, viewer, "  Our next game  ", createId);
  assert.equal(first.body, "Our next game");
  assert.equal(prepareConversationMessage(pending, thread, viewer, "Our next game", createId), first);
  assert.notEqual(prepareConversationMessage(pending, thread, "other-account", first.body, createId).id, first.id);
  assert.notEqual(prepareConversationMessage(pending, "other-thread", viewer, first.body, createId).id, first.id);
  pending.delete(thread);
  assert.notEqual(prepareConversationMessage(pending, thread, viewer, first.body, createId).id, first.id);
});

test("a lost acknowledgement followed by a duplicate confirms exactly one caller-owned message", async () => {
  const message = { id: "33333333-3333-4333-8333-333333333333", request_id: thread, sender_id: viewer, body: "Private message" };
  const calls = [];
  let saved;
  let readable = true;
  const client = createClient("https://fixture.supabase.co", "fixture-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      calls.push({ url, auth: new Headers(init.headers).get("authorization"), method: init.method });
      if (init.method === "POST") {
        const attempted = JSON.parse(init.body);
        assert.deepEqual(attempted, message);
        if (saved) return Response.json({ code: "23505" }, { status: 409 });
        saved = attempted;
        return Response.json({ message: "Connection lost after insert" }, { status: 503 });
      }
      assert.equal(url.searchParams.get("id"), `eq.${message.id}`);
      assert.equal(url.searchParams.get("request_id"), `eq.${thread}`);
      assert.equal(url.searchParams.get("sender_id"), `eq.${viewer}`);
      assert.ok(!url.searchParams.has("body"));
      return Response.json(readable ? [saved] : []);
    } },
  });
  await assert.rejects(sendConversationMessage(client, message, signal, bearer), /could not be confirmed/);
  await sendConversationMessage(client, message, signal, bearer);
  assert.deepEqual(calls.map(call => call.method), ["POST", "POST", "GET"]);
  assert.ok(calls.every(call => call.auth === bearer));
  readable = false;
  await assert.rejects(sendConversationMessage(client, message, signal, bearer), /could not be confirmed/);
});

test("structured reply duplicate acknowledgement requires matching private reply target", async () => {
 const reply="44444444-4444-4444-8444-444444444444";
 const message={id:"33333333-3333-4333-8333-333333333333",request_id:thread,sender_id:viewer,body:"Private reply",reply_to_id:reply};
 let returnedReply=reply;
 const calls=[];
 const client=createClient("https://fixture.supabase.co","fixture-key",{
  auth:{persistSession:false,autoRefreshToken:false},
  global:{fetch:async(input,init)=>{
   const url=new URL(String(input));
   assert.equal(new Headers(init.headers).get("authorization"),bearer);
   calls.push(init.method);
   if(init.method==="POST"){
    assert.deepEqual(JSON.parse(init.body),message);
    return Response.json({code:"23505"},{status:409});
   }
   assert.equal(url.searchParams.get("id"),"eq."+message.id);
   assert.equal(url.searchParams.get("request_id"),"eq."+thread);
   assert.equal(url.searchParams.get("sender_id"),"eq."+viewer);
   assert.equal(url.searchParams.get("select"),"body,reply_to_id");
   return Response.json([{body:message.body,reply_to_id:returnedReply}]);
  }}
 });
 await sendConversationMessage(client,message,signal,bearer);
 returnedReply="55555555-5555-4555-8555-555555555555";
 await assert.rejects(sendConversationMessage(client,message,signal,bearer),/could not be confirmed/);
 returnedReply=null;
 await assert.rejects(sendConversationMessage(client,message,signal,bearer),/could not be confirmed/);
 assert.deepEqual(calls,["POST","GET","POST","GET","POST","GET"]);
});

test("late successful insert and duplicate readback are never acknowledged after cancellation", async () => {
  const message = {id:"33333333-3333-4333-8333-333333333333",request_id:thread,sender_id:viewer,body:"Private message"};
  for (const stage of ["insert","duplicate"]) {
    const controller = new AbortController();
    let reads = 0;
    const client = {from: () => ({
      insert: () => ({setHeader: () => ({abortSignal: async () => {
        if (stage === "insert") {controller.abort();return {error:null};}
        return {error:{code:"23505"}};
      }})}),
      select: () => {
        reads++;
        const query = {eq: () => query,setHeader: () => query,abortSignal: () => query,maybeSingle: async () => {
          controller.abort();return {data:{body:message.body},error:null};
        }};
        return query;
      }
    })};
    await assert.rejects(sendConversationMessage(client,message,controller.signal,bearer),/could not be confirmed/);
    assert.equal(reads,stage==="duplicate"?1:0);
  }
});


test("invalid chat credentials, identities and bodies never reach the transport",async()=>{
 const message={id:"33333333-3333-4333-8333-333333333333",request_id:thread,sender_id:viewer,body:"Private message"};
 let calls=0;const db={from(){calls++;throw Error("Unexpected transport");}};
 for(const token of ["Bearer ","Bearer two tokens","Bearer "+"x".repeat(16385)])await assert.rejects(sendConversationMessage(db,message,signal,token),/Invalid message request/);
 for(const patch of [{id:"bad"},{body:" "},{body:"x".repeat(2001)},{reply_to_id:message.id}])await assert.rejects(sendConversationMessage(db,{...message,...patch},signal,bearer),/Invalid message request/);
 assert.equal(calls,0);
});

test("chat delivery settles even if the native transport ignores cancellation",async()=>{
 const message={id:"33333333-3333-4333-8333-333333333333",request_id:thread,sender_id:viewer,body:"Private message"};
 for(const stage of ["insert","duplicate"]){
  const controller=new AbortController();let entered,release,reads=0;
  const started=new Promise(resolve=>{entered=resolve;});
  const stall=()=>{entered();return new Promise(resolve=>{release=resolve;});};
  const db={from:()=>({insert:()=>({setHeader:()=>({abortSignal:()=>stage==="insert"?stall():Promise.resolve({error:{code:"23505"}})})}),select:()=>{reads++;const q={eq:()=>q,setHeader:()=>q,abortSignal:()=>q,maybeSingle:()=>stall()};return q;}})};
  const delivery=sendConversationMessage(db,message,controller.signal,bearer);
  await started;controller.abort();await assert.rejects(delivery,/could not be confirmed/);
  release(stage==="insert"?{error:{code:"23505"}}:{data:{body:message.body},error:null});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,stage==="insert"?0:1);
 }
});


test("oversized message is rejected instead of silently truncated; pending draft is preserved",()=>{
 const pending=new Map(),id="33333333-3333-4333-8333-333333333333";
 const previous=prepareConversationMessage(pending,thread,viewer,"Existing draft",()=>id);
 for(const body of [" ","x".repeat(2001)])assert.throws(()=>prepareConversationMessage(pending,thread,viewer,body,()=>assert.fail()),/draft is retained/);
 assert.equal(pending.get(thread),previous);
 assert.equal(prepareConversationMessage(new Map(),thread,viewer,"x".repeat(2000),()=>id).body.length,2000);
});


test("invalid, reused and self-reply IDs never overwrite a pending draft",()=>{
 const pending=new Map(),a="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",b="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",c="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 const first=prepareConversationMessage(pending,thread,viewer,"Original",()=>a);
 assert.equal(prepareConversationMessage(pending,thread,viewer,"Original",()=>assert.fail()),first);
 for(const [id,reply] of [["invalid",undefined],[a.toUpperCase(),undefined],[b.toUpperCase(),b]]){
  assert.throws(()=>prepareConversationMessage(pending,thread,viewer,"Changed",()=>id,reply),/Invalid message ID.*draft is retained/);
  assert.equal(pending.get(thread),first);
 }
 const empty=new Map();
 assert.throws(()=>prepareConversationMessage(empty,thread,viewer,"Reply",()=>b.toUpperCase(),b),/Invalid message ID/);
 assert.equal(empty.size,0);
 const next=prepareConversationMessage(pending,thread,viewer,"Changed",()=>b,c);
 assert.equal(next.id,b);assert.equal(next.reply_to_id,c);assert.equal(pending.get(thread),next);
});
