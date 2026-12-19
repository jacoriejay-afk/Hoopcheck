import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";
import {test} from "node:test";

const reader=await readFile(new URL("../src/native/privateHoopCamDraft.ts",import.meta.url),"utf8");
const A="00000000-0000-4000-8000-000000000001",B="00000000-0000-4000-8000-000000000002";
const now=Date.now();
const mock=()=>{
 const fileMap=new Map(), dirs=new Set(), queue=[];
 let owner=A, token="session-a", reads=0;
 class Directory{
  constructor(...path){this.path=path.join("/");}
  get exists(){return dirs.has(this.path);}
 }
 class File{
  constructor(dir,name){this.path=dir.path+"/"+name;}
  get row(){return fileMap.get(this.path);}
  get exists(){return !!this.row;}
  get size(){return this.row?.size;}
  get modificationTime(){return this.row?.mtime;}
  text(){reads++;return Promise.resolve(this.row.text);}
  copy(){assert.fail("shelf must not copy or open video");}
 }
 const scope={Directory,File,Paths:{cache:"cache"},Platform:{OS:"ios"},validateHoopCamEdit:x=>x,
  readWithDeadline:f=>f(),supabase:{auth:{getSession:async()=>({data:{session:queue.shift()??{user:{id:owner},access_token:token}}})}}};
 const source=stripTypeScriptTypes(reader.replace(/^import .+;\r?\n/gm,"")).replaceAll("export async function","async function");
 const read=Function("mock",`const {Directory,File,Paths,Platform,validateHoopCamEdit,readWithDeadline,supabase}=mock; ${source}; return readPrivateHoopCamDraftSummary;`)(scope);
 const seed=(account,metadata={},mtime=now)=>{
  const dir="cache/hoopcheck-private-camera-drafts/"+account;dirs.add(dir);
  fileMap.set(dir+"/draft.json",{size:200,mtime,text:JSON.stringify({version:1,owner:account,extension:"mp4",size:12,edit:{caption:"private draft caption"},...metadata})});
  fileMap.set(dir+"/clip.mp4",{size:12});
 };
 return {read,seed,queue,switchTo:id=>{owner=id;token="session-b";},reads:()=>reads};
};

test("real shelf read exposes only measured source duration and actual save time, including after a second mount",async()=>{
 const f=mock();
 f.seed(A,{savedAtMs:now-4000,durationMs:5520});
 for(let i=0;i<2;i++)assert.deepEqual(await f.read(A,()=>true),{savedAtMs:now-4000,durationMs:5520});
});
test("legacy draft uses real file time; no fabricated duration or cross-account read",async()=>{
 const f=mock();
 f.seed(A);
 assert.deepEqual(await f.read(A,()=>true),{savedAtMs:now,durationMs:null});
 await assert.rejects(f.read(B,()=>true),/unavailable/);
 assert.equal(f.reads(),1);
 f.switchTo(B);
 assert.equal(await f.read(B,()=>true),null);
 await assert.rejects(f.read(A,()=>true),/unavailable/);
});
test("same-owner session rotation and ownership mismatch do not return draft metadata",async()=>{
 const f=mock();
 f.seed(A);
 f.queue.push({user:{id:A},access_token:"old"},{user:{id:A},access_token:"new"});
 await assert.rejects(f.read(A,()=>true),/unavailable/);
 f.seed(A,{owner:B});
 await assert.rejects(f.read(A,()=>true),/unavailable/);
});
test("Creator Studio action routes only to the editor and normal HoopCam entry remains direct",async()=>{
 const [shelf,route,capture]=await Promise.all(["../components/CreatorReelDraftShelf.tsx","../app/account/highlight-camera.tsx","../components/PrivateVideoCapture.tsx"].map(path=>readFile(new URL(path,import.meta.url),"utf8")));
 assert.match(shelf,/pathname:"\/account\/highlight-camera",params:\{draft:"1"\}/);
 assert.match(route,/draft==="1" && story===undefined && fromFeed===undefined/);
 assert.match(route,/if\(resumeSavedDraft\)return <PrivateVideoCapture key="saved-draft" purpose="highlight" resumeSavedDraft/);
 assert.match(route,/<PrivateVideoCapture purpose="highlight" direct fromFeed=/);
 assert.match(capture,/current\(generation\.current\)\)return;\s*attemptedDraftResume.current=true;\s*void draftAction\("restore"\)/);
 assert.match(capture,/if\(!valid\(\)\|\|draft.current\)\{discardCameraFile\(restored.uri\);return;\}/);
 assert.doesNotMatch(shelf,/deletePrivateHoopCamDraft|\.uri|publish\(/);
});
