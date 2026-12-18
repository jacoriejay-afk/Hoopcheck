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
function native(){
 let listener,permissionReads=0,version=0,stopped=0,settle,closed=0,captures=0;
 const fileRead=rel=>readFileSync(path.join(repo,rel),"utf8");
 const exportsCache=new Map();
 const app={currentState:"active",addEventListener(_name,handler){listener=handler;return {remove:()=>{listener=undefined;}};}};
 const handle={stopRecording(){stopped++;},recordAsync(){return new Promise(resolve=>{settle=resolve;});}};
 const Camera=React.forwardRef(function FixtureCamera(props,ref){
  React.useImperativeHandle(ref,()=>handle,[]);
  React.useEffect(()=>{version++;},[]);
  return React.createElement("NativeCamera",props);
 });
 const getPermission=async()=>{permissionReads++;return {granted:true};};
 const rn={AppState:app,View:"View",Text:"Text",Pressable:"Pressable",Modal:"Modal",ScrollView:"ScrollView",StyleSheet:{absoluteFill:{}},Platform:{OS:"ios"},AccessibilityInfo:{isReduceMotionEnabled:async()=>true},useWindowDimensions:()=>({height:760})};
 const component=(name)=>function FixtureComponent(props){return React.createElement(name,props);};
 function local(rel){
  if(exportsCache.has(rel))return exportsCache.get(rel);
  const mod={exports:{}};exportsCache.set(rel,mod.exports);
  const code=ts.transpileModule(fileRead(rel),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  function mocked(key){
   if(key==="react"||key==="react/jsx-runtime")return require(key);
   if(key==="react-native")return rn;
   if(key==="expo-camera")return {CameraView:Camera,useCameraPermissions:()=>[{granted:true},getPermission,getPermission],useMicrophonePermissions:()=>[{granted:true},getPermission]};
   if(key==="expo-router")return {useFocusEffect:fn=>React.useEffect(fn,[fn])};
   if(key==="react-native-safe-area-context")return {SafeAreaView:"SafeArea"};
   if(key==="expo-file-system")return {Paths:{cache:{uri:"file:///cache/"}},File:class{size=1024;exists=false;}};
   if(key==="react-native-reanimated")return {View:"AnimatedView",FadeIn:{duration:()=>({easing:()=>({})})},createAnimatedComponent:c=>c,useAnimatedProps:fn=>fn(),withTiming:()=>0,useSharedValue:()=>({value:0}),cancelAnimation:()=>{},Easing:{linear:null}};
   if(key==="react-native-svg")return {default:"Svg",__esModule:true,Circle:"Circle"};
   if(key==="expo-linear-gradient")return {LinearGradient:"LinearGradient"};
   if(key==="expo-status-bar")return {StatusBar:"StatusBar"};
   if(key==="@expo/vector-icons")return {Ionicons:"Ionicons"};
   if(key.endsWith("/cameraCapture")||key.endsWith("/cameraRecordingLease")||key.endsWith("/hoopCamGestures"))return local("src/native/"+key.split("/").at(-1)+".ts");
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
   throw Error("Unexpected camera fixture dependency "+key);
  }
  new Function("require","module","exports",code)(mocked,mod,mod.exports);
  return mod.exports;
 }
 const {HoopCheckCamera}=local("components/HoopCheckCamera.native.tsx");
 let tree;
 act(()=>{tree=create(React.createElement(HoopCheckCamera,{onClose:()=>{closed++},onCapture:()=>{captures++;return true;}}));});
 const find=(label)=>tree.root.findAllByType("Pressable").find(x=>x.props.accessibilityLabel===label||x.findAllByType("Text").some(t=>t.props.children===label));
 const camera=()=>tree.root.findAllByType("NativeCamera")[0];
 return {camera,button:find,press:label=>act(()=>{const p=find(label);assert.ok(p,label);assert.equal(p.props.disabled,false,label);p.props.onPress();}),
  change:state=>act(()=>{app.currentState=state;listener?.(state);}), counts:()=>({version,stopped,closed,captures,permissionReads}),settle:async()=>await act(async()=>{settle({uri:"file:///cache/private.mov"});}),
  unmount:()=>act(()=>tree.unmount())};
}

test("native entry stays in camera when idle backgrounded; rear lights bind only to fresh camera sessions",()=>{
 const f=native();
 try{
  act(()=>f.camera().props.onCameraReady());
  f.press("flashOff");assert.equal(f.camera().props.flash,"on");
  f.press("torchOff");assert.equal(f.camera().props.enableTorch,true);assert.equal(f.camera().props.flash,"off");
  const stale=f.camera().props.onCameraReady;
  f.change("inactive");assert.equal(f.camera(),undefined);f.change("background");
  assert.equal(f.counts().closed,0);
  f.change("active");assert.equal(f.counts().version,2);assert.equal(f.counts().permissionReads,1);
  assert.equal(f.camera().props.enableTorch,false);
  act(()=>stale());assert.equal(f.button("takePhoto").props.disabled,true);
  act(()=>f.camera().props.onCameraReady());
  f.press("flipCamera");assert.equal(f.camera().props.facing,"front");assert.equal(f.camera().props.flash,"off");assert.equal(f.button("torchOff"),undefined);
 }finally{f.unmount();}
});

test("recording retains one view through background return until native settles; interrupted file is not handed off",async()=>{
 const f=native();
 try{
  act(()=>f.camera().props.onCameraReady());
  f.press("video");f.press("recordVideo");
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
