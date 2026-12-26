import { ordinaryRawEffects } from "./review-raw-effects-fixture.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";
import {test} from "node:test";

const reader=await readFile(new URL("../src/native/privateHoopCamDraft.ts",import.meta.url),"utf8");
const A="00000000-0000-4000-8000-000000000001",B="00000000-0000-4000-8000-000000000002";
const now=Date.now();
const mock=()=>{
 const fileMap=new Map(), dirs=new Set(), queue=[];
 let owner=A, token="session-a", reads=0, copies=0, seq=0;
 const pathOf=x=>typeof x==="string"?x:x.path;
 class Directory{
  constructor(...path){this.path=path.map(pathOf).join("/");}
  get exists(){return dirs.has(this.path);}
  get name(){return this.path.split("/").at(-1);}
  create(){const parts=this.path.split("/");for(let i=1;i<=parts.length;i++)dirs.add(parts.slice(0,i).join("/"));}
  list(){return [...dirs].filter(x=>x.startsWith(this.path+"/")&&!x.slice(this.path.length+1).includes("/")).map(x=>new Directory(x));}
  delete(){for(let x of [...fileMap.keys()])if(x.startsWith(this.path+"/"))fileMap.delete(x);for(let x of [...dirs])if(x===this.path||x.startsWith(this.path+"/"))dirs.delete(x);}
 }
 class File{
  constructor(...path){this.path=path.map(pathOf).join("/");}
  get uri(){return this.path;}
  get row(){return fileMap.get(this.path);}
  get exists(){return !!this.row;}
  get size(){return this.row?.size;}
  get modificationTime(){return this.row?.mtime;}
  text(){reads++;return Promise.resolve(this.row.text);}
  create(){fileMap.set(this.path,{size:0});}
  write(text){fileMap.set(this.path,{size:text.length,text,mtime:now});}
  delete(){fileMap.delete(this.path);}
  copy(target){copies++;assert.ok(this.exists);fileMap.set(target.path,{...this.row});}
 }
 const scope={Directory,File,Paths:{cache:"cache"},Platform:{OS:"ios"},validateHoopCamEdit:x=>x,
  randomUUID:()=>`10000000-0000-4000-8000-${String(++seq).padStart(12,"0")}`,
  prepareCameraVideo:uri=>({uri,type:"video/mp4",size:fileMap.get(uri)?.size}),
  discardCameraFile:uri=>fileMap.delete(uri),
  readWithDeadline:f=>f(),supabase:{auth:{getSession:async()=>({data:{session:queue.shift()??{user:{id:owner},access_token:token}}})}}};
 const source=stripTypeScriptTypes(reader.replace(/^import .+;\r?\n/gm,"")).replaceAll("export async function","async function").replaceAll("export function","function");
 const api=Function("mock","raw",`const {guardNativeFileAccess}=raw; const {Directory,File,Paths,Platform,validateHoopCamEdit,randomUUID,prepareCameraVideo,discardCameraFile,readWithDeadline,supabase}=mock; ${source}; return {read:readPrivateHoopCamDraftSummary,list:readPrivateHoopCamDraftSummaries,save:savePrivateHoopCamDraft,restore:restorePrivateHoopCamDraft,remove:deletePrivateHoopCamDraft};`)(scope,ordinaryRawEffects);
 const seed=(account,metadata={},mtime=now)=>{
  const dir=new Directory("cache/hoopcheck-private-camera-drafts/"+account);dir.create();
  fileMap.set(dir.path+"/draft.json",{size:200,mtime,text:JSON.stringify({version:1,owner:account,extension:"mp4",size:12,edit:{caption:"private draft caption"},...metadata})});
  fileMap.set(dir.path+"/clip.mp4",{size:12});
 };
 fileMap.set("source.mp4",{size:12});
 return {...api,seed,queue,seedResumeCollision:()=>{const path="cache/hoopcam-resume-10000000-0000-4000-8000-"+String(seq+1).padStart(12,"0")+".mp4";fileMap.set(path,{size:31});return ()=>fileMap.get(path)?.size;},switchTo:id=>{owner=id;token="session-b";},reads:()=>reads,copies:()=>copies};
};
test("real shelf read exposes only measured source duration and actual save time, including after a second mount",async()=>{
 const f=mock();f.seed(A,{savedAtMs:now-4000,durationMs:5520});
 for(let i=0;i<2;i++)assert.deepEqual(await f.read(A,()=>true),{savedAtMs:now-4000,durationMs:5520});
 assert.equal(f.copies(),0);
});
test("legacy draft uses real file time; no fabricated duration or cross-account read",async()=>{
 const f=mock();f.seed(A);
 assert.deepEqual(await f.read(A,()=>true),{savedAtMs:now,durationMs:null});
 await assert.rejects(f.read(B,()=>true),/unavailable/);
 assert.equal(f.reads(),1);
 f.switchTo(B);assert.equal(await f.read(B,()=>true),null);
 await assert.rejects(f.read(A,()=>true),/unavailable/);
});
test("same-owner session rotation and ownership mismatch do not return draft metadata",async()=>{
 const f=mock();f.seed(A);
 f.queue.push({user:{id:A},access_token:"old"},{user:{id:A},access_token:"new"});
 await assert.rejects(f.read(A,()=>true),/unavailable/);
 f.seed(A,{owner:B});await assert.rejects(f.read(A,()=>true),/unavailable/);
});
test("five bounded video drafts include legacy; selected restore and delete never target another draft",async()=>{
 const f=mock();f.seed(A,{savedAtMs:now-20000});
 const ids=[];
 for(let i=0;i<4;i++)ids.push(await f.save(A,"source.mp4",{caption:"clip "+i},()=>true,1000+i));
 await assert.rejects(f.save(A,"source.mp4",{},()=>true),/Five/);
 const list=await f.list(A,()=>true);assert.equal(list.length,5);assert.equal(list.at(-1).id,"legacy");
 assert.deepEqual(Object.keys(list[0]).sort(),["durationMs","id","savedAtMs"]);
 const clip=await f.restore(A,()=>true,ids[1]);assert.equal(clip.edit.caption,"clip 1");
 assert.equal(await f.restore(A,()=>true,"10000000-0000-4000-8000-999999999999"),null);
 await assert.rejects(f.restore(A,()=>true,"../legacy"),/unavailable/);
 await assert.rejects(f.remove(A,()=>true),/Choose/);
 await f.remove(A,()=>true,"legacy");assert.equal((await f.list(A,()=>true)).length,4);
 await f.remove(A,()=>true,ids[1]);assert.equal((await f.list(A,()=>true)).length,3);
 assert.equal(await f.restore(A,()=>true,ids[1]),null);
 f.switchTo(B);assert.deepEqual(await f.list(B,()=>true),[]);
 await assert.rejects(f.remove(A,()=>true,ids[0]),/unavailable/);
});
test("HoopCam video post captions round-trip separately from rendered overlay and stay off the shelf",async()=>{
 const f=mock(),caption=" \n"+"🏀".repeat(998)+"  ",edit={preset:"gameday",caption:"GAME DAY"};
 assert.equal(caption.length,2000);
 const id=await f.save(A,"source.mp4",edit,()=>true,2000,caption);
 const list=await f.list(A,()=>true);
 assert.deepEqual(Object.keys(list[0]).sort(),["durationMs","id","savedAtMs"]);
 const restored=await f.restore(A,()=>true,id);
 assert.deepEqual(restored.edit,edit);
 assert.equal(restored.publishCaption,caption);
 const copy=await f.save(A,restored.uri,restored.edit,()=>true,2000,restored.publishCaption);
 assert.equal((await f.restore(A,()=>true,copy)).publishCaption,caption);
 f.switchTo(B);
 assert.deepEqual(await f.list(B,()=>true),[]);
 await assert.rejects(f.restore(A,()=>true,id),/unavailable/);
});
test("legacy and explicitly cleared post captions restore empty without borrowing the overlay",async()=>{
 const f=mock();f.seed(A);
 const legacy=await f.restore(A,()=>true,"legacy");
 assert.equal(legacy.edit.caption,"private draft caption");
 assert.equal(legacy.publishCaption,"");
 const id=await f.save(A,"source.mp4",{caption:"Visible overlay"},()=>true,5000,"");
 const restored=await f.restore(A,()=>true,id);
 assert.equal(restored.edit.caption,"Visible overlay");
 assert.equal(restored.publishCaption,"");
 f.seed(A,{publishCaption:""});
 assert.equal((await f.restore(A,()=>true,"legacy")).publishCaption,"");
});
test("oversized or malformed video post captions fail closed, never truncate, restore, or replace a valid draft",async()=>{
 const f=mock();f.seed(A,{publishCaption:"private before"});
 for(const invalid of ["x".repeat(2001),null,{},7]){
  await assert.rejects(f.save(A,"source.mp4",{caption:"overlay"},()=>true,1000,invalid),/unavailable/);
 }
 assert.equal((await f.list(A,()=>true)).length,1);
 assert.equal((await f.restore(A,()=>true,"legacy")).publishCaption,"private before");
 for(const invalid of ["x".repeat(2001),null,{}]){
  f.seed(A,{publishCaption:invalid});
  await assert.rejects(f.restore(A,()=>true,"legacy"),/unavailable/);
  assert.equal((await f.list(A,()=>true))[0].unavailable,true);
 }
});
test("the saved caption cannot cross a wrong manifest owner or a session change during restoration",async()=>{
 const f=mock();f.seed(A,{owner:B,publishCaption:"not for this owner"});
 await assert.rejects(f.restore(A,()=>true,"legacy"),/unavailable/);
 assert.equal(f.copies(),0);
 f.seed(A,{publishCaption:"owner only"});
 f.queue.push({user:{id:A},access_token:"old"},{user:{id:A},access_token:"old"},{user:{id:A},access_token:"new"});
 await assert.rejects(f.restore(A,()=>true,"legacy"),/unavailable/);
 assert.equal((await f.restore(A,()=>true,"legacy")).publishCaption,"owner only");
});
test("a damaged legacy item cannot expose its metadata or block another valid clip",async()=>{
 const f=mock();f.seed(A,{owner:B,savedAtMs:now,durationMs:8888});
 const id=await f.save(A,"source.mp4",{caption:"valid"},()=>true,1000);
 const list=await f.list(A,()=>true);
 assert.deepEqual(list.find(x=>x.id==="legacy"),{id:"legacy",savedAtMs:null,durationMs:null,unavailable:true});
 assert.equal((await f.restore(A,()=>true,id)).edit.caption,"valid");
 await assert.rejects(f.restore(A,()=>true,"legacy"),/unavailable/);
 await f.remove(A,()=>true,"legacy");
 assert.equal((await f.list(A,()=>true)).length,1);
});
test("session rotation during write rolls back only the new clip; during delete leaves original intact",async()=>{
 const f=mock();f.seed(A);
 f.queue.push({user:{id:A},access_token:"old"},{user:{id:A},access_token:"old"},{user:{id:A},access_token:"new"});
 await assert.rejects(f.save(A,"source.mp4",{caption:"new"},()=>true),/unavailable/);
 assert.deepEqual((await f.list(A,()=>true)).map(x=>x.id),["legacy"]);
 f.queue.push({user:{id:A},access_token:"old"},{user:{id:A},access_token:"new"});
 await assert.rejects(f.remove(A,()=>true,"legacy"),/unavailable/);
 assert.equal((await f.list(A,()=>true)).length,1);
});
test("Creator Studio routes exact draft selection to the editor; deletion needs a confirmation and named draft",async()=>{
 const [shelf,route,capture]=await Promise.all(["../components/CreatorReelDraftShelf.tsx","../app/account/highlight-camera.tsx","../components/PrivateVideoCapture.tsx"].map(path=>readFile(new URL(path,import.meta.url),"utf8")));
 assert.match(shelf,/pathname:"\/account\/highlight-camera",params:\{draft:"1",draftId:draft.id,reelDraft:"1"\}/);
 assert.match(route,/draft==="1" && story===undefined && fromFeed===undefined/);
 assert.match(route,/isPrivateHoopCamDraftId\(draftId\)\?draftId:"invalid"/);
 assert.match(route,/<PrivateVideoCapture purpose="highlight" direct reelDraft=.*fromFeed=/);
 assert.match(capture,/current\(generation.current\)\)return;\s*attemptedDraftResume.current=true;\s*void draftAction\("restore"\)/);
 assert.match(capture,/if\(!valid\(\)\|\|draft.current\)\{discardCameraFile\(restored.uri\);return;\}/);
 assert.match(capture,/restorePrivateHoopCamDraft\(owner,valid,selectedDraftId\)/);
 assert.match(shelf,/const copy=\(key:Parameters<typeof creatorMixedText>\[1\]\)=>creatorMixedText\(language,key\)/);
 assert.match(shelf,/Alert\.alert\(copy\("deleteDraftTitle"\),copy\("deleteDraftBody"\),\[/);
 assert.match(shelf,/\{text:nativeFeatureText\(language,"Cancel"\),style:"cancel"\}/);
 assert.match(shelf,/\{text:nativeFeatureText\(language,"Delete"\),style:"destructive",onPress:\(\)=>\{[\s\S]*?if\(!current\(\)\|\|scope\.busy\)return;[\s\S]*?deletePrivateHoopCamDraft\(owner,current,id\)/);
 assert.match(shelf,/deletePrivateHoopCamDraft\(owner,current,id\)/);
 // Only the separately owner-fenced local photo thumbnail may use a file URI; video URIs remain inaccessible.
 assert.doesNotMatch(shelf.replace('source={{uri:savedPhoto.uri}} cachePolicy="none"',""),/\.uri|publish\(/);
});

test("restore collision never deletes a pre-existing working clip or changes the saved draft",async()=>{
 const f=mock();f.seed(A);
 const existing=f.seedResumeCollision();
 await assert.rejects(f.restore(A,()=>true,"legacy"),/unavailable/);
 assert.equal(existing(),31);
 assert.equal(f.copies(),0);
 assert.equal((await f.list(A,()=>true))[0].id,"legacy");
 assert.equal((await f.restore(A,()=>true,"legacy")).edit.caption,"private draft caption");
});
