import {test} from "node:test";
import assert from "node:assert/strict";
import {confirmGroupMutation,groupCreationSlug,groupChannelSlug} from "../src/native/groupMutation.ts";
for(const stage of ["auth","write","recheck"])test(`group mutation cancels during ${stage} without acknowledging late results`,async()=>{
 const controller=new AbortController();let enter,release;const entered=new Promise(r=>enter=r);let calls=[];let tokens=0;
 const step=(name,value)=>{calls.push(name);if(name!==stage)return Promise.resolve(value);enter();return new Promise(r=>release=()=>r(value));};
 const operation=confirmGroupMutation(()=>step(++tokens===1?"auth":"recheck","token"),(token,signal)=>{assert.equal(token,"token");assert.equal(signal,controller.signal);return step("write",{id:"saved"});},controller);
 await entered;controller.abort();await assert.rejects(operation,/Refresh the community/);const n=calls.length;release();await new Promise(r=>setImmediate(r));assert.equal(calls.length,n);
});
test("group mutation deadline settles ignored transport and does not retry",async()=>{
 let writes=0;await assert.rejects(confirmGroupMutation(async()=>"token",()=>{writes++;return new Promise(()=>{});},new AbortController(),15),/Refresh the community/);assert.equal(writes,1);
});
test("confirmed changes require the same caller token and successful receipt",async()=>{
 const receipt={id:"saved"};let calls=0;
 assert.equal(await confirmGroupMutation(async()=>"token",async()=>receipt,new AbortController()),receipt);
 await assert.rejects(confirmGroupMutation(async()=>++calls===1?"token":"replacement",async()=>receipt,new AbortController()),/Refresh the community/);
});
test("unchanged uncertain create drafts reuse their slug; edited drafts get a new one",()=>{
 const a=groupCreationSlug(null,"draft-a",()=>"slug-a");assert.equal(groupCreationSlug(a,"draft-a",()=>assert.fail()),a);assert.deepEqual(groupCreationSlug(a,"draft-b",()=>"slug-b"),{draft:"draft-b",slug:"slug-b"});
});

test("international channel names receive stable distinct ASCII routing slugs",()=>{
 assert.equal(groupChannelSlug("Training tips"),"training-tips");
 assert.equal(groupChannelSlug("  Training   tips "),"training-tips");
 assert.equal(groupChannelSlug("Café"),"cafe");
 const names=["篮球讨论","篮球新闻","كرة السلة","أخبار كرة السلة","バスケットボール","篮球","🏀🏀","🏀🔥"];
 const slugs=names.map(groupChannelSlug);
 assert.equal(new Set(slugs).size,names.length);
 for(const slug of slugs)assert.match(slug,/^[a-z0-9-]{2,40}$/);
 assert.equal(groupChannelSlug("篮球讨论"),groupChannelSlug("  篮球讨论 "));
 assert.equal(groupChannelSlug("a".repeat(39)+" "+"b"),"a".repeat(39));
});
