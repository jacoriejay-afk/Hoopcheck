import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {copyGalleryVideoForReview} from "../src/native/galleryVideoCopy.ts";
function fixture(){
 const source={uri:"file:///picker/clip.mov",size:40*1024*1024,exists:true};
 const target={uri:"file:///cache/unique.mov",size:0,exists:false};
 let valid=true,finish;
 const events=[];
 const copy=options=>{events.push(["copy",options]);return new Promise(resolve=>{finish=()=>{target.exists=true;target.size=source.size;resolve();};});};
 const verify=async()=>{events.push(["verify"]);};
 return {source,target,events,copy,verify,active:()=>valid,interrupt:()=>valid=false,finish:()=>finish()};
}
test("gallery copy yields before verification and only admits the verified, complete working file",async()=>{
 const f=fixture();
 const result=copyGalleryVideoForReview(f.source,f.target,f.source.size,f.copy,f.active,f.verify);
 assert.deepEqual(f.events,[["copy",{from:f.source.uri,to:f.target.uri}]]);
 assert.equal(f.target.exists,false);
 f.finish();
 assert.equal(await result,true);
 assert.deepEqual(f.events,[["copy",{from:f.source.uri,to:f.target.uri}],["verify"]]);
});
test("a late native copy after interruption never asks for another auth check or grants adoption",async()=>{
 const f=fixture(),result=copyGalleryVideoForReview(f.source,f.target,f.source.size,f.copy,f.active,f.verify);
 f.interrupt();f.finish();
 assert.equal(await result,false);
 assert.equal(f.events.length,1);
 // The caller still owns this completed temporary, and can now clean it up.
 assert.equal(f.target.exists,true);
});
test("an interruption during fresh account verification prevents adoption",async()=>{
 const f=fixture();let release;
 const checking=()=>new Promise(resolve=>{release=resolve;});
 const result=copyGalleryVideoForReview(f.source,f.target,f.source.size,f.copy,f.active,checking);
 f.finish();await Promise.resolve();assert.equal(typeof release,"function");
 f.interrupt();release();
 assert.equal(await result,false);
});
test("invalid, changed or preexisting inputs never start the copy",async()=>{
 for(const mode of ["oversize","changed","exists","remote","inactive","same","zero"]){
  const f=fixture();let bytes=f.source.size;
  if(mode==="oversize"){bytes=51*1024*1024;f.source.size=bytes;}
  if(mode==="changed")f.source.size--;
  if(mode==="exists")f.target.exists=true;
  if(mode==="remote")f.source.uri="https://example.com/clip.mov";
  if(mode==="inactive")f.interrupt();
  if(mode==="same")f.target.uri=f.source.uri;
  if(mode==="zero"){bytes=0;f.source.size=0;}
  const result=copyGalleryVideoForReview(f.source,f.target,bytes,f.copy,f.active,f.verify);
  if(mode==="inactive")assert.equal(await result,false);else await assert.rejects(result,/Clip changed/);
  assert.deepEqual(f.events,[]);
 }
});
test("partial writes and failed security checks are never admitted",async()=>{
 const f=fixture(),partial=async()=>{f.target.exists=true;f.target.size=f.source.size-1;};
 await assert.rejects(copyGalleryVideoForReview(f.source,f.target,f.source.size,partial,f.active,f.verify),/Clip copy changed/);
 assert.deepEqual(f.events,[]);
 const second=fixture(),proof=async()=>{throw Error("Session changed");};
 const result=copyGalleryVideoForReview(second.source,second.target,second.source.size,second.copy,second.active,proof);
 second.finish();await assert.rejects(result,/Session changed/);
});
test("camera uses the asynchronous SDK copy and keeps its temporary ownership and verified foreground generation",()=>{
 const source=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.match(source,/import \{copyAsync\} from "expo-file-system\/legacy"/);
 const gallery=source.slice(source.indexOf("async function anyFromGallery"),source.indexOf("function accept(epoch"));
 assert.doesNotMatch(gallery,/source\.copy\(|readWithDeadline\(/);
 assert.match(gallery,/const copyEpoch=generation\.current;\s*const copyActive=\(\)=>active\(\)&&current\(copyEpoch\);/);
 assert.match(gallery,/await copyGalleryVideoForReview\(source,temporary,video\.size,copyAsync,copyActive,readCurrentOwnerToken\)\|\|!copyActive\(\)\)return;\s*if\(!retainVideo\(temporary\.uri\)\)/);
 assert.match(gallery,/if\(temporary&&!retained\)discardCameraFile\(temporary\.uri\)/);
 assert.match(gallery,/if\(temporary\.exists\)\{temporary=null;throw Error/);
});
