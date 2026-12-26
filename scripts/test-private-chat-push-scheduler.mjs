import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createPrivateChatScheduler} from "../supabase/functions/private-chat-push-scheduler/handler.mjs";
const project="oibsppyngtbfaitlxlvl",secret="a".repeat(64),ts="1798260000";
const env={HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:project,HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_SECRET:secret,HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_ENABLED:"true",SUPABASE_URL:"https://"+project+".supabase.co"};
const signed=(timestamp=ts,ref=project,key=secret,mode="both")=>createHmac("sha256",key).update("v1:"+ref+":"+mode+":"+timestamp).digest("hex");
const req=(signature=signed(),timestamp=ts,method="POST",mode="both")=>new Request("https://local.invalid/private-chat-push-scheduler",{method,headers:{"x-hoopcheck-timestamp":timestamp,"x-hoopcheck-mode":mode,"x-hoopcheck-signature":signature}});
function fixture(extra={},outcome="idle"){
 const calls=[];const handler=createPrivateChatScheduler({env:{...env,...extra},now:()=>Number(ts)*1000,runBatch:async input=>{calls.push(input);return {outcome,processed:0};}});
 return {calls,handler};
}
test("hold, foreign project, wrong signature, stale request and method all fail before any delivery",async()=>{
 for(const [extra,request,status] of [[{HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_ENABLED:"false"},req(),503],[{SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},req(),503],[{},req(signed(ts,"ucbdceaieyenljcwlhnj")),401],[{},req("b".repeat(64)),401],[{},req(signed("1798259800"),"1798259800"),401],[{},req(signed(),ts,"GET"),405]]){
  const f=fixture(extra);assert.equal((await f.handler(request)).status,status);assert.equal(f.calls.length,0);
 }
});
test("authenticated wake uses same send and receipt worker with fixed bounded modes",async()=>{
 const f=fixture();const response=await f.handler(req());assert.equal(response.status,200);
 assert.deepEqual(f.calls.map(c=>[c.mode,c.env.HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS]),[["receipt","1"],["send","2"]]);
 assert.equal(f.calls[0].env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_URL);
});
test("uncertain send stops without automatic replay or receipt",async()=>{
 const f=fixture({},"uncertain");assert.equal((await f.handler(req(signed(ts,project,secret,"send"),ts,"POST","send"))).status,502);assert.equal(f.calls.length,1);
});

test("signed receipt-only wake never attempts a send; mode substitution is rejected",async()=>{
 const f=fixture();const sig=signed(ts,project,secret,"receipt");assert.equal((await f.handler(req(sig,ts,"POST","send"))).status,401);assert.equal(f.calls.length,0);
 assert.equal((await f.handler(req(sig,ts,"POST","receipt"))).status,200);assert.deepEqual(f.calls.map(c=>c.mode),["receipt"]);
});
