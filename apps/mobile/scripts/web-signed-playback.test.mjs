import test from "node:test";
import assert from "node:assert/strict";
import {startSignedWebPlayback} from "../../../lib/hoopreels/web-signed-playback.ts";
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(native=true){
 const doc=new EventTarget();doc.hidden=false;
 const node=new EventTarget();node.canPlayType=()=>native?"maybe":"";node.pause=()=>{};node.load=()=>{};
 node.removeAttribute=key=>{delete node[key];};
 const source={hlsUrl:"https://stream.mux.com/test.m3u8?token=signed",posterUrl:"https://image.mux.com/test/thumbnail.jpg?token=signed",expiresAt:Date.now()+120000};
 return {doc,node,source};
}
test("native signed playback clears source and poster when hidden",async()=>{
 const {doc,node,source}=fixture();const statuses=[];const stop=startSignedWebPlayback(node,source,doc,s=>statuses.push(s));
 try{await tick();assert.equal(node.src,source.hlsUrl);assert.deepEqual(statuses,["ready"]);doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));assert.equal(node.src,undefined);assert.equal(node.poster,undefined);}finally{stop();}
});
test("expired grant never loads HLS or a poster",async()=>{
 const {doc,node,source}=fixture(false);source.expiresAt=Date.now()+1000;let loaded=false;const statuses=[];
 const stop=startSignedWebPlayback(node,source,doc,s=>statuses.push(s),async()=>{loaded=true;throw Error("unexpected");});
 try{await tick();assert.equal(loaded,false);assert.equal(node.src,undefined);assert.equal(node.poster,undefined);assert.deepEqual(statuses,["error"]);}finally{stop();}
});
test("late HLS import after cleanup cannot attach playback",async()=>{
 const {doc,node,source}=fixture(false);let resolve,constructed=0;const pending=new Promise(r=>{resolve=r;});
 const stop=startSignedWebPlayback(node,source,doc,()=>{},()=>pending);
 await tick();stop();resolve({default:class{constructor(){constructed++;}static isSupported(){return true;}}});await tick();
 assert.equal(constructed,0);assert.equal(node.poster,undefined);assert.equal(node.src,undefined);
});
test("private MP4 plays without HLS and clears on hide",async()=>{
 const {doc,node,source}=fixture();
 Object.assign(source,{provider:"storage",videoUrl:"https://example.test/signed.mp4"});
 const statuses=[];const stop=startSignedWebPlayback(node,source,doc,s=>statuses.push(s),async()=>{throw Error("HLS must not load");});
 try{await tick();assert.equal(node.src,source.videoUrl);assert.deepEqual(statuses,["ready"]);doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));assert.equal(node.src,undefined);assert.equal(node.poster,undefined);}finally{stop();}
});
