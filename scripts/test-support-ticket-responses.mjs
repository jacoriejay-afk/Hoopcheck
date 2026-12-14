import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const exports={};
new Function("exports",ts.transpileModule(read("apps/mobile/src/native/supportTicketMessages.ts"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText)(exports);
const {parseSupportThread,validSupportResponse,confirmSupportResponse,sendSupportResponse,checkSupportResponse}=exports;
const uuid=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const attempt={id:uuid(1),ticket_id:uuid(2),author_id:uuid(3),body:"Thanks. We verified your account."};
const row={...attempt,created_at:"2026-12-14T12:00:00Z"};
test("private thread rejects foreign and duplicate receipts and bounds displayed history",()=>{
 const recent=Array.from({length:31},(_,i)=>({...row,id:uuid(i+10)}));
 const thread=parseSupportThread(recent,attempt.ticket_id);
 assert.equal(thread.messages.length,30);assert.equal(thread.older,true);assert.equal(thread.messages[0].id,uuid(39));
 for(const invalid of [[{...row,ticket_id:uuid(4)}],[row,row],Array(32).fill(row),[{...row,author_id:"staff"}]]){
  assert.throws(()=>parseSupportThread(invalid,attempt.ticket_id),/response/i);
 }
 for(const invalid of [{...row,id:uuid(4)},{...row,author_id:uuid(4)},{...row,body:"Different response"}]){
  assert.throws(()=>confirmSupportResponse(invalid,attempt));
 }
 assert.ok(validSupportResponse("x".repeat(5000)));assert.ok(!validSupportResponse("x".repeat(5001)));assert.ok(!validSupportResponse(" \n\t"));assert.ok(!validSupportResponse("\x00"));
});
test("lost response receipt is checked by the same ticket, author and client-generated ID",async()=>{
 const calls=[];
 const transport={
  verify:async()=>calls.push("verify"),
  insert:async input=>{assert.deepEqual(input,attempt);calls.push("insert");return {data:null,error:"receipt lost"};},
  readExact:async (message,ticket,author)=>{assert.deepEqual([message,ticket,author],[attempt.id,attempt.ticket_id,attempt.author_id]);calls.push("exact");return {data:row,error:null};},
 };
 assert.deepEqual(await sendSupportResponse(attempt,transport),row);
 assert.equal(calls.filter(x=>x==="insert").length,1);
 assert.deepEqual(calls,["verify","insert","verify","verify","exact","verify"]);
 const missing={...transport,readExact:async()=>({data:null,error:null})};
 assert.equal(await checkSupportResponse(attempt,missing),null);
 await assert.rejects(sendSupportResponse(attempt,missing),/not be confirmed/);
});
test("changed staff session cannot write or confirm a response",async()=>{
 for(const fence of [1,2,3,4]){
  let checks=0,writes=0;
  await assert.rejects(sendSupportResponse(attempt,{
   verify:async()=>{if(++checks===fence)throw Error("Session changed");},
   insert:async()=>{writes++;return {data:null,error:"uncertain"};},
   readExact:async()=>({data:row,error:null}),
  }),/Session changed/);
  assert.equal(writes,fence===1?0:1);
 }
});
test("owner and staff use the same fenced UI, with writes only on the existing staff route",()=>{
 assert.match(read("app/support/page.tsx"),/<SupportTicketThread key=\{ticket.id\} ticketId=/);
 assert.match(read("app/admin/support/page.tsx"),/<SupportTicketThread key=\{t.id\} staff/);
 const widget=read("components/SupportTicketThread.tsx");
 assert.match(widget,/scope\.matches\(after.data.session\?\.user.id\)/);
 assert.match(widget,/after.data.session.access_token!==token/);
 assert.match(widget,/role.data!==true/);
 assert.match(widget,/\.eq\("id",id\)\.eq\("ticket_id",ticket\)\.eq\("author_id",author\)/);
 assert.doesNotMatch(widget,/\.upsert\(|\.update\(|\.delete\(|dangerouslySetInnerHTML|mailto:/);
});
