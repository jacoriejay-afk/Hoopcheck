import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createDmRequestRefresh} from "../../../lib/hoopchat/dm-request-refresh.ts";
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};

test("verified activity bursts coalesce into one ongoing and one trailing signed list read",async()=>{
 const queue=createDmRequestRefresh(),signal=new AbortController().signal;
 const waits=[],committed=[];let calls=0,running=0;
 const read=async current=>{
  const id=++calls,d=deferred();waits.push(d);running++;assert.equal(running,1);
  await d.promise;running--;if(current())committed.push(id);
 };
 const first=queue.request(signal,read);
 assert.equal(calls,1);
 for(let i=0;i<10;i++)assert.equal(queue.request(signal,read),first);
 waits[0].resolve();await turn();assert.equal(calls,2);
 waits[1].resolve();await first;
 assert.deepEqual(committed,[1,2]);assert.equal(calls,2);
});

test("request mutation invalidates an already-started list and fences reads until receipt",async()=>{
 const queue=createDmRequestRefresh(),signal=new AbortController().signal;
 const pending=deferred(),seen=[];let calls=0;
 const read=async current=>{const n=++calls;if(n===1)await pending.promise;if(current())seen.push(n);};
 const first=queue.request(signal,read);
 const resume=queue.pause(signal);
 await queue.request(signal,read);assert.equal(calls,1);
 resume();resume(); // idempotent release
 const fresh=queue.request(signal,read);
 assert.equal(first,fresh);
 pending.resolve();await fresh;
 assert.deepEqual(seen,[2]);assert.equal(calls,2);
});

test("an aborted former owner or visibility signal cannot publish or stall the replacement",async()=>{
 const queue=createDmRequestRefresh(),former=new AbortController(),current=new AbortController(),wait=deferred(),seen=[];
 const old=queue.request(former.signal,async valid=>{await wait.promise;if(valid())seen.push("old");});
 const finishMutation=queue.pause(former.signal);
 former.abort();
 await queue.request(current.signal,async valid=>{if(valid())seen.push("new");});
 finishMutation();wait.resolve();await old;
 assert.deepEqual(seen,["new"]);
});

test("a paused mutation failure cannot drain activity into a stale list receipt",async()=>{
 const queue=createDmRequestRefresh(),signal=new AbortController().signal,wait=deferred();
 let calls=0,commits=0;
 const read=async valid=>{++calls;await wait.promise;if(valid())++commits;};
 const pending=queue.request(signal,read);
 void queue.request(signal,read);
 const resume=queue.pause(signal);resume();
 wait.resolve();await pending;
 assert.equal(calls,1);assert.equal(commits,0);
 await queue.request(signal,read);assert.equal(calls,2);assert.equal(commits,1);
});

test("missing and aborted scopes issue no signed request read",async()=>{
 const queue=createDmRequestRefresh(),abort=new AbortController();abort.abort();
 const read=async()=>assert.fail("inactive request read");
 await queue.request(undefined,read);await queue.request(abort.signal,read);
});

test("the actual shared controller and native push entrypoints requery requests through only the selected signed version",()=>{
 const source=readFileSync(new URL("../../../lib/hoopchat/use-direct-messages.ts",import.meta.url),"utf8");
 assert.match(source,/if\(!signal\|\|signal\.aborted\|\|\(!v2&&!requestsEnabled\)\)return;/);
 assert.match(source,/requestQueue\.request\(signal,async isCurrent=>\{/);
 assert.match(source,/if\(v2\)\{\s*const \[list,count\]=await Promise\.all\(\[api\.requestsV2\(null,signal\),api\.requestCount\(signal\)\.catch\(\(\)=>null\)\]\);\s*if\(!isCurrent\(\)\)return;setRequestsV2\(list\);/);
 assert.match(source,/\}else\{\s*const list=await api\.requests\(signal\);\s*if\(!isCurrent\(\)\)return;setRequests\(list\);/);
 assert.match(source,/const refreshActivity=useCallback\(\(\)=>\{\s*void reloadRequests\(\);\s*return refresh\(\);/);
 assert.match(source,/filter:"member_id=eq\."\+owner\},\(\)=>\{void refreshActivity\(\);\}\)/);
 assert.match(source,/if\(status==="SUBSCRIBED"\)void refreshActivity\(\)/);
 assert.match(source,/setInterval\(\(\)=>void refreshActivity\(\),20000\)/);
 assert.doesNotMatch(source,/setInterval\(\(\)=>void reloadRequests(?:V2)?\(\),20000\)/);
 assert.equal(source.match(/requestQueue\.pause\(signal\)/g)?.length,5);
 assert.equal(source.match(/resumeRequests\(\);if\(refreshRequests\)void reloadRequests(?:V2)?\(\)/g)?.length,5);
 for(const path of ["../components/NativeDirectMessages.tsx","../components/NativeDirectMessagesV2.tsx"]){
  const native=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(native,/if\(!active\|\|!online\)return;\s*return subscribeChatPushRefresh\(recipient=>\{if\(recipient===owner\)void dm\.refreshActivity\(\);\}\);/);
 }
});
