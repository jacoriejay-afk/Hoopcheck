import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bindForegroundResource,createSerialResource} from "../src/native/foregroundResource.ts";
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test("foreground clocks and subscriptions exist only while eligible; repeated transitions never accumulate",()=>{
 let eligible=false,listener,opened=0,closed=0,listening=0;
 const dispose=bindForegroundResource(()=>eligible,sync=>{listener=sync;listening++;return()=>listening--;},()=>{opened++;return()=>closed++;});
 assert.equal(opened,0);assert.equal(listening,1);
 for(let i=0;i<100;i++){
  eligible=true;listener();listener();assert.equal(opened-closed,1);
  eligible=false;listener();listener();assert.equal(opened-closed,0);
 }
 eligible=true;listener();dispose();dispose();listener();
 assert.equal(opened,101);assert.equal(closed,101);assert.equal(listening,0);
});
test("rapid focus changes fence stale callbacks, await exact teardown, and skip a canceled opening",async()=>{
 const enter=createSerialResource();let eligible=true,opened=0,closed=0,release,oldActive;
 const first=enter(()=>eligible,active=>{opened++;oldActive=active;return()=>new Promise(resolve=>{release=()=>{closed++;resolve();};});});
 await flush();assert.equal(opened,1);assert.equal(oldActive(),true);
 first();assert.equal(oldActive(),false);
 const second=enter(()=>eligible,()=>{opened++;return()=>{closed++;};});
 second();
 const third=enter(()=>eligible,()=>{opened++;return()=>{closed++;};});
 await flush();assert.equal(opened,1,"do not reuse native channel until removal settles");
 release();await flush();assert.equal(opened,2,"canceled middle generation never opens");assert.equal(closed,1);
 third();await flush();assert.equal(closed,2);
});
test("overlapping route entries reserve one serial lifetime even before the first blur",async()=>{
 const enter=createSerialResource();let opened=0,closed=0;
 const first=enter(()=>true,()=>{opened++;return()=>{closed++;};});
 const second=enter(()=>true,()=>{opened++;return()=>{closed++;};});
 await flush();assert.equal(opened,1);assert.equal(closed,0);
 first();await flush();assert.equal(opened,2);assert.equal(closed,1);
 second();await flush();assert.equal(closed,2);
});
test("legacy chat transport and directory clocks use focused foreground ownership",()=>{
 const read=name=>readFileSync(new URL(name,import.meta.url),"utf8");
 const chat=read("../app/messages.tsx"),offline=read("../components/OfflineBanner.tsx"),directory=read("../components/DirectoryOfflineState.tsx"),clock=read("../src/native/useFocusedMinuteClock.ts");
 assert.match(chat,/useEffect\(\(\) => \{\n    if \(!focused\.current\|\|!userId\|\|offline\) return;/);
 assert.match(chat,/focused\.current = true;setTransportFocusEpoch\(value=>value\+1\)/);
 assert.match(chat,/focused\.current = false;transportStop\.current\?\.\(\);transportStop\.current=null/);
 assert.match(chat,/transportStop\.current=stop/);
 assert.match(chat,/\[transportFocusEpoch,threadScope,selectedRequestId,selectedPeer,userId,offline,load,loadThread\]/);
 assert.match(chat,/bindForegroundResource\(eligible/);assert.match(chat,/serialLegacyChatTransport\(eligible,serialActive/);
 assert.match(chat,/queue\.dispose\(\);clearInterval\(timer\)/);assert.match(chat,/Promise\.all\(leaving\.map\(value=>supabase\.removeChannel\(value\)\)\)/);
 assert.match(chat,/topicFree\(topic\)/);assert.match(chat,/if\(!active\(\)\)return;\s*if\(status==="SUBSCRIBED"\)/);
 assert.match(offline,/useFocusedMinuteClock\(offline && savedAt !== null\)/);
 assert.match(directory,/useFocusedMinuteClock\(savedAt!==null\)/);
 assert.match(clock,/useFocusEffect/);assert.match(clock,/setNow\(Date\.now\(\)\);const timer=setInterval/);
 assert.match(clock,/AppState\.currentState==="active"\|\|AppState\.currentState===null/);assert.match(clock,/clearInterval\(timer\)/);
});
