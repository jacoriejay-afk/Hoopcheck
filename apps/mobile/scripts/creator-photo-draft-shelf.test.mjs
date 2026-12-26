import { ordinaryRawEffects } from "./review-raw-effects-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const A="00000000-0000-4000-8000-000000000001",B="00000000-0000-4000-8000-000000000002";
const now=Date.now();
const draftPath="cache/hoopcheck-private-photo-drafts/"+A;
const fixture=()=>{
 const rows=new Map(),dirs=new Set(),queue=[];
 let owner=A,reads=0,copies=0,changes=0;
 class Directory{constructor(...parts){this.path=parts.join("/");}get exists(){return dirs.has(this.path);}delete(){changes++;dirs.delete(this.path);}}
 class File{constructor(...parts){this.path=parts.map(p=>typeof p==="string"?p:p.path).join("/");}get exists(){return rows.has(this.path);}get size(){return rows.get(this.path)?.size;}get uri(){return this.path;}get modificationTime(){return rows.get(this.path)?.mtime;}text(){reads++;return Promise.resolve(rows.get(this.path).text);}copy(){copies++;throw Error("Unexpected copy");}delete(){changes++;}}
 const scope={Directory,File,Paths:{cache:"cache"},Platform:{OS:"ios"},supabase:{auth:{getSession:async()=>({data:{session:queue.shift()??{user:{id:owner},access_token:"same"}}})}},readWithDeadline:f=>f()};
 const sourceCode=stripTypeScriptTypes(read("../src/native/privateHoopCamPhotoDraft.ts").replace(/^import .+;\r?\n/gm,"")).replaceAll("export async function","async function");
 const fn=Function("scope","raw",`const {guardNativeFileAccess}=raw;const {Directory,File,Paths,Platform,supabase,readWithDeadline}=scope;${sourceCode};return readPrivatePhotoDraftSummary;`)(scope,ordinaryRawEffects);
 const seed=(metadata={},bytes=12,mtime=now)=>{dirs.add(draftPath);rows.set(draftPath+"/draft.json",{size:199,mtime,text:JSON.stringify({owner:A,size:12,width:100,height:100,caption:"Private caption",...metadata})});rows.set(draftPath+"/photo.jpg",{size:bytes});};
 return {fn,seed,queue,switchTo:v=>owner=v,reads:()=>reads,copies:()=>copies,changes:()=>changes};
};
test("saved photo preview reads exact existing local file, no copy or caption exposure",async()=>{
 const f=fixture();f.seed();
 assert.deepEqual(await f.fn(A,()=>true),{uri:draftPath+"/photo.jpg",savedAtMs:now});
 assert.equal(f.copies(),0);assert.equal(f.changes(),0);
 f.switchTo(B);assert.equal(await f.fn(B,()=>true),null);
 await assert.rejects(f.fn(A,()=>true),/unavailable/);
 assert.equal(f.reads(),1);
});
test("wrong owner manifest, wrong bytes, stale route or rotated session expose no file and preserve draft",async()=>{
 const f=fixture();
 f.seed({owner:B});await assert.rejects(f.fn(A,()=>true),/unavailable/);
 f.seed({},13);await assert.rejects(f.fn(A,()=>true),/unavailable/);
 f.seed();f.queue.push({user:{id:A},access_token:"old"},{user:{id:A},access_token:"new"});await assert.rejects(f.fn(A,()=>true),/unavailable/);
 let calls=0;await assert.rejects(f.fn(A,()=>++calls<3),/unavailable/);
 assert.equal(f.copies(),0);assert.equal(f.changes(),0);
 assert.deepEqual(await f.fn(A,()=>true),{uri:draftPath+"/photo.jpg",savedAtMs:now});
});
test("photo tile is owner/focus fenced, no cache, explicit photo-only restore intent",()=>{
 const shelf=read("../components/CreatorReelDraftShelf.tsx");
 assert.match(shelf,/readPrivatePhotoDraftSummary\(owner,current\)/);
 assert.match(shelf,/const \[photoFocusOwner,setPhotoFocusOwner\]=useState<string\|null>\(null\)/);
 assert.match(shelf,/currentScope\.current=scope;setPhotoFocusOwner\(owner\)/);
 assert.match(shelf,/if\(session\?\.user\.id!==owner\)\{scope\.active=false;coversController\.abort\(\);setPhotoFocusOwner\(null\)/);
 assert.match(shelf,/currentScope\.current=null;setPhotoFocusOwner\(null\);setPhoto\(null\);setPhotoStatus\("pending"\)/);
 assert.match(shelf,/return\(\)=>\{scope\.active=false;coversController\.abort\(\);if\(currentScope\.current===scope\)/);
 assert.match(shelf,/photo\?\.owner===owner&&photoFocusOwner===owner/);
 assert.match(shelf,/if\(current\(\)\)\{setPhoto\(summary\?\{owner,\.\.\.summary/);
 assert.match(shelf,/scope\?\.active&&scope\.owner===owner&&!scope\.busy&&onNewDraft\)router\.push\(\{pathname:"\/account\/highlight-camera",params:\{photoDraft:"1"\}\}\)/);
 assert.match(shelf,/source=\{\{uri:savedPhoto\.uri\}\} cachePolicy="none"/);
 assert.match(shelf,/setPhoto\(null\);setPhotoStatus\("pending"\)/);
 assert.doesNotMatch(shelf,/restorePrivatePhotoDraft\(|deletePrivatePhotoDraft\(/);
});
