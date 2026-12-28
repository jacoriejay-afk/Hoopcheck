import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {runInNewContext} from "node:vm";
import {stripTypeScriptTypes} from "node:module";

// Exercise the actual component's effect lifecycle without requiring a device,
// signed video, Expo player or React renderer. The visual return is not under test.
function previewHarness() {
 const source=readFileSync(new URL("../components/FeedVideo.tsx",import.meta.url),"utf8");
 const start=source.indexOf("function PreviewVideo("),end=source.indexOf("  return <VideoView",start);
 assert.ok(start>=0&&end>start);
 const component=stripTypeScriptTypes(source.slice(start,end)+"\n}");
 const hooks=[],pending=[],replacements=[],listeners=new Map();
 let cursor=0,pauses=0,plays=0;
 const player={
  pause:()=>{pauses++;},play:()=>{plays++;},
  replaceAsync:source=>new Promise((resolve,reject)=>replacements.push({source,resolve,reject})),
  addListener(name,callback){listeners.set(name,callback);return {remove:()=>{if(listeners.get(name)===callback)listeners.delete(name);}};}
 };
 const preview=runInNewContext(component+"\nPreviewVideo",{
  useVideoPlayer:()=>player,
  configureFeedPlayback:()=>{},
  useRef(value){const index=cursor++;return hooks[index]??(hooks[index]={current:value});},
  useEffect(effect,deps){
   const index=cursor++,old=hooks[index];
   if(old&&deps.length===old.deps.length&&deps.every((value,i)=>Object.is(value,old.deps[i])))return;
   hooks[index]={deps};
   pending.push(()=>{old?.cleanup?.();hooks[index].cleanup=effect();});
  },
  AppState:{currentState:"active",addEventListener:()=>({remove:()=>{}})}
 });
 return {
  render(overrides){cursor=0;preview({uri:"clip-a",enabled:true,loop:false,autoplay:true,height:200,onFailure:()=>{},...overrides});for(const execute of pending.splice(0))execute();},
  dispose(){for(const hook of hooks)hook?.cleanup?.();},
  statusError(){listeners.get("statusChange")?.({status:"error"});},
  replacements,
  counts:()=>({pauses,plays}),
 };
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test("rerendering a preview with a new failure callback neither reloads nor pauses the same native clip",async()=>{
 const h=previewHarness(),calls=[];
 h.render({onFailure:()=>calls.push("old")});
 assert.equal(h.replacements.length,1);
 const before=h.counts();
 h.render({onFailure:()=>calls.push("current")});
 assert.equal(h.replacements.length,1);
 assert.deepEqual(h.counts(),before);
 h.replacements[0].resolve();
 await flush();
 assert.equal(h.counts().plays,1);
 h.statusError();
 assert.deepEqual(calls,["current"]);
 h.dispose();
});

test("superseded and disposed source failures do not invalidate a replacement clip",async()=>{
 const h=previewHarness(),calls=[];
 h.render({onFailure:()=>calls.push("old")});
 h.render({uri:"clip-b",onFailure:()=>calls.push("current")});
 assert.equal(h.replacements.length,2);
 assert.equal(h.replacements[1].source.uri,"clip-b");
 assert.equal(h.replacements[1].source.useCaching,false);
 h.replacements[0].reject(new Error("superseded"));
 await flush();
 assert.deepEqual(calls,[]);
 h.replacements[1].reject(new Error("current"));
 await flush();
 assert.deepEqual(calls,["current"]);
 h.render({uri:"clip-c",onFailure:()=>calls.push("disposed")});
 assert.equal(h.replacements.length,3);
 h.dispose();
 h.replacements[2].reject(new Error("disposed"));
 await flush();
 assert.deepEqual(calls,["current"]);
});
