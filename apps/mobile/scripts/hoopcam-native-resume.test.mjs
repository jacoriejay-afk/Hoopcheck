import { ordinaryRawEffects, isRawEffectModule } from "./review-raw-effects-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const React=require("react");
const {act,create}=require("react-test-renderer");
const ts=require("typescript");
const repo=path.resolve(import.meta.dirname,"..");
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
function native(options={}){
 let listener,permissionReads=0,microphoneReads=0,version=0,recordingCalls=0,photos=0,stopped=0,settle,closed=0,captures=0;
 const fileRead=rel=>readFileSync(path.join(repo,rel),"utf8");
 const exportsCache=new Map();
 const frames=new Map();let frameId=0;
 const requestFrame=callback=>{frames.set(++frameId,callback);return frameId;};
 // Keep a dispatched callback in the fixture even after cancel to exercise the revision fence.
 const cancelFrame=()=>{};
 const app={currentState:"active",addEventListener(_name,handler){listener=handler;return {remove:()=>{listener=undefined;}};}};
 const handle={stopRecording(){stopped++;},recordAsync(){recordingCalls++;return new Promise(resolve=>{settle=resolve;});},takePictureAsync(){photos++;return Promise.resolve({uri:"file:///cache/photo.jpg"});}};
 const Camera=React.forwardRef(function MockCamera(props,ref){
  React.useImperativeHandle(ref,()=>handle,[]);
  React.useEffect(()=>{version++;},[]);
  return React.createElement("NativeCamera",props);
 });
 const grant={granted:true,status:"granted",canAskAgain:true};
 const getPermission=async()=>{permissionReads++;return grant;};
 const getMicrophone=async()=>{microphoneReads++;return grant;};
 const rn={AppState:app,View:"View",Text:"Text",Pressable:"Pressable",Modal:"Modal",ScrollView:"ScrollView",StyleSheet:{absoluteFill:{}},Platform:{OS:options.platform??"ios"},AccessibilityInfo:{isReduceMotionEnabled:async()=>true},useWindowDimensions:()=>({height:760})};
 const component=(name)=>function MockNativeComponent(props){return React.createElement(name,props);};
 function local(rel){
  if(exportsCache.has(rel))return exportsCache.get(rel);
  const mod={exports:{}};exportsCache.set(rel,mod.exports);
  const code=ts.transpileModule(fileRead(rel),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  function mocked(key){
   if(key==="react"||key==="react/jsx-runtime")return require(key);
   if(key==="react-native")return rn;
   if(key==="../src/lib/scopedAsyncStorage")return {getItem:async()=>null,setItem:async()=>{}};
   if(key.endsWith("/hoopCamHintPolicy"))return local("src/native/hoopCamHintPolicy.ts");
   if(key.endsWith("/hoopcam-tightening-copy"))return {hoopCamTighteningText:(_,id)=>id};
   if(key==="expo-camera")return {CameraView:Camera,useCameraPermissions:()=>[grant,getPermission,getPermission],useMicrophonePermissions:()=>[grant,getMicrophone,getMicrophone]};
   if(key==="expo-router")return {useFocusEffect:fn=>React.useEffect(fn,[fn])};
   if(key==="react-native-safe-area-context")return {SafeAreaProvider:"ModalSafeArea",SafeAreaView:"SafeArea"};
   if(key==="expo-file-system")return {Paths:{cache:{uri:"file:///cache/"}},File:class{size=1024;exists=false;}};
   if(key==="react-native-reanimated")return {View:"AnimatedView",FadeIn:{duration:()=>({easing:()=>({})})},createAnimatedComponent:c=>c,useAnimatedProps:fn=>fn(),withTiming:()=>0,useSharedValue:()=>({value:0}),cancelAnimation:()=>{},Easing:{linear:null}};
   if(key==="react-native-svg")return {default:"Svg",__esModule:true,Circle:"Circle"};
   if(key==="expo-linear-gradient")return {LinearGradient:"LinearGradient"};
   if(key==="expo-status-bar")return {StatusBar:"StatusBar"};
   if(key==="@expo/vector-icons")return {Ionicons:"Ionicons"};
   if(key.endsWith("/cameraCapture")||key.endsWith("/cameraRecordingLease")||key.endsWith("/hoopCamGestures")||key.endsWith("/capturePermissionAction")||key.endsWith("/framePreview"))return local("src/native/"+key.split("/").at(-1)+".ts");
   if(key.endsWith("/mediaSelection"))return {preparePhoto:async p=>p};
   if(key.endsWith("/motion/config"))return {motion:{fade:140,easeOut:()=>0}};
   if(key.endsWith("/Provider"))return {useMotionSetting:()=>true};
   if(key.endsWith("/NativeLanguageProvider"))return {useNativeLanguage:()=>({language:"en"})};
   if(key.endsWith("/messaging-copy"))return {messagingCopy:()=>({photos:"Gallery"})};
   if(key.endsWith("/social-access-copy"))return {socialAccessText:(_,id)=>id};
   if(key.endsWith("/camera-editor-copy"))return {cameraEditorText:(_,id)=>id};
   if(key.endsWith("/languageCopy"))return {nativeDirection:()=>"ltr"};
   if(key.endsWith("/featureCopy"))return {nativeFeatureText:(_,id)=>id};
   if(key.endsWith("/haptics"))return {useHaptics:()=>()=>{}};
   if(key.endsWith("/theme"))return {tokens:{brand:{orange:"#ff5a1f"},type:{ui:{fontFamily:"test"}}}};
   if(key.endsWith("/GlassSurface"))return {GlassSurface:component("Glass")};
   if(isRawEffectModule(key))return ordinaryRawEffects;
   throw Error("Unexpected camera fixture dependency "+key);
  }
  new Function("require","module","exports","requestAnimationFrame","cancelAnimationFrame",code)(mocked,mod,mod.exports,requestFrame,cancelFrame);
  return mod.exports;
 }
 const {HoopCheckCamera}=local("components/HoopCheckCamera.native.tsx");
 let tree;
 act(()=>{tree=create(React.createElement(HoopCheckCamera,{onClose:()=>{closed++},onCapture:()=>{captures++;return true;},...options}));});
 const find=(label)=>tree.root.findAllByType("Pressable").find(x=>x.props.accessibilityLabel===label||x.findAllByType("Text").some(t=>t.props.children===label));
 const camera=()=>tree.root.findAllByType("NativeCamera")[0];
 return {camera,gesture:()=>tree.root.findByProps({testID:"hoopcam-gesture-surface"}),frameCount:()=>frames.size,runFrames:()=>act(()=>{for(const [id,callback] of frames){frames.delete(id);callback();}}),hasLocalSafeArea:()=>tree.root.findAllByType("Modal")[0].findAllByType("ModalSafeArea").length===1,button:find,press:label=>act(()=>{const p=find(label);assert.ok(p,label);assert.equal(p.props.disabled,false,label);p.props.onPress();}),
  change:state=>act(()=>{app.currentState=state;listener?.(state);}), counts:()=>({version,stopped,closed,captures,permissionReads,microphoneReads,recordingCalls,photos}),settle:async()=>await act(async()=>{settle({uri:"file:///cache/private.mov"});}),
  unmount:()=>act(()=>tree.unmount())};
}

test("native entry stays in camera when idle backgrounded; rear lights bind only to fresh camera sessions",()=>{
 const f=native();
 try{
  assert.equal(f.hasLocalSafeArea(),true,"modal measures its own safe area");
  act(()=>f.camera().props.onCameraReady());
  f.press("flashOff");assert.equal(f.camera().props.flash,"on");
  f.press("more");f.press("torchOff");assert.equal(f.camera().props.enableTorch,true);assert.equal(f.camera().props.flash,"off");
  const stale=f.camera().props.onCameraReady;
  f.change("inactive");assert.equal(f.camera(),undefined);f.change("background");
  assert.equal(f.counts().closed,0);
  f.change("active");assert.equal(f.counts().version,2);assert.equal(f.counts().permissionReads,1);assert.equal(f.counts().microphoneReads,1);
  assert.equal(f.camera().props.enableTorch,false);
  act(()=>stale());assert.equal(f.button("takePhoto").props.disabled,true);
  act(()=>f.camera().props.onCameraReady());
  f.press("flipCamera");assert.equal(f.camera().props.facing,"front");assert.equal(f.camera().props.flash,"off");assert.equal(f.button("torchOff"),undefined);
 }finally{f.unmount();}
});

test("recording retains one view through background return until native settles; interrupted file is not handed off",async()=>{
 const f=native({videoOnly:true});
 try{
  act(()=>f.camera().props.onCameraReady());
  f.press("recordVideo");
  f.change("inactive");f.change("background");f.change("active");
  assert.equal(f.counts().version,1);
  assert.equal(f.counts().stopped,1);
  assert.equal(f.button("stopRecording").props.disabled,true);
  await f.settle();
  assert.equal(f.counts().captures,0);assert.equal(f.counts().version,2);
  assert.equal(f.button("recordVideo").props.disabled,true);
  act(()=>f.camera().props.onCameraReady());
  assert.equal(f.button("recordVideo").props.disabled,false);
 }finally{f.unmount();}
});

const firstTouch={nativeEvent:{pageX:100,pageY:100,touches:[{}]}};
const right={nativeEvent:{pageX:188,pageY:102,touches:[{}]}};
function beginHold(f){
 const trigger=f.button("takePhoto");
 act(()=>trigger.props.onPressIn(firstTouch));
 act(()=>trigger.props.onLongPress());
}
test("one shutter taps for photo only",async()=>{
 const f=native();
 try{
  act(()=>f.camera().props.onCameraReady());
  assert.equal(f.camera().props.mode,"video","iOS keeps both native outputs warm");
  assert.equal(f.button("photo"),undefined);assert.equal(f.button("video"),undefined);
  await act(async()=>{f.button("takePhoto").props.onPress();});
  assert.equal(f.counts().photos,1);assert.equal(f.counts().recordingCalls,0);assert.equal(f.counts().captures,1);
 }finally{f.unmount();}
});
test("hold starts iOS recording without a remount and right lock survives release",async()=>{
 const f=native();
 try{
  act(()=>f.camera().props.onCameraReady());
  beginHold(f);
  assert.equal(f.counts().version,1);
  assert.equal(f.counts().recordingCalls,1);
  act(()=>f.button("stopRecording").props.onTouchMove(right));
  act(()=>f.button("stopRecording").props.onPressOut());assert.equal(f.counts().stopped,0);
  act(()=>f.button("stopRecording").props.onPressIn(firstTouch));
  act(()=>f.button("stopRecording").props.onPress());
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,370));});
  assert.equal(f.counts().stopped,1);
  await f.settle();assert.equal(f.counts().captures,1);
 }finally{f.unmount();}
});
test("Android requires its switched session and a released hold never becomes a tap-to-record mode",async()=>{
 const f=native({platform:"android"});
 try{
  act(()=>f.camera().props.onCameraReady());
  const stale=f.camera().props.onCameraReady;
  beginHold(f);
  assert.equal(f.camera().props.mode,"video");act(()=>stale());assert.equal(f.counts().recordingCalls,0);
  const abandoned=f.camera().props.onCameraReady;
  act(()=>f.button("recordVideo").props.onPressOut());
  assert.equal(f.camera().props.mode,"picture");
  act(()=>abandoned());assert.equal(f.counts().recordingCalls,0);
  act(()=>f.camera().props.onCameraReady());beginHold(f);
  act(()=>f.camera().props.onCameraReady());assert.equal(f.counts().recordingCalls,1);
  act(()=>f.button("stopRecording").props.onPressOut());
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,370));});
  assert.equal(f.counts().stopped,1);
  await f.settle();
 }finally{f.unmount();}
 const photo=native({photoOnly:true});
 try{act(()=>photo.camera().props.onCameraReady());assert.equal(photo.button("takePhoto").props.onLongPress,undefined);assert.equal(photo.button("takePhoto").props.accessibilityActions,undefined);}
 finally{photo.unmount();}
});


test("actual camera pinch coalesces high-frequency changes and preserves final zoom across frame cancellation",()=>{
 const f=native();
 const pinch=distance=>({nativeEvent:{pageX:0,pageY:0,touches:[{pageX:0,pageY:0},{pageX:distance,pageY:0}]}});
 try{
  act(()=>f.camera().props.onCameraReady());
  act(()=>{f.gesture().props.onResponderGrant(pinch(100));for(let d=101;d<=160;d++)f.gesture().props.onResponderMove(pinch(d));});
  assert.equal(f.frameCount(),1);assert.equal(f.camera().props.zoom,0);
  f.runFrames();const first=f.camera().props.zoom;assert.ok(first>0);
  act(()=>{f.gesture().props.onResponderMove(pinch(190));f.gesture().props.onResponderRelease(pinch(190));});
  const final=f.camera().props.zoom;assert.ok(final>first);f.runFrames();assert.equal(f.camera().props.zoom,final);
  act(()=>{f.gesture().props.onResponderGrant(pinch(100));f.gesture().props.onResponderMove(pinch(200));f.gesture().props.onResponderTerminate();});
  f.runFrames();assert.equal(f.camera().props.zoom,final);
  act(()=>{f.gesture().props.onResponderGrant(pinch(100));f.gesture().props.onResponderMove(pinch(200));});
  f.change("background");f.runFrames();f.change("active");assert.equal(f.camera().props.zoom,final);
 }finally{f.unmount();}
});


test("actual zoom pills use bounded normalized stops without remount or stale pinch updates",()=>{
 const f=native();
 const pinch=distance=>({nativeEvent:{pageX:0,pageY:0,touches:[{pageX:0,pageY:0},{pageX:distance,pageY:0}]}});
 try{
  assert.equal(f.button("zoomIn · 1").props.disabled,true);
  act(()=>f.camera().props.onCameraReady());
  f.press("zoomIn · 1");assert.equal(f.camera().props.zoom,.15);
  f.press("zoomIn · 2");assert.equal(f.camera().props.zoom,.30);
  act(()=>{f.gesture().props.onResponderGrant(pinch(100));f.gesture().props.onResponderMove(pinch(200));});
  assert.equal(f.frameCount(),1);
  f.press("zoomReset");f.runFrames();assert.equal(f.camera().props.zoom,0);
  assert.equal(f.counts().version,1);
  f.change("background");
  assert.equal(f.camera(),undefined);
 }finally{f.unmount();}
});
