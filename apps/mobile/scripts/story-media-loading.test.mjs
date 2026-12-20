import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {awaitAbortable} from "../src/native/awaitAbortable.ts";
const source=readFileSync(new URL("../components/FeedMedia.tsx",import.meta.url),"utf8");
test("initial session read settles after cancellation without waiting for native response",async()=>{
 const ctl=new AbortController();
 let late;
 const pending=awaitAbortable(()=>new Promise(resolve=>{late=resolve;}),ctl.signal,"Media authorization timed out");
 await Promise.resolve();
 ctl.abort();
 await assert.rejects(pending,/Media authorization timed out/);
 late({data:{session:{user:{id:"old"}}}});
});
test("a retry cannot revive the cancelled attempt; new controller resolves independently",async()=>{
 const old=new AbortController();
 let called=false;
 old.abort();
 await assert.rejects(awaitAbortable(()=>{called=true;return Promise.resolve("old");},old.signal,"Cancelled"),/Cancelled/);
 assert.equal(called,false);
 const next=new AbortController();
 assert.equal(await awaitAbortable(()=>Promise.resolve("fresh session"),next.signal,"Cancelled"),"fresh session");
});
test("all authorization steps have a bounded attempt, including the two session reads",()=>{
 assert.match(source,/setTimeout\(\(\) => controller\.abort\(\), story \? 12000 : 15000\)/);
 assert.match(source,/await awaitAbortable\(\(\)=>supabase\.auth\.getSession\(\),controller\.signal,"Media authorization timed out"\)/);
 assert.match(source,/await awaitAbortable\(\(\)=>supabase\.auth\.getSession\(\),controller\.signal,"Media session check timed out"\)/);
 assert.match(source,/if\(!active\)return;\s*if\(controller\.signal\.aborted\)throw Error/);
 assert.match(source,/catch \{ if \(active\) \{ storyGrant\.current=null; setError\(true\); setSource\(null\); \} \}/);
});
test("story image decode cannot wait forever and retry requests a fresh grant",()=>{
 assert.match(source,/if\(!story\|\|video\|\|!enabled\|\|!uri\|\|loadedUri===uri\|\|error\)return;\s*const deadline=setTimeout\(fail,8000\);\s*return \(\)=>clearTimeout\(deadline\)/);
 assert.match(source,/testID=\{story\?"story-media-retry":undefined\} onPress=\{\(\) => setRevision\(value => value \+ 1\)\}/);
 assert.match(source,/storyGrant\.current=null; clearTimeout\(expiryRef\.current\); setError\(true\); setSource\(null\)/);
 assert.match(source,/controller\.abort\(\); clearTimeout\(deadline\); clearTimeout\(expiry\)/);
});
test("display completion is tied to the currently granted media and retains private view proof",()=>{
 assert.match(source,/if\(!grant\|\|grant\.identity!==mediaIdentity\|\|grant\.expiresAt<=Date\.now\(\)\|\|source\?\.identity!==mediaIdentity\|\|source\.uri!==grant\.uri\)return;[\s\S]*?if\(!video\)setLoadedUri\(source\.uri\)/);
 assert.match(source,/onDisplay=\{story\?recordDisplay:undefined\}/);
 assert.match(source,/sameAuthSessionToken\(grant\.token,latest\.data\.session\.access_token\)/);
 assert.match(source,/storyGrant\.current!==grant\|\|latest\.error\|\|latest\.data\.session\?\.user\.id!==userId/);
 assert.match(source,/cachePolicy="none"/);
 assert.doesNotMatch(source,/AsyncStorage|localStorage|createSignedUrl/);
});

const displayCode=source.slice(source.indexOf("  const recordDisplay=useCallback(async()=>{"),source.indexOf("  },[story,enabled,onStoryDisplayed"))
  .replace("  const recordDisplay=useCallback(async()=>{","return async()=>{").replace('"pending" as const','"pending"')+"}";
function receiptFixture(){
 const storyGrant={current:null},displayReceipt={current:null},seen=[],sessions=[],timers=new Map();
 let id=0;
 function display(identity,postId,uri){
  const grant={identity,token:"token",expiresAt:Date.now()+60000,uri};
  storyGrant.current=grant;
  const ctx={story:true,enabled:true,storyGrant,displayReceipt,mediaIdentity:identity,source:{identity,uri},video:false,
   setLoadedUri(){},onStoryDisplayed:post=>seen.push(post),Platform:{OS:"ios"},AppState:{currentState:"active"},
   supabase:{auth:{getSession:()=>new Promise(resolve=>sessions.push(resolve))}},userId:"owner",postId,
   AbortController,awaitAbortable,sameAuthSessionToken:(a,b)=>a===b,
   setTimeout:callback=>{timers.set(++id,callback);return id;},clearTimeout:timer=>timers.delete(timer),Date};
  return new Function("ctx","with(ctx){"+displayCode+"}")(ctx);
 }
 const ok=()=>({data:{session:{user:{id:"owner"},access_token:"token"}},error:null});
 return {display,storyGrant,displayReceipt,sessions,seen,timers,ok};
}
test("two Stories cannot suppress or clear each other's independent view receipts",async()=>{
 const f=receiptFixture();
 const first=f.display("one","one","uri1"),a=first();
 await Promise.resolve();
 const second=f.display("two","two","uri2"),b=second();
 await Promise.resolve();
 f.sessions[0](f.ok());await a;
 assert.equal(f.displayReceipt.current.identity,"two");
 assert.equal(f.displayReceipt.current.status,"pending");
 assert.deepEqual(f.seen,[]);
 f.sessions[1](f.ok());await b;
 assert.deepEqual(f.seen,["two"]);
 await second();
 assert.equal(f.sessions.length,2);
 const third=f.display("three","three","uri3"),c=third();await Promise.resolve();
 f.sessions[2](f.ok());await c;
 assert.deepEqual(f.seen,["two","three"]);
});
test("stalled receipt verification expires, rejects late completion, and permits a fresh display verification",async()=>{
 const f=receiptFixture(),record=f.display("one","one","uri1");
 const a=record();await Promise.resolve();
 [...f.timers.values()][0]();await a;
 assert.equal(f.displayReceipt.current,null);
 assert.deepEqual(f.seen,[]);
 f.sessions[0](f.ok());
 const b=record();await Promise.resolve();f.sessions[1](f.ok());await b;
 assert.deepEqual(f.seen,["one"]);
});
