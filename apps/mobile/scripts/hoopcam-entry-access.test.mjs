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
 assert.match(source,/await verifyHoopCamEntry\(supabase,owner,\(\)=>current\(epoch\),undefined,controller\.signal\);\s*if\(!current\(epoch\)\)return "interrupted";[\s\S]*?setOpen\(captureEpoch.current.begin\(\)\)/);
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
 assert.match(gallery,/await new Promise<void>\(done=>requestAnimationFrame\(\(\)=>done\(\)\)\);\s*if\(!alive\.current\|\|closing\.current\|\|AppState\.currentState!=="active"\)return;\s*await onOpenGallery\(\)/);
 assert.match(camera,/state==="background"&&verification&&!audioRequest.current&&!galleryRequest.current/);
});
test("picker results stay tied to their original capture and require review",()=>{
 const source=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.match(source,/cameraEpoch===undefined\|\|captureEpoch.current.matches\(cameraEpoch\)/);
 const photo=source.slice(source.indexOf("async function fromGallery("),source.indexOf("function retainVideo("));
 assert.match(photo,/choosePhoto\(\)[\s\S]*?waitForPhotoForeground\(active\)[\s\S]*?readCurrentOwnerToken\(\)[\s\S]*?retainPhoto\(selected\)/);
 assert.match(photo,/selected&&!retained&&selected.uri!==privatePhoto.current\?\.uri/);
 const video=source.slice(source.indexOf("async function anyFromGallery("),source.indexOf(" const attemptedUpload="));
 assert.match(video,/chooseHoopCamAsset\(\)[\s\S]*?copyGalleryVideoForReview\(source,temporary,video\.size,copyAsync,copyActive,readCurrentOwnerToken\)\|\|!copyActive\(\)\)return;[\s\S]*?retainVideo\(temporary\.uri\)/);
 assert.doesNotMatch(photo+video,/publish|upload|share/i);
});

test("aborting a pending camera entry releases the wait before the remote read completes",async()=>{
 const controller=new AbortController(),a=token(1);
 let release;
 const first=fixture([session(a),session(a)],{getUser:()=>new Promise(resolve=>release=resolve)});
 const pending=verifyHoopCamEntry(first.client,owner,first.isCurrent,8000,controller.signal);
 while(!release)await Promise.resolve();
 controller.abort();
 // This must reject without waiting on the unresolved getUser call.
 await assert.rejects(pending,/interrupted/);
 const next=fixture([session(a),session(a)]);
 await verifyHoopCamEntry(next.client,owner,next.isCurrent);
 release({data:{user:{id:owner}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(first.calls,["session",a]);
 assert.deepEqual(next.calls,["session",a,"session"]);
});
test("an already aborted camera entry does not read credentials",async()=>{
 const controller=new AbortController(),a=token(1),f=fixture([session(a)]);
 controller.abort();
 await assert.rejects(verifyHoopCamEntry(f.client,owner,f.isCurrent,8000,controller.signal),/interrupted/);
 assert.deepEqual(f.calls,[]);
});
test("direct capture keeps its close control on the actual opening screen",()=>{
 const source=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(source,/if\(accessVerified&&!directReady&&open===null/);
 const direct=source.slice(source.indexOf('if(direct)return <View'),source.indexOf("return <ScrollView automaticallyAdjustKeyboardInsets",source.indexOf('if(direct)return <View')));
 assert.match(direct,/backgroundColor:"#090909"/);
 assert.match(direct,/onPress=\{leaveCapture\}[\s\S]*?busy\|\|!directReady\?<View/);
 assert.match(source,/const leaveCapture=\(\)=>\{focused\.current=false;setRouteFocused\(false\);interrupt\(\);/);
 assert.match(source,/function start\(\)[\s\S]*?entryAbort\.current=controller[\s\S]*?entryAbort\.current===controller\)entryAbort\.current=null/);
 assert.match(source,/generation\.current\+\+;entryAbort\.current\?\.abort\(\);uploadAbort\.current\?\.abort\(\)/);
 assert.match(source,/state==="background"\|\|\(state!=="active"&&entryAbort\.current\)/);
});
