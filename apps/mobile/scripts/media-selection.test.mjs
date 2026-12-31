import { rawEffectsFor, isRawEffectModule } from "./review-raw-effects-fixture.mjs";
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { readWithDeadline } from '../src/native/readDeadline.ts';
import { createNativeRuntimeLatch } from '../src/lib/runtimeEnvironmentCore.ts';
import {createPinnedFixtureLatch} from './review-runtime-pinned-fixture.mjs';
import { requireNativeCapability } from '../src/lib/reviewCapabilityBoundary.ts';
function native(overrides={}) {
 const calls=[];let fileSize=500,permission={granted:true},saveIndex=0;
 const image={uri:'file:///private/image.jpg',width:4000,height:3000};
 const stubs={
  'react-native':{Platform:{OS:'ios'}},
  'expo-image-picker':{VideoExportPreset:{MediumQuality:2,HighestQuality:3},launchImageLibraryAsync:async options=>{calls.push(['picker',options]);return {canceled:false,assets:[image]};},requestMediaLibraryPermissionsAsync:async()=>permission},
  'expo-image-manipulator':{SaveFormat:{JPEG:'jpeg'},ImageManipulator:{manipulate:()=>({rotate:value=>calls.push(['rotate',value]),crop:value=>calls.push(['crop',value]),resize:value=>calls.push(['resize',value]),release:()=>calls.push(['release-context']),renderAsync:async()=>({saveAsync:async options=>{calls.push(['save',options]);return {...image,uri:"file:///private/generated-"+(++saveIndex)+".jpg",width:720,height:720};},release:()=>calls.push(['release-image'])})})}},
  'expo-file-system':{File:class{constructor(uri){this.uri=uri;}get size(){return fileSize;}get exists(){return true;}delete(){calls.push(['delete',this.uri]);}}},
  'expo/fetch':{fetch:async()=>{throw Error('Unexpected upload');}},
  './readDeadline':{readWithDeadline},
  '../lib/runtimeEnvironment.ts':{nativeEnvironment:()=>createNativeRuntimeLatch({}).read()},
  '../lib/reviewCapabilityBoundary':{requireNativeCapability},...overrides,
 };
 const code=ts.transpileModule(readFileSync(new URL('../src/native/mediaSelection.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const exports={};
 new Function('require','exports',code)(id=>{if(isRawEffectModule(id))return rawEffectsFor(stubs['../lib/runtimeEnvironment.ts'].nativeEnvironment());assert.ok(id in stubs,id);return stubs[id];},exports);
 return {api:exports,calls,image,setSize:value=>fileSize=value,setPermission:value=>permission=value};
}

test('avatar preparation crops centrally, resizes to 720 and emits JPEG without EXIF/base64',async()=>{
 const f=native();const result=await f.api.choosePhoto(true);
 assert.deepEqual(f.calls.find(c=>c[0]==='crop')[1],{originX:500,originY:0,width:3000,height:3000});assert.deepEqual(f.calls.find(c=>c[0]==='resize')[1],{width:720});
 const options=f.calls.find(c=>c[0]==='picker')[1];assert.deepEqual(options.mediaTypes,['images']);assert.equal(options.exif,false);assert.equal(options.base64,false);assert.equal(result.type,'image/jpeg');assert.equal(result.size,500);
 assert.ok(f.calls.some(c=>c[0]==='release-context'));assert.ok(f.calls.some(c=>c[0]==='release-image'));
});
test('oversized or remote images fail before decoding and rotations resize the resulting orientation',async()=>{
 const f=native();await assert.rejects(f.api.preparePhoto({...f.image,uri:'https://evil.test/image.jpg'}));await assert.rejects(f.api.preparePhoto({...f.image,width:10000,height:10000}));assert.equal(f.calls.length,0);
 await f.api.preparePhoto(f.image,false,true);assert.deepEqual(f.calls.find(c=>c[0]==='rotate'),['rotate',90]);assert.deepEqual(f.calls.find(c=>c[0]==='resize')[1],{height:1920});
});
test('failed compression is bounded and releases native references',async()=>{
 const f=native();f.setSize(800000);await assert.rejects(f.api.preparePhoto(f.image),/smaller/);assert.equal(f.calls.filter(c=>c[0]==='save').length,3);assert.ok(f.calls.some(c=>c[0]==='release-image'));assert.ok(f.calls.some(c=>c[0]==='release-context'));assert.deepEqual(f.calls.filter(c=>c[0]==='delete').map(c=>c[1]),['file:///private/generated-1.jpg','file:///private/generated-2.jpg','file:///private/generated-3.jpg']);assert.ok(!f.calls.some(c=>c[0]==='delete'&&c[1]===f.image.uri));
});
test('library denial never opens a video picker; limited access and cancellation are supported',async()=>{
 let picked=0;
 const picker={VideoExportPreset:{MediumQuality:2,HighestQuality:3},requestMediaLibraryPermissionsAsync:async()=>({granted:false,accessPrivileges:'none'}),launchImageLibraryAsync:async()=>{picked++;return {canceled:true,assets:null};}};
 const denied=native({'expo-image-picker':picker});await assert.rejects(denied.api.chooseVideo(),denied.api.MediaPermissionError);assert.equal(picked,0);
 picker.requestMediaLibraryPermissionsAsync=async()=>({granted:false,accessPrivileges:'limited'});assert.equal(await denied.api.chooseVideo(),null);assert.equal(picked,1);
});
test('photo upload uses an existing local URI descriptor and refuses changed files',async()=>{
 const f=native();const photo={...f.image,type:'image/jpeg',name:'photo.jpg',size:500};assert.deepEqual(await f.api.photoBody(photo),{uri:photo.uri,name:photo.name,type:photo.type});f.setSize(600);await assert.rejects(f.api.photoBody(photo),/choose it again/);
});
test('native video upload uses a bounded Expo File, blocks redirects and reports only observed completion',async()=>{
 const video={uri:'file:///private/video.mov',size:500,type:'video/quicktime',name:'video.mov'};
 const url='https://storage.test/upload?token=fixture';
 const controller=new AbortController();let calls=0;const progress=[];
 const f=native({'expo/fetch':{fetch:async(target,options)=>{
  calls++;assert.equal(target,url);assert.equal(options.method,'PUT');assert.equal(options.body.uri,video.uri);
  assert.equal(options.body.size,500);assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
  assert.equal(options.signal,controller.signal);assert.equal(options.headers['Content-Type'],video.type);
  return {status:200,url,redirected:false};
 }}});
 assert.deepEqual(await f.api.uploadVideoFile(url,{'Content-Type':video.type},video,controller.signal,n=>progress.push(n)),{status:200});
 assert.deepEqual(progress,[0,1]);assert.equal(calls,1);
 for(const bad of [{...video,size:51*1024*1024},{...video,size:501},{...video,type:'text/html'}])await assert.rejects(f.api.uploadVideoFile(url,{},bad,controller.signal));
 await assert.rejects(f.api.uploadVideoFile('http://storage.test/upload',{},video,controller.signal));
 controller.abort();await assert.rejects(f.api.uploadVideoFile(url,{},video,controller.signal),/cancelled/);assert.equal(calls,1);
});
test('native video upload rejects changed-origin, redirected and cancelled results without claiming completion',async()=>{
 const video={uri:'file:///private/video.mov',size:500,type:'video/quicktime',name:'video.mov'};
 const url='https://storage.test/upload?token=fixture';
 for(const mode of ['redirect','mismatch','cancel','non-success']){
  const controller=new AbortController(),progress=[];let calls=0;
  const f=native({'expo/fetch':{fetch:async()=>{
   calls++;if(mode==='cancel'){controller.abort();throw Error('aborted');}
   return {status:mode==='non-success'?503:200,url:mode==='mismatch'?url+'&changed=1':url,redirected:mode==='redirect'};
  }}});
  const result=f.api.uploadVideoFile(url,{},video,controller.signal,n=>progress.push(n));
  if(mode==='non-success')assert.deepEqual(await result,{status:503});else await assert.rejects(result);
  assert.deepEqual(progress,[0]);assert.equal(calls,1);
 }
});

test('camera permission denial and cancellation never select or publish media',async()=>{
 let calls=0;const picker={requestCameraPermissionsAsync:async()=>({granted:false}),launchCameraAsync:async()=>{calls++;return {canceled:true,assets:null};},UIImagePickerControllerQualityType:{Medium:1,High:0}};
 const f=native({'expo-image-picker':picker});await assert.rejects(f.api.capturePhoto(),f.api.MediaPermissionError);assert.equal(calls,0);
 picker.requestCameraPermissionsAsync=async()=>({granted:true});
 assert.equal(await f.api.capturePhoto(),null);assert.equal(await f.api.captureVideo(),null);assert.equal(calls,2);
});
test('capture photo uses bounded JPEG preparation and video validates duration, size and local URI',async()=>{
 let options,asset={uri:'file:///private/camera.jpg',width:4000,height:3000};
 const f=native({'expo-image-picker':{requestCameraPermissionsAsync:async()=>({granted:true}),launchCameraAsync:async value=>{options=value;return {canceled:false,assets:[asset]};},UIImagePickerControllerQualityType:{Medium:1,High:0}}});
 const photo=await f.api.capturePhoto();assert.equal(photo.type,'image/jpeg');assert.deepEqual(options.mediaTypes,['images']);assert.equal(options.exif,false);assert.equal(options.base64,false);
 asset={uri:'file:///private/camera.mov',mimeType:'video/quicktime',duration:45000};
 const video=await f.api.captureVideo();assert.equal(video.type,'video/quicktime');assert.equal(options.videoMaxDuration,60);
 asset={...asset,duration:61000};await assert.rejects(f.api.captureVideo(),/60 seconds/);
 asset={...asset,duration:3000,uri:'https://evil.test/camera.mov'};await assert.rejects(f.api.captureVideo(),/device library/);
 asset={...asset,uri:'file:///private/camera.mov'};f.setSize(51*1024*1024);await assert.rejects(f.api.captureVideo(),/50 MB/);
});
test('web capture never requests native permissions',async()=>{
 const f=native({'react-native':{Platform:{OS:'web'}},'expo-image-picker':{}});
 await assert.rejects(f.api.capturePhoto(),/HoopCheck app/);await assert.rejects(f.api.captureVideo(),/HoopCheck app/);
});

test('explicit front and rear camera choices are forwarded only to user-triggered native capture',async()=>{
 let options;let asset={uri:'file:///private/camera.jpg',width:4000,height:3000};
 const f=native({'expo-image-picker':{CameraType:{front:'front',back:'back'},requestCameraPermissionsAsync:async()=>({granted:true}),launchCameraAsync:async value=>{options=value;return {canceled:false,assets:[asset]};},UIImagePickerControllerQualityType:{Medium:1,High:0}}});
 await f.api.capturePhoto('front');assert.equal(options.cameraType,'front');assert.deepEqual(options.mediaTypes,['images']);
 asset={uri:'file:///private/camera.mov',mimeType:'video/quicktime',duration:3000};
 await f.api.captureVideo('back');assert.equal(options.cameraType,'back');assert.equal(options.videoMaxDuration,60);
});
test('HoopFeed capture has explicit retake and preview without enabling Reel publication',()=>{
 const composer=readFileSync(new URL('../components/MediaPostComposer.tsx',import.meta.url),'utf8');
 assert.match(composer,/capturePhoto\(facing\)/);
 assert.match(composer,/captureVideo\(facing\)/);
 assert.match(composer,/choose\("photo", undefined, true, index\)/);
 assert.match(composer,/uri=\{video\.uri\} enabled=\{false\} loop=\{false\}/);
 assert.match(composer,/Post to HoopFeed/);
 assert.doesNotMatch(composer,/HOOPREELS_CREATE_ENABLED\s*=/);
});

test('center crop presets retain bounds and native crop occurs before resize',async()=>{
 const f=native();
 assert.deepEqual(f.api.centerCrop(4000,3000,'square'),{originX:500,originY:0,width:3000,height:3000});
 assert.deepEqual(f.api.centerCrop(4000,3000,'portrait'),{originX:800,originY:0,width:2400,height:3000});
 assert.deepEqual(f.api.centerCrop(3000,4000,'landscape'),{originX:0,originY:875,width:3000,height:2250});
 assert.deepEqual(f.api.centerCrop(1,1,'portrait'),{originX:0,originY:0,width:1,height:1});
 assert.throws(()=>f.api.centerCrop(0,30,'square'),/dimensions/);
 await f.api.preparePhoto(f.image,false,false,'portrait');
 assert.deepEqual(f.calls.find(c=>c[0]==='crop')[1],{originX:800,originY:0,width:2400,height:3000});
 assert.deepEqual(f.calls.find(c=>c[0]==='resize')[1],{height:1920});
 assert.ok(f.calls.findIndex(c=>c[0]==='crop') < f.calls.findIndex(c=>c[0]==='resize'));
});
test('photo order swaps are immutable and bounded',()=>{
 const f=native();const photos=['a','b','c'];
 assert.deepEqual(f.api.movePhoto(photos,1,-1),['b','a','c']);
 assert.deepEqual(f.api.movePhoto(photos,1,1),['a','c','b']);
 assert.deepEqual(photos,['a','b','c']);
 assert.equal(f.api.movePhoto(photos,0,-1),photos);
 assert.equal(f.api.movePhoto(photos,2,1),photos);
 assert.equal(f.api.movePhoto(photos,-1,1),photos);
});

test('feed photos preserve aspect ratio, avoid upscaling, and request higher JPEG quality',async()=>{
 const f=native();await f.api.choosePhoto(false);
 const options=f.calls.find(c=>c[0]==='picker')[1];
 assert.equal(options.allowsEditing,false);assert.equal(options.aspect,undefined);
 assert.deepEqual(f.calls.find(c=>c[0]==='resize')[1],{width:1920});
 assert.equal(f.calls.find(c=>c[0]==='save')[1].compress,0.92);
 assert.equal(f.calls.some(c=>c[0]==='crop'),false);
 const small=native();await small.api.preparePhoto({uri:'file:///private/small.jpg',width:640,height:480});
 assert.equal(small.calls.some(c=>c[0]==='resize'),false);
});
test('video selection and capture request highest supported quality without removing upload bounds',async()=>{
 let options;
 const asset={uri:'file:///private/video.mov',mimeType:'video/quicktime',duration:3000};
 const f=native({'expo-image-picker':{VideoExportPreset:{HighestQuality:3},UIImagePickerControllerQualityType:{High:0},requestMediaLibraryPermissionsAsync:async()=>({granted:true}),requestCameraPermissionsAsync:async()=>({granted:true}),launchImageLibraryAsync:async value=>{options=value;return {canceled:false,assets:[asset]};},launchCameraAsync:async value=>{options=value;return {canceled:false,assets:[asset]};}}});
 assert.equal((await f.api.chooseVideo()).type,'video/quicktime');assert.equal(options.videoExportPreset,3);
 await f.api.captureVideo();assert.equal(options.videoQuality,0);assert.equal(options.videoMaxDuration,60);
 f.setSize(51*1024*1024);await assert.rejects(f.api.chooseVideo(),/50 MB/);
});

test('successful output is retained and rejected same-URI output never deletes original',async()=>{
 const f=native();const result=await f.api.preparePhoto(f.image);assert.equal(result.uri,'file:///private/generated-1.jpg');assert.equal(f.calls.filter(c=>c[0]==='delete').length,0);
 const source='file:///private/source.jpg';let deletes=0;
 const x=native({'expo-image-manipulator':{SaveFormat:{JPEG:'jpeg'},ImageManipulator:{manipulate:()=>({resize:()=>{},release:()=>{},renderAsync:async()=>({saveAsync:async()=>({uri:source,width:1920,height:1440}),release:()=>{}})})}},'expo-file-system':{File:class{get size(){return 800000;}get exists(){return true;}delete(){deletes++;}}}});
 await assert.rejects(x.api.preparePhoto({uri:source,width:4000,height:3000}),/smaller/);assert.equal(deletes,0);
});
test('library video rejects known invalid or over-limit duration before upload',async()=>{
 let duration=180001;
 const f=native({'expo-image-picker':{VideoExportPreset:{HighestQuality:3},requestMediaLibraryPermissionsAsync:async()=>({granted:true}),launchImageLibraryAsync:async()=>({canceled:false,assets:[{uri:'file:///private/clip.mov',mimeType:'video/quicktime',duration}]})}});
 for(const value of [180001,0,-1,NaN]){duration=value;await assert.rejects(f.api.chooseVideo(),/3 minutes/);}
 duration=180000;assert.equal((await f.api.chooseVideo()).type,'video/quicktime');
});

test('iOS picks the full photo and preview-derived cover anchors reach the JPEG crop',async()=>{
 const f=native();
 const source=await f.api.chooseCoverPhotoSource();
 assert.equal(f.calls.find(c=>c[0]==='picker')[1].allowsEditing,false);
 assert.equal(source.uri,f.image.uri);
 assert.equal(f.calls.some(c=>c[0]==='crop'),false);
 const anchor={x:-1,y:2};
 const crop=f.api.centerCrop(source.width,source.height,'cover',anchor);
 assert.deepEqual(crop,{originX:0,originY:1667,width:3999,height:1333});
 await f.api.preparePhoto(source,false,false,'cover',anchor);
 assert.deepEqual(f.calls.find(c=>c[0]==='crop')[1],crop);
 assert.equal(crop.width/crop.height,3);
 assert.equal(f.api.centerCrop(900,900,'cover',{x:NaN,y:NaN}).originY,300);
});

test('isolated Review binary upload is refused before opening private bytes or sending a request',async()=>{
 const runtime=createPinnedFixtureLatch({}, {database:'https://oibsppyngtbfaitlxlvl.supabase.co',api:'https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app',approvedApi:'https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app',
  publishableKey:'sb_publishable_disconnected_fixture',approvedPublishableKey:'sb_publishable_disconnected_fixture'}).selectReviewBeforeImport();
 let fileReads=0,network=0;
 const f=native({'../lib/runtimeEnvironment.ts':{nativeEnvironment:()=>runtime},
  'expo-file-system':{File:class{constructor(){fileReads++;}}},'expo/fetch':{fetch:async()=>{network++;throw Error("must not upload")}}});
 await assert.rejects(f.api.uploadVideoFile('https://hoopcheck.online/upload',{}, {uri:'file:///private/video.mov',size:500,type:'video/quicktime',name:'video.mov'},new AbortController().signal),/isolated review/);
 assert.equal(fileReads,0);assert.equal(network,0);
});

test('Review refuses photo preparation and OS selection before reading, manipulating or prompting',async()=>{
 const runtime=createPinnedFixtureLatch({}, {database:'https://oibsppyngtbfaitlxlvl.supabase.co',api:'https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app',approvedApi:'https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app',publishableKey:'sb_publishable_disconnected_fixture',approvedPublishableKey:'sb_publishable_disconnected_fixture'}).selectReviewBeforeImport();
 let nativeEffects=0;const deny=()=>{nativeEffects++;throw Error("must not access device")};
 const f=native({'../lib/runtimeEnvironment.ts':{nativeEnvironment:()=>runtime},'expo-file-system':{File:class{constructor(){deny()}}},'expo-image-manipulator':{ImageManipulator:{manipulate:deny}},'expo-image-picker':{launchImageLibraryAsync:deny,requestMediaLibraryPermissionsAsync:deny,requestCameraPermissionsAsync:deny}});
 for(const action of [()=>f.api.preparePhoto({uri:'file:///cache/ordinary.jpg',width:100,height:100}),()=>f.api.choosePhoto(),()=>f.api.chooseVideo(),()=>f.api.photoBody({uri:'file:///cache/ordinary.jpg',size:5,type:'image/jpeg'}),()=>f.api.expoPhotoBody({uri:'file:///cache/ordinary.jpg',size:5,type:'image/jpeg'})])await assert.rejects(action(),/isolated review/);
 assert.equal(nativeEffects,0);
});

test('Android video selection uses the scoped system picker without a broad storage request',async()=>{
 let picks=0,permissionRequests=0,cancel=false;
 let asset={uri:'file:///private/video.mp4',mimeType:'video/mp4',duration:3000};
 const f=native({'react-native':{Platform:{OS:'android'}},'expo-image-picker':{
  VideoExportPreset:{HighestQuality:3},requestMediaLibraryPermissionsAsync:async()=>{permissionRequests++;throw Error('Unneeded legacy storage permission');},
  launchImageLibraryAsync:async options=>{picks++;assert.deepEqual(options.mediaTypes,['videos']);assert.equal(options.exif,false);assert.equal(options.base64,false);return cancel?{canceled:true,assets:null}:{canceled:false,assets:[asset]};},
 }});
 assert.equal((await f.api.chooseVideo()).type,'video/mp4');
 cancel=true;assert.equal(await f.api.chooseVideo(),null);cancel=false;
 asset={...asset,duration:180001};await assert.rejects(f.api.chooseVideo(),/3 minutes/);
 asset={uri:'file:///private/video.avi',mimeType:'video/avi',duration:3000};await assert.rejects(f.api.chooseVideo(),/MP4, MOV or WebM/);
 asset={uri:'file:///private/video.mp4',mimeType:'video/mp4',duration:3000};f.setSize(51*1024*1024);await assert.rejects(f.api.chooseVideo(),/50 MB/);
 assert.equal(picks,5);assert.equal(permissionRequests,0);
});

test('Android review mode rejects the picker before opening it',async()=>{
 const runtime=createPinnedFixtureLatch({}, {database:'https://oibsppyngtbfaitlxlvl.supabase.co',api:'https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app',approvedApi:'https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app',publishableKey:'sb_publishable_disconnected_fixture',approvedPublishableKey:'sb_publishable_disconnected_fixture'}).selectReviewBeforeImport();
 let nativeEffects=0;const deny=()=>{nativeEffects++;throw Error('must not access device')};
 const f=native({'react-native':{Platform:{OS:'android'}},'../lib/runtimeEnvironment.ts':{nativeEnvironment:()=>runtime},'expo-image-picker':{launchImageLibraryAsync:deny,requestMediaLibraryPermissionsAsync:deny}});
 await assert.rejects(f.api.chooseVideo(),/isolated review/);assert.equal(nativeEffects,0);
});
