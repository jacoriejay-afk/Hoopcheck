import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verifyHoopCamEntry} from "../src/native/hoopCamEntryAccess.ts";

const owner="40000000-0000-4000-8000-000000000001";
const other="40000000-0000-4000-8000-000000000002";
const sid="40000000-0000-4000-8000-000000000003";
const otherSid="40000000-0000-4000-8000-000000000004";
function token(revision, session_id=sid, aal="aal2"){return "header."+Buffer.from(JSON.stringify({sub:owner,session_id,aal,exp:Math.floor(Date.now()/1000)+60,revision})).toString("base64url")+".signature";}
const session=(access_token,id=owner)=>({data:{session:{user:{id},access_token}}});
function fixture(sessions,{getUser,defaultActive=true}={}){
 let active=defaultActive;const calls=[];
 return {calls,stop:()=>{active=false;},isCurrent:()=>active,client:{auth:{
  getSession:async()=>{calls.push("session");return sessions.shift();},
  getUser:async accessToken=>{calls.push(accessToken);return getUser?getUser(accessToken):{data:{user:{id:owner}}};},
  refreshSession:async()=>assert.fail("Camera entry must not force a token refresh."),
 }}};
}
test("a stable session opens with one remote identity check",async()=>{
 const a=token(1),f=fixture([session(a),session(a)]);
 await verifyHoopCamEntry(f.client,owner,f.isCurrent);
 assert.deepEqual(f.calls,["session",a,"session"]);
});
test("a renewed token from the same session must itself pass verification",async()=>{
 const a=token(1),b=token(2),f=fixture([session(a),session(b),session(b)]);
 await verifyHoopCamEntry(f.client,owner,f.isCurrent);
 assert.deepEqual(f.calls,["session",a,"session",b,"session"]);
});
test("already expired request may recover only from verified same-session renewal",async()=>{
 const a=token(1),b=token(2),f=fixture([session(a),session(b),session(b)],{getUser:value=>value===a?{error:Error("Expired"),data:{user:null}}:{data:{user:{id:owner}}}});
 await verifyHoopCamEntry(f.client,owner,f.isCurrent);
 assert.deepEqual(f.calls,["session",a,"session",b,"session"]);
});
test("account and same-owner session replacement are rejected",async()=>{
 const a=token(1),b=token(2,otherSid),c=token(3);
 for(const f of [fixture([session(a),session(b)]),fixture([session(a),session(c,other)])])
  await assert.rejects(verifyHoopCamEntry(f.client,owner,f.isCurrent),/changed/);
});
test("verified credentials below required MFA cannot open the camera",async()=>{
 const a=token(1,sid,"aal1"),f=fixture([session(a),session(a)],{getUser:()=>({data:{user:{id:owner,factors:[{id:other,factor_type:"totp",status:"verified"}]}}})});
 await assert.rejects(verifyHoopCamEntry(f.client,owner,f.isCurrent),/Security verification/);
});
test("deadline and route interruption prevent late verification from progressing",async t=>{
 const verifiedAt=Date.now();
 t.mock.method(Date,"now",()=>verifiedAt);
 for(const interrupt of [false,true]){
  let release;const a=token(1);
  const f=fixture([session(a),session(a)],{getUser:()=>new Promise(resolve=>release=resolve)});
  const result=verifyHoopCamEntry(f.client,owner,f.isCurrent,interrupt?1000:15);
  while(!release)await Promise.resolve();
  if(interrupt){f.stop();release({data:{user:{id:owner}}});}
  await assert.rejects(result);
  if(!interrupt)release({data:{user:{id:owner}}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(f.calls,["session",a]);
 }
});
test("HoopCam gates entry on the same mounted owner and keeps publication checks separate",()=>{
 const source=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.match(source,/await verifyHoopCamEntry\(supabase,owner,\(\)=>current\(epoch\)\);\s*if\(!current\(epoch\)\)return "interrupted";[\s\S]*?setOpen\(captureEpoch.current.begin\(\)\)/);
 assert.match(source,/accessVerified&&open!==null\?<HoopCheckCamera/);
 assert.match(source,/if\(!accessVerified\)\{[\s\S]*?if\(direct&&open!==null\)setDirectReady\(false\);\s*interrupt\(\);/);
 assert.match(source,/async function authorizeFeed[\s\S]*brandToken.current/);
});
test("the shutter-side gallery is only offered by normal HoopCam and uses a single active picker",()=>{
 const camera=readFileSync(new URL("../components/HoopCheckCamera.native.tsx",import.meta.url),"utf8");
 assert.match(camera,/const galleryEnabled=!!onOpenGallery&&!verification&&!photoOnly&&!videoOnly/);
 const gallery=camera.slice(camera.indexOf("async function pickFromGallery("),camera.indexOf("function startCombinedVideo("));
 assert.match(gallery,/captureLock\.current\.isLocked\(\)\|\|audioRequest\.current\|\|galleryRequest\.current\|\|closing\.current/);
 assert.match(gallery,/galleryRequest\.current=true;captureLock\.current\.lock\(\)[\s\S]*?await onOpenGallery\(\)[\s\S]*?finally[\s\S]*?galleryRequest\.current=false;captureLock\.current\.unlock\(\)/);
 assert.match(camera,/!galleryPicking&&\(!suspended\|\|keepSuspendedView\)\?<CameraView/);
 assert.match(camera,/name="images-outline"[\s\S]*?void pickFromGallery\(\)/);
 assert.match(camera,/await onOpenGallery\(\)/);
 assert.match(camera,/state==="background"&&verification&&!audioRequest.current&&!galleryRequest.current/);
});
test("picker results stay tied to their original capture and require review",()=>{
 const source=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.match(source,/cameraEpoch===undefined\|\|captureEpoch.current.matches\(cameraEpoch\)/);
 const photo=source.slice(source.indexOf("async function fromGallery("),source.indexOf("function retainVideo("));
 assert.match(photo,/choosePhoto\(\)[\s\S]*?waitForPhotoForeground\(active\)[\s\S]*?readCurrentOwnerToken\(\)[\s\S]*?retainPhoto\(selected\)/);
 assert.match(photo,/selected&&!retained&&selected.uri!==privatePhoto.current\?\.uri/);
 const video=source.slice(source.indexOf("async function anyFromGallery("),source.indexOf("function accept("));
 assert.match(video,/chooseHoopCamAsset\(\)[\s\S]*?copyGalleryVideoForReview\(source,temporary,video\.size,copyAsync,copyActive,readCurrentOwnerToken\)\|\|!copyActive\(\)\)return;[\s\S]*?retainVideo\(temporary\.uri\)/);
 assert.doesNotMatch(photo+video,/publish|upload|share/i);
});
