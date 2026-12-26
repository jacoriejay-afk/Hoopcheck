import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {readCreatorDraftThumbnail} from "../src/native/creatorDraftThumbnail.ts";
import {createHoopCamPreviewLifetime} from "../src/native/hoopCamPreviewLifetime.ts";

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
function fixture({initial=true,replaceGate,thumbnailGate,failReplace=false}={}){
 const lifetime=createHoopCamPreviewLifetime(),controller=new AbortController(),listeners=new Set(),events=[];
 let active=initial,current=true,players=0;
 const scope={lifetime,signal:controller.signal,current:()=>current,isForeground:()=>active,
  subscribe(notify){listeners.add(notify);return()=>listeners.delete(notify);},
  createPlayer(){
   const id=++players;events.push("create-"+id);
   return {
    async replaceAsync(uri){events.push("replace-"+id+"-"+uri);if(failReplace)throw Error("native load failed");if(id===1&&replaceGate)await replaceGate.promise;},
    async generateThumbnailsAsync(time,options){assert.equal(time,0);assert.deepEqual(options,{maxWidth:220,maxHeight:300});events.push("generate-"+id);if(id===1&&thumbnailGate)await thumbnailGate.promise;return ["cover-"+id];},
    release(){events.push("release-"+id);},
   };
  },
 };
 return {scope,events,listeners,controller,change(value){active=value;for(const cb of [...listeners])cb();},leave(){current=false;controller.abort();}};
}

test("inactive shelf waits without opening a decoder, then generates one cover in foreground",async()=>{
 const f=fixture({initial:false}),work=readCreatorDraftThumbnail("clip",f.scope);
 await tick();assert.deepEqual(f.events,[]);
 f.change(true);assert.equal(await work,"cover-1");
 assert.deepEqual(f.events,["create-1","replace-1-clip","generate-1","release-1"]);
 assert.equal(f.listeners.size,0);
});
test("leaving while waiting cancels the thumbnail without a decoder",async()=>{
 const f=fixture({initial:false}),work=readCreatorDraftThumbnail("clip",f.scope);
 await tick();f.leave();f.change(true);assert.equal(await work,null);
 assert.deepEqual(f.events,[]);assert.equal(f.listeners.size,0);
});
test("a cover waits for the same editor decoder lease and cannot open after its shelf leaves",async()=>{
 const f=fixture();
 const editor=f.scope.lifetime.run("editor",async detached=>{f.events.push("editor-start");await detached;f.events.push("editor-release");});
 const work=readCreatorDraftThumbnail("clip",f.scope);
 await tick();assert.deepEqual(f.events,["editor-start"]);
 f.leave();editor.detach();await editor.result;assert.equal(await work,null);
 assert.deepEqual(f.events,["editor-start","editor-release"]);
});
test("background during native loading releases after it settles and defers decoding until active",async()=>{
 const replaceGate=deferred(),f=fixture({replaceGate}),work=readCreatorDraftThumbnail("clip",f.scope);
 await tick();assert.deepEqual(f.events,["create-1","replace-1-clip"]);
 f.change(false);replaceGate.resolve();await tick();assert.deepEqual(f.events,["create-1","replace-1-clip","release-1"]);
 f.change(true);assert.equal(await work,"cover-2");
 assert.deepEqual(f.events,["create-1","replace-1-clip","release-1","create-2","replace-2-clip","generate-2","release-2"]);
 assert.equal(f.listeners.size,0);
});
test("suspension during an already-started generation releases before awaiting resume and does not recreate player",async()=>{
 const thumbnailGate=deferred(),f=fixture({thumbnailGate});let finished=false;
 const work=readCreatorDraftThumbnail("clip",f.scope).then(value=>{finished=true;return value;});
 await tick();assert.deepEqual(f.events,["create-1","replace-1-clip","generate-1"]);
 f.change(false);thumbnailGate.resolve();await tick();assert.deepEqual(f.events,["create-1","replace-1-clip","generate-1","release-1"]);assert.equal(finished,false);
 f.change(true);assert.equal(await work,"cover-1");assert.equal(f.listeners.size,0);
});
test("route or owner departure during generation suppresses the result and releases only after native work settles",async()=>{
 const thumbnailGate=deferred(),f=fixture({thumbnailGate}),work=readCreatorDraftThumbnail("clip",f.scope);
 await tick();f.leave();
 const editor=f.scope.lifetime.run("editor",async()=>{f.events.push("editor-start");});
 await tick();assert.deepEqual(f.events,["create-1","replace-1-clip","generate-1"]);
 thumbnailGate.resolve();assert.equal(await work,null);await editor.result;
 assert.deepEqual(f.events,["create-1","replace-1-clip","generate-1","release-1","editor-start"]);
});
test("failed native loading releases the isolated player and does not poison later decoder leases",async()=>{
 const f=fixture({failReplace:true});
 await assert.rejects(readCreatorDraftThumbnail("clip",f.scope),/native load failed/);
 assert.deepEqual(f.events,["create-1","replace-1-clip","release-1"]);
 await f.scope.lifetime.run("editor",async()=>{f.events.push("editor-start");}).result;
 assert.equal(f.events.at(-1),"editor-start");
});
test("Creator Studio thumbnail work is still guarded by the exact local owner and foreground scope",()=>{
 const shelf=readFileSync(new URL("../components/CreatorReelDraftShelf.tsx",import.meta.url),"utf8");
 const helper=readFileSync(new URL("../src/native/creatorDraftThumbnail.ts",import.meta.url),"utf8");
 assert.match(shelf,/withPrivateHoopCamDraftClip\(owner,draft.id,current,uri=>readCreatorDraftThumbnail\(uri,/);
 assert.match(shelf,/current,signal:coversController.signal,isForeground:\(\)=>AppState.currentState==="active"/);
 assert.match(shelf,/session\?\.user.id!==owner\)\{scope.active=false;coversController.abort\(\)/);
 assert.match(shelf,/return\(\)=>\{scope.active=false;coversController.abort\(\)/);
 assert.match(helper,/const lifetime=scope.lifetime\?\?hoopCamPreviewLifetime/);
 assert.match(helper,/await player.replaceAsync\(uri\);[\s\S]*?await player.generateThumbnailsAsync/);
 assert.match(shelf,/if\(current\(\)&&thumbnail\)setCovers/);
});
