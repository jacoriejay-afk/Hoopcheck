import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {startSignedWebPlayback} from "../../../lib/hoopreels/web-signed-playback.ts";
const viewer=readFileSync(new URL("../../../app/reels/ReelsViewer.tsx",import.meta.url),"utf8");
const adapter=readFileSync(new URL("../../../lib/hoopreels/web-signed-playback.ts",import.meta.url),"utf8");
test("website uses only the reviewed signed catalog and never raw HoopFeed videos",()=>{
 assert.match(viewer,/readNativeReelCatalog\(supabase,window.location.origin,id,c.signal,current,fetch,true\)/);
 assert.doesNotMatch(viewer,/HoopFeedPrivateMedia|\.from\("feed_posts"\)|post\.video_url/);
 assert.match(viewer,/startSignedWebPlayback\(node,source,document,setStatus\)/);
 assert.match(adapter,/node\.src = source\.hlsUrl/);
 assert.match(adapter,/engine\.loadSource\(source\.hlsUrl\)/);
 assert.match(viewer,/deadline>authorizationTime&&shouldPlaySignedReel/);
 assert.match(adapter,/source\.expiresAt - Date\.now\(\) - 90_000/);
 assert.match(adapter,/node\.removeAttribute\("src"\)/);
 assert.match(viewer,/setAuthorizationTime\(now\)/);
 assert.match(viewer,/visibilitychange/);
 assert.match(viewer,/onAuthStateChange/);
});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(native=false, supported=true){
 const calls=[],statuses=[];
 const doc=new EventTarget();doc.hidden=false;
 const node=new EventTarget();node.canPlayType=()=>native?"probably":"";
 node.pause=()=>calls.push("pause");node.load=()=>calls.push("clear");
 node.removeAttribute=k=>{delete node[k];calls.push("remove:"+k);};
 const source={hlsUrl:"https://stream.mux.com/approved.m3u8?token=a.b.c",posterUrl:"https://image.mux.com/approved/thumbnail.jpg?token=a.b.c",expiresAt:Date.now()+100000};
 let fatal;
 class Hls {
  static Events={ERROR:"error"};static isSupported(){return supported;}
  constructor(config){assert.equal(config.debug,false);const xhr={withCredentials:true};config.xhrSetup(xhr);assert.equal(xhr.withCredentials,false);calls.push("construct");}
  on(_event,cb){fatal=cb;}attachMedia(media){assert.equal(media,node);calls.push("attach");}
  loadSource(url){assert.equal(url,source.hlsUrl);calls.push("source");}
  destroy(){calls.push("destroy");}
 }
 const load=async()=>{calls.push("import");return {default:Hls};};
 return {calls,statuses,doc,node,source,load,notify:s=>statuses.push(s),fatal:()=>fatal("error",{fatal:true})};
}
test("native HLS is preferred and visibility teardown clears source and poster",async()=>{
 const f=fixture(true),stop=startSignedWebPlayback(f.node,f.source,f.doc,f.notify,f.load);
 try{await tick();assert.equal(f.node.src,f.source.hlsUrl);assert.deepEqual(f.statuses,["ready"]);assert.ok(!f.calls.includes("import"));
 f.doc.hidden=true;f.doc.dispatchEvent(new Event("visibilitychange"));
 assert.equal(f.node.src,undefined);assert.equal(f.node.poster,undefined);assert.ok(f.calls.includes("clear"));}finally{stop();}
});
test("MSE fallback attaches only the signed source; fatal errors destroy the player",async()=>{
 const f=fixture(),stop=startSignedWebPlayback(f.node,f.source,f.doc,f.notify,f.load);
 try{await tick();assert.deepEqual(f.calls.slice(0,4),["import","construct","attach","source"]);assert.deepEqual(f.statuses,["ready"]);f.fatal();
 assert.equal(f.calls.filter(x=>x==="destroy").length,1);assert.deepEqual(f.statuses,["ready","error"]);assert.equal(f.node.poster,undefined);}finally{stop();}
});
test("unmount during lazy import prevents any stale attachment or source request",async()=>{
 const f=fixture();let release;const deferred=new Promise(r=>release=r);
 const stop=startSignedWebPlayback(f.node,f.source,f.doc,f.notify,()=>deferred);
 await tick();stop();release(await f.load());await tick();
 assert.ok(!f.calls.includes("construct"));assert.ok(!f.calls.includes("source"));assert.equal(f.node.poster,undefined);assert.deepEqual(f.statuses,[]);
});
test("expired and unsupported media fail closed without raw URL fallback",async()=>{
 const expired=fixture();expired.source.expiresAt=Date.now()+5000;
 const a=startSignedWebPlayback(expired.node,expired.source,expired.doc,expired.notify,expired.load);
 try{await tick();assert.ok(!expired.calls.includes("import"));assert.deepEqual(expired.statuses,["error"]);}finally{a();}
 const f=fixture(false,false),b=startSignedWebPlayback(f.node,f.source,f.doc,f.notify,f.load);
 try{await tick();assert.deepEqual(f.statuses,["unsupported"]);assert.ok(!f.calls.includes("source"));assert.equal(f.node.poster,undefined);}finally{b();}
});
test("signed playback expiry destroys MSE even if no parent rerender occurs",async()=>{
 const f=fixture();f.source.expiresAt=Date.now()+90100;
 const stop=startSignedWebPlayback(f.node,f.source,f.doc,f.notify,f.load);
 try{await tick();assert.deepEqual(f.statuses,["ready"]);await new Promise(r=>setTimeout(r,140));assert.ok(f.calls.includes("destroy"));assert.deepEqual(f.statuses,["ready","error"]);}finally{stop();}
});
