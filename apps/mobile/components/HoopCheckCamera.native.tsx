import { guardNativeDeviceAction } from "../src/native/reviewRawEffects";
import AsyncStorage from "../src/lib/scopedAsyncStorage";
import {HOOPCAM_HINT_CAPTURES,readHoopCamHintCount,recordHoopCamHintCapture} from "../src/native/hoopCamHintPolicy";
import {hoopCamTighteningText} from "../../../lib/mobile-copy/hoopcam-tightening-copy";
import { capturePermissionAction } from "../src/native/capturePermissionAction";
import {messagingCopy} from "../../../lib/mobile-copy/messaging-copy";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import {nativeDirection} from "../src/native/languageCopy";
import {socialAccessText} from "../../../lib/mobile-copy/social-access-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { AppState, AccessibilityInfo, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraMode, type CameraType, type FlashMode } from "expo-camera";
import { preparePhoto } from "../src/native/mediaSelection";
import { CAMERA_MAX_BYTES, CAMERA_MAX_SECONDS, CAMERA_READY_DEADLINE_MS, createCameraPreviewGate, discardCameraFile, isCameraCacheFile, prepareCameraVideo, type NativeCapture } from "../src/native/cameraCapture";
import { tokens } from "../src/theme";
import { GlassSurface } from "./GlassSurface";
import { Ionicons } from "@expo/vector-icons";
import { useHaptics } from "../src/native/haptics";
import { StatusBar } from "expo-status-bar";
import { nativeFeatureText } from "../src/native/featureCopy";
import Svg, { Circle } from "react-native-svg";
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";
import { createCameraRecordingLease, nativeCameraCaptureGate, type NativeCameraOperation } from "../src/native/cameraRecordingLease";
import { createFramePreview } from "../src/native/framePreview";
import { pinchZoom, touchDistance, isDoubleTap, isGallerySwipe } from "../src/native/hoopCamGestures";

type Props = { onClose:()=>void; onCapture:(capture:NativeCapture)=>boolean; videoOnly?:boolean; photoOnly?:boolean; verification?:boolean;onOpenGallery?:()=>Promise<void>;onOpenDrafts?:()=>void;hintOwner?:string };
function CameraControl({label,onPress,disabled=false,selected=false}:{label:string;onPress:()=>void;disabled?:boolean;selected?:boolean}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress}
    style={({pressed})=>({minHeight:44,paddingHorizontal:16,justifyContent:"center",borderRadius:22,
      backgroundColor:selected?"#FFFFFFE8":"#1010109C",opacity:disabled?.45:pressed?.72:1})}>
    <Text style={{color:selected?"#121212":"#fff",fontSize:14,fontWeight:"600",textAlign:"center"}}>{label}</Text>
  </Pressable>;
}
function IconControl({name,label,onPress,disabled=false,selected=false}:{name:ComponentProps<typeof Ionicons>["name"];label:string;onPress:()=>void;disabled?:boolean;selected?:boolean}) {
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress}
   style={({pressed})=>({width:48,height:48,borderRadius:24,backgroundColor:selected?"#FFFFFFEB":"#1010109C",
     borderWidth:StyleSheet.hairlineWidth,borderColor:selected?"#FFFFFF":"#FFFFFF52",
     alignItems:"center",justifyContent:"center",opacity:disabled?.4:pressed?.75:1})}>
   <Ionicons name={name} size={22} color={selected?"#121212":"#fff"}/>
 </Pressable>;
}
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const cameraChromeEntrance = FadeIn.duration(Math.min(motion.fade,110)).easing(motion.easeOut);
function RecordingRing({size,stopping}:{size:number;stopping:boolean}) {
 const progress=useSharedValue(0);
 const [elapsed,setElapsed]=useState(0);
 useEffect(()=>{
   if(stopping)return;
   let mounted=true;
   void AccessibilityInfo.isReduceMotionEnabled().then(reduced=>{
     if(mounted&&!reduced)progress.value=withTiming(1,{duration:CAMERA_MAX_SECONDS*1000,easing:Easing.linear});
   }).catch(()=>{});
   const started=Date.now();
   const clock=setInterval(()=>setElapsed(Math.min(CAMERA_MAX_SECONDS,Math.floor((Date.now()-started)/1000))),1000);
   return ()=>{mounted=false;clearInterval(clock);cancelAnimation(progress);};
 },[progress,stopping]);
 const radius=(size-6)/2, length=2*Math.PI*radius;
 const animatedProps=useAnimatedProps(()=>({strokeDashoffset:length*(1-progress.value)}),[length]);
 return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
   <Svg width={size} height={size} style={{position:"absolute",top:-5,left:-5}}>
     <Circle cx={size/2} cy={size/2} r={radius} fill="none" stroke="#FF5A1F44" strokeWidth={4}/>
     <AnimatedCircle cx={size/2} cy={size/2} r={radius} fill="none" stroke={tokens.brand.orange} strokeWidth={4}
       strokeLinecap="round" strokeDasharray={[length,length]} animatedProps={animatedProps} rotation={-90} originX={size/2} originY={size/2}/>
   </Svg>
   <Text style={{position:"absolute",bottom:size-2,alignSelf:"center",color:"#fff",backgroundColor:"#000a",paddingHorizontal:8,borderRadius:10,fontVariant:["tabular-nums"]}}>
     {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}
   </Text>
 </View>;
}
// Synchronous imperative bookkeeping shared by native events and presses.
function createCameraInteractionLock(){
 let locked=false;
 return {isLocked:()=>locked,lock:()=>{locked=true;},unlock:()=>{locked=false;}};
}
export function HoopCheckCamera({onClose,onCapture,videoOnly=false,photoOnly=false,verification=false,onOpenGallery,onOpenDrafts,hintOwner}:Props) {
  const haptic=useHaptics();
  const reduceCameraMotion=useMotionSetting();
  const {height}=useWindowDimensions();
  const shortViewport=height<560;
  const shutterSize=shortViewport?68:84;
  const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
  const seconds=(key:CameraEditorKey,value:number)=>ct(key).replace("{seconds}",new Intl.NumberFormat(language,{useGrouping:false}).format(value));
  const [permission,requestPermission,getPermission] = useCameraPermissions();
  const [microphone,requestMicrophone,getMicrophone] = useMicrophonePermissions();
  const cameraPermissionAction=capturePermissionAction(permission),micPermissionAction=capturePermissionAction(microphone);
  const cameraPermissionRequest=useRef(false);
  const [cameraPermissionPending,setCameraPermissionPending]=useState(false);
  const [facing,setFacing] = useState<CameraType>("back");
  const fixedMode:CameraMode|null=verification||videoOnly?"video":photoOnly?"picture":null;
  const [mode,setMode] = useState<CameraMode>(fixedMode??"picture");
  const combined=fixedMode===null;
  // Expo Camera 17 on iOS installs photo output alongside the movie output.
  // Keep both ready in one native session; Android must still rebind for video.
  const warmCombinedVideo=combined&&Platform.OS==="ios";
  const nativeMode:CameraMode=warmCombinedVideo?"video":mode;
  const [pendingVideo,setPendingVideo]=useState(false),[recordLocked,setRecordLocked]=useState(false);
  const shutter=useRef({startX:0,startY:0,down:false,pending:false,locked:false});
  const [flash,setFlash] = useState<FlashMode>("off");
  const [torch,setTorch] = useState(false);
  const [zoom,setZoom] = useState(0);
  const [timer,setTimer] = useState(0);
  const [audio,setAudio] = useState(false);
  const [moreOpen,setMoreOpen]=useState(false);
  const [hintRead,setHintRead]=useState<{owner:string;count:number}|null>(null);
  useEffect(()=>{if(!combined||!hintOwner)return;let active=true;void readHoopCamHintCount(AsyncStorage,hintOwner).then(count=>{if(active)setHintRead({owner:hintOwner,count});});return()=>{active=false;};},[combined,hintOwner]);
  const showHint=!!hintOwner&&hintRead?.owner===hintOwner&&hintRead.count<HOOPCAM_HINT_CAPTURES;
  function markCapture(){if(combined&&hintOwner)void recordHoopCamHintCapture(AsyncStorage,hintOwner);}

  const [ready,setReady] = useState(false);
  const [previewRevision,setPreviewRevision]=useState(0),[previewFailed,setPreviewFailed]=useState(false);
  const [suspended,setSuspended]=useState(()=>AppState.currentState!=="active");
  const [keepSuspendedView,setKeepSuspendedView]=useState(false);
  const needsPreviewRecovery=useRef(AppState.currentState!=="active");
  const cameraCycle=useRef(createCameraPreviewGate());
  const [busy,setBusy] = useState(false);
  const [galleryPicking,setGalleryPicking]=useState(false);
  const galleryRequest=useRef(false);
  const [recording,setRecording] = useState(false);
  const [message,setMessage] = useState("");
  const [stopping,setStopping] = useState(false);
  const [audioPending,setAudioPending] = useState(false);
  const gesture = useRef({distance:0,zoom:0,multi:false,lastTap:0,x:0,y:0,pendingZoom:null as number|null,active:false});
  const zoomFrame=useMemo(()=>createFramePreview<number>(requestAnimationFrame,cancelAnimationFrame,next=>setZoom(value=>Math.abs(next-value)>=.005?next:value)),[]);
  const cancelZoom=useCallback(()=>{zoomFrame.cancel();gesture.current.pendingZoom=null;gesture.current.active=false;},[zoomFrame]);
  const camera = useRef<CameraView>(null);
  function feedback(){if(!verification)haptic("tab");}
  function beginGesture(e:GestureResponderEvent){cancelZoom();const touches=e.nativeEvent.touches;const g=gesture.current;g.active=true;g.distance=touchDistance(touches);g.zoom=zoom;g.multi=touches.length>1;g.x=e.nativeEvent.pageX;g.y=e.nativeEvent.pageY;}
  function moveGesture(e:GestureResponderEvent){const touches=e.nativeEvent.touches;const g=gesture.current;if(!g.active||AppState.currentState!=="active"||captureLock.current.isLocked()||touches.length<2)return;const d=touchDistance(touches);g.multi=true;g.lastTap=0;if(!g.distance){g.distance=d;g.zoom=zoom;}else {const next=pinchZoom(g.zoom,g.distance,d);g.pendingZoom=next;zoomFrame.queue(next);}}
  function endGesture(e:GestureResponderEvent){
    const g=gesture.current,dx=e.nativeEvent.pageX-g.x,dy=e.nativeEvent.pageY-g.y;
    if(!g.active||AppState.currentState!=="active"||captureLock.current.isLocked()){cancelZoom();g.lastTap=0;return;}
    if(g.multi){const final=g.pendingZoom;cancelZoom();if(final!==null)setZoom(final);g.lastTap=0;return;}
    cancelZoom();
    if(galleryEnabled&&isGallerySwipe(dx,dy)){g.lastTap=0;if(!busy&&!pendingVideo&&!audioPending){feedback();void pickFromGallery();}return;}
    if(Math.hypot(dx,dy)>20){g.lastTap=0;return;}
    const now=e.nativeEvent.timestamp;
    if(isDoubleTap(g.lastTap,now)){g.lastTap=0;flip();feedback();}else g.lastTap=now;
  }
  const alive = useRef(true);
  const captureLock = useRef(createCameraInteractionLock());
  const recordingLease = useRef<ReturnType<typeof createCameraRecordingLease>|null>(null);
  const photoOperation=useRef<NativeCameraOperation|null>(null);
  const videoOperation=useRef<NativeCameraOperation|null>(null);
  const recordingStalled=useRef(false);
  const held = useRef(false);
  const pressWasHold = useRef(false);
  const closing = useRef(false);
  const interrupted = useRef(false);
  const audioRequest = useRef(false);
  const delay = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeRef = useRef(onClose);
  const captureRef = useRef(onCapture);
  useEffect(()=>{closeRef.current=onClose;captureRef.current=onCapture;},[onClose,onCapture]);
  const stop = useCallback((immediate=false)=>{
    const lease=recordingLease.current;
    if(!lease)return;
    if(alive.current)setStopping(true);
    lease.requestStop(immediate);
  },[]);
  const cancel = useCallback(()=>{
    if(closing.current)return;
    if(!alive.current)return;
    closing.current=true;cancelZoom();
    if(delay.current)clearTimeout(delay.current);
    delay.current=null;
    photoOperation.current?.interrupt();
    videoOperation.current?.interrupt();
    // Finish a native still capture before dismissing the CameraView.
    if(photoOperation.current)return;
    // When native has already timed out the user may leave the broken view;
    // this does not release capture exclusion or allow its output to publish.
    if(recordingLease.current&&!recordingStalled.current){stop();return;}
    alive.current=false;
    closeRef.current();
  },[stop,cancelZoom]);
  const resetPreview=useCallback(()=>{
    cancelZoom();const epoch=cameraCycle.current.reset();setPreviewRevision(epoch);setReady(false);setPreviewFailed(false);setMessage("");
  },[cancelZoom]);
  const returnToPhoto=useCallback(()=>{
    if(!combined)return;
    setMode("picture");
    if(!warmCombinedVideo&&!needsPreviewRecovery.current&&AppState.currentState==="active")resetPreview();
  },[combined,resetPreview,warmCombinedVideo]);
  const resumePreview=useCallback(()=>{
    if(!alive.current||closing.current||AppState.currentState!=="active"||!needsPreviewRecovery.current
      ||photoOperation.current||recordingLease.current||galleryRequest.current||audioRequest.current)return false;
    needsPreviewRecovery.current=false;
    interrupted.current=false;
    resetPreview();
    setKeepSuspendedView(false);
    setSuspended(false);
    return true;
  },[resetPreview]);
  useEffect(()=>{
    alive.current=true;
    const subscription=AppState.addEventListener("change",state=>{
      if(!alive.current||closing.current)return;
      if(state==="active"){
        if(needsPreviewRecovery.current){
          void getPermission().catch(()=>{});
          if(!photoOnly)void getMicrophone().catch(()=>{});
        }
        resumePreview();return;
      }
      if(state!=="background"&&state!=="inactive")return;
      cancelZoom();needsPreviewRecovery.current=true;setSuspended(true);setReady(false);setTorch(false);setMoreOpen(false);
      if(shutter.current.pending&&!recordingLease.current){
        shutter.current.pending=false;setPendingVideo(false);returnToPhoto();
      }
      shutter.current.down=false;shutter.current.locked=false;setRecordLocked(false);
      // An unresolved native capture still owns its view until it settles.
      setKeepSuspendedView(photoOperation.current!==null||recordingLease.current!==null);
      photoOperation.current?.interrupt();
      if(delay.current){
        clearTimeout(delay.current);delay.current=null;captureLock.current.unlock();setBusy(false);setMessage("");
      }
      if(recordingLease.current){interrupted.current=true;videoOperation.current?.interrupt();stop(true);}
      else if(state==="background"&&verification&&!audioRequest.current&&!galleryRequest.current)cancel();
    });
    return ()=>{
      alive.current=false;cancelZoom();subscription.remove();
      if(delay.current)clearTimeout(delay.current);
      photoOperation.current?.interrupt();
      videoOperation.current?.interrupt();
      recordingLease.current?.requestStop(true);
      recordingLease.current?.finish();recordingLease.current=null;
    };
  },[cancel,cancelZoom,getMicrophone,getPermission,photoOnly,resumePreview,returnToPhoto,stop,verification]);
  useFocusEffect(useCallback(()=>()=>{if(alive.current)cancel();},[cancel]));
  useEffect(()=>{
    if(!permission?.granted||suspended||galleryPicking)return;
    const deadline=setTimeout(()=>{
      if(!alive.current||!cameraCycle.current.expire(previewRevision))return;
      if(shutter.current.pending){
        shutter.current.pending=false;shutter.current.locked=false;setPendingVideo(false);setRecordLocked(false);returnToPhoto();
      }
      setReady(false);setPreviewFailed(true);setMessage(cameraEditorText(language,"cameraPreviewFailed"));
    },CAMERA_READY_DEADLINE_MS);
    return()=>clearTimeout(deadline);
  },[language,permission?.granted,previewRevision,suspended,galleryPicking,returnToPhoto]);
  async function take() {
    const view=camera.current;
    if(!view||!alive.current||closing.current||AppState.currentState!=="active"||!cameraCycle.current.canCapture(previewRevision)){
      captureLock.current.unlock();
      if(alive.current){setBusy(false);setMessage(ct("cameraPreviewFailed"));}
      return;
    }
    const operation=nativeCameraCaptureGate.acquire();
    if(!operation){captureLock.current.unlock();setBusy(false);setMessage(ct("captureRetry"));return;}
    photoOperation.current=operation;
    let raw:string|undefined,prepared:string|undefined,accepted=false;
    try {
      const picture=await guardNativeDeviceAction(()=>view.takePictureAsync({quality:1,exif:false,base64:false,skipProcessing:false}));
      raw=picture?.uri;
      const stillCurrent=()=>alive.current&&!closing.current&&operation.canAdopt()&&AppState.currentState==="active"&&camera.current===view&&cameraCycle.current.canCapture(previewRevision);
      if(!raw||!isCameraCacheFile(raw)||!stillCurrent())throw Error("Photo capture was interrupted.");
      const photo=await preparePhoto(picture);prepared=photo.uri;
      if(stillCurrent())accepted=captureRef.current({kind:"photo",photo});
      if(accepted){markCapture();alive.current=false;}
      else if(alive.current&&!closing.current)setMessage(ct("captureRetry"));
    }catch{if(alive.current&&!closing.current)setMessage(ct("photoFailed"));}
    finally {
      if(raw&&raw!==prepared)discardCameraFile(raw);
      if(prepared&&!accepted)discardCameraFile(prepared);
      operation.finish();
      if(photoOperation.current===operation)photoOperation.current=null;
      captureLock.current.unlock();
      if(alive.current){
        if(closing.current){alive.current=false;closeRef.current();}
        else {setBusy(false);setKeepSuspendedView(false);resumePreview();}
      }
    }
  }
  function photo() {
    if(!alive.current||closing.current||AppState.currentState!=="active"||captureLock.current.isLocked()||!ready||!cameraCycle.current.canCapture(previewRevision)||!camera.current)return;
    cancelZoom();feedback();captureLock.current.lock();setBusy(true);setMessage(timer?seconds("photoCountdown",timer):"");setMoreOpen(false);
    if(timer){
      let remaining=timer;
      const tick=()=>{
        delay.current=null;
        if(!alive.current||!captureLock.current.isLocked())return;
        if(remaining<=0){setMessage("");void take();return;}
        setMessage(seconds("photoCountdown",remaining));
        remaining--;
        delay.current=setTimeout(tick,1000);
      };
      tick();
    }else void take();
  }
  async function startVideo(fromHold=false,fromReadyEvent=false) {
    const view=camera.current;
    if(!alive.current||closing.current||audioRequest.current||AppState.currentState!=="active"||
      captureLock.current.isLocked()||nativeMode!=="video"||(!ready&&!fromReadyEvent)||!cameraCycle.current.canCapture(previewRevision)||!view)return false;
    if(audio&&!microphone?.granted){setMessage(ct("microphoneRequired"));return false;}
    const operation=nativeCameraCaptureGate.acquire();
    if(!operation){setMessage(ct("captureRetry"));return false;}
    videoOperation.current=operation;
    cancelZoom();feedback();captureLock.current.lock();held.current=fromHold;interrupted.current=false;recordingStalled.current=false;
    setBusy(true);setStopping(false);setRecording(true);setMessage("");setMoreOpen(false);
    const lease=createCameraRecordingLease(()=>{if(camera.current===view)view.stopRecording();},()=>{
      if(recordingLease.current!==lease)return;
      // A watchdog is not proof native settled. Keep the lease, old view,
      // and disabled controls until recordAsync returns or the user leaves.
      recordingStalled.current=true;operation.interrupt();held.current=false;
      shutter.current.locked=false;setRecordLocked(false);
      if(!alive.current)return;
      if(closing.current){alive.current=false;closeRef.current();return;}
      setRecording(false);setMessage(ct("videoFailed"));
    });
    recordingLease.current=lease;
    // Retain duration and storage ceilings, but let the device choose its codec.
    // The existing validation and branded renderer accept the native MOV/MP4.
    const limit=setTimeout(()=>{if(recordingLease.current===lease)stop();},(CAMERA_MAX_SECONDS+2)*1000);
    let raw:string|undefined,accepted=false;
    try {
      const result=await guardNativeDeviceAction(()=>view.recordAsync({maxDuration:CAMERA_MAX_SECONDS,maxFileSize:CAMERA_MAX_BYTES}));
      raw=result?.uri;
      if(!raw||!alive.current||closing.current||interrupted.current||!operation.canAdopt()||AppState.currentState!=="active"||camera.current!==view||recordingLease.current!==lease)throw Error("Recording was interrupted.");
      const video=prepareCameraVideo(raw);
      accepted=captureRef.current({kind:"video",video});
      if(accepted){markCapture();alive.current=false;}
      else if(alive.current)setMessage(ct("captureRetry"));
    }catch{if(alive.current&&!closing.current&&recordingLease.current===lease)setMessage(ct("videoFailed"));}
    finally{
      clearTimeout(limit);
      if(raw&&!accepted)discardCameraFile(raw);
      lease.finish();operation.finish();
      if(videoOperation.current===operation)videoOperation.current=null;
      if(recordingLease.current===lease){
        recordingLease.current=null;held.current=false;captureLock.current.unlock();
        shutter.current.locked=false;shutter.current.pending=false;
        if(alive.current){
          if(closing.current){alive.current=false;closeRef.current();}
          else {
            setRecording(false);setStopping(false);setBusy(false);
            setPendingVideo(false);setRecordLocked(false);setKeepSuspendedView(false);
            returnToPhoto();
            if(interrupted.current||recordingStalled.current){
              const needed=needsPreviewRecovery.current;
              recordingStalled.current=false;
              if(resumePreview())setMessage(ct("videoFailed"));
              else if(!needed&&AppState.currentState==="active"){if(!combined)resetPreview();setMessage(ct("videoFailed"));}
            }
          }
        }
      }
    }
  }
  const galleryEnabled=!!onOpenGallery&&!verification&&!photoOnly&&!videoOnly;
  async function pickFromGallery(){
   if(!galleryEnabled||!onOpenGallery||shutter.current.pending||captureLock.current.isLocked()||audioRequest.current||galleryRequest.current||closing.current||AppState.currentState!=="active")return;
   cancelZoom();galleryRequest.current=true;captureLock.current.lock();setBusy(true);setGalleryPicking(true);setTorch(false);setMessage("");
   let failed=false;
   try{
    await new Promise<void>(done=>requestAnimationFrame(()=>done()));
    if(!alive.current||closing.current||AppState.currentState!=="active")return;
    await onOpenGallery();
   }catch{failed=true;}
   finally{
    galleryRequest.current=false;captureLock.current.unlock();
    if(alive.current&&!closing.current){if(!resumePreview()&&!needsPreviewRecovery.current)resetPreview();setGalleryPicking(false);setBusy(false);if(failed)setMessage("Could not open the selected media. Try again.");}
   }
  }
  function startCombinedVideo(locked=false){
    if(!combined||!ready||captureLock.current.isLocked()||closing.current||audioRequest.current||
       !cameraCycle.current.canCapture(previewRevision)||AppState.currentState!=="active")return;
    const gesture=shutter.current;
    gesture.locked=locked;setRecordLocked(locked);
    if(warmCombinedVideo){
      void startVideo(!locked).then(started=>{
        if(started===false&&alive.current&&!closing.current){gesture.locked=false;setRecordLocked(false);}
      });
      return;
    }
    gesture.pending=true;setPendingVideo(true);resetPreview();setMode("video");
  }
  function endShutter(cancelled=false){
    const gesture=shutter.current;gesture.down=false;
    if(cancelled){gesture.locked=false;setRecordLocked(false);if(recordingLease.current){stop();return;}}
    if(gesture.locked)return;
    if(gesture.pending){gesture.pending=false;setPendingVideo(false);returnToPhoto();}
    if(held.current)stop();
  }
  function slideToLock(event:GestureResponderEvent){
    const gesture=shutter.current;
    if(!combined||!gesture.down||gesture.locked||!pressWasHold.current||(!gesture.pending&&!held.current))return;
    const {pageX,pageY,touches}=event.nativeEvent;
    if(touches.length!==1||pageX-gesture.startX<72||Math.abs(pageY-gesture.startY)>46)return;
    gesture.locked=true;held.current=false;setRecordLocked(true);feedback();
  }
  function flip(){if(captureLock.current.isLocked()||audioRequest.current||closing.current||shutter.current.pending)return;resetPreview();setZoom(0);setFlash("off");setTorch(false);setFacing(f=>f==="back"?"front":"back");}
  async function openPermissionSettings(){
    try {await guardNativeDeviceAction(()=>Linking.openSettings());}
    catch {if(alive.current&&!closing.current)setMessage(ct("cameraSettingsFailed"));}
  }
  async function allowCamera(){
    if(!alive.current||closing.current||cameraPermissionRequest.current||AppState.currentState!=="active"||cameraPermissionAction!=="request")return;
    cameraPermissionRequest.current=true;setCameraPermissionPending(true);
    try {await guardNativeDeviceAction(()=>requestPermission());}
    catch {if(alive.current&&!closing.current)setMessage(ct("cameraPermissionFailed"));}
    finally {cameraPermissionRequest.current=false;if(alive.current&&!closing.current)setCameraPermissionPending(false);}
  }
  async function toggleAudio(){
    if(!alive.current||captureLock.current.isLocked()||audioRequest.current||closing.current)return;
    if(audio){setAudio(false);return;}
    if(micPermissionAction==="settings"){setMessage(ct("microphoneDenied"));return;}
    if(micPermissionAction==="wait")return;
    audioRequest.current=true;setAudioPending(true);
    try {const allowed=microphone?.granted?microphone:await guardNativeDeviceAction(()=>requestMicrophone());if(!alive.current||closing.current)return;setAudio(allowed.granted);if(!allowed.granted)setMessage(ct("microphoneDenied"));else setMessage("");}
    catch {if(alive.current&&!closing.current)setMessage(ct("microphoneUnavailable"));}
    finally {audioRequest.current=false;if(alive.current&&!closing.current){setAudioPending(false);resumePreview();}}
  }


  return <Modal visible animationType={reduceCameraMotion?"none":Platform.OS==="ios"?"fade":"slide"} presentationStyle="fullScreen" onRequestClose={cancel}>
    <SafeAreaProvider style={{flex:1,backgroundColor:"#090909"}}><StatusBar style="light" />
      {!permission?.granted ? <SafeAreaView style={{flex:1}}><ScrollView contentContainerStyle={{flexGrow:1,padding:24,justifyContent:"center",gap:14,direction:nativeDirection(language)}}>
        <Text accessibilityRole="header" style={{color:"#fff",fontSize:24,fontWeight:"900"}}>{verification?socialAccessText(language,"verificationCamera"):"HoopCam"}</Text>
        <Text style={{color:"#fff",fontSize:17}}>{ct("permissionIntro")}</Text>
        {cameraPermissionAction==="settings"?<CameraControl label={ct("deviceSettings")} onPress={()=>void openPermissionSettings()}/>:<CameraControl label={ct("allowCamera")} disabled={cameraPermissionAction!=="request"||cameraPermissionPending} onPress={()=>void allowCamera()}/>}
        {galleryEnabled?<CameraControl label={messagingCopy(language).photos} disabled={busy} onPress={()=>void pickFromGallery()}/>:null}
        <CameraControl label={ct("closeCamera")} onPress={cancel}/>
        {message?<Text accessibilityLiveRegion="polite" style={{color:"#fff"}}>{message}</Text>:null}
      </ScrollView></SafeAreaView>:<>
        {!galleryPicking&&(!suspended||keepSuspendedView)?<CameraView key={previewRevision} ref={camera} style={StyleSheet.absoluteFill} facing={facing} mode={nativeMode} animateShutter={!reduceCameraMotion} flash={facing==="back"&&mode==="picture"&&!recording&&!torch?flash:"off"} enableTorch={!suspended&&!verification&&facing==="back"&&torch} zoom={zoom} mute={!audio||!microphone?.granted} onCameraReady={()=>{if(alive.current&&!needsPreviewRecovery.current&&cameraCycle.current.ready(previewRevision)){setReady(true);setPreviewFailed(false);if(combined&&mode==="video"&&shutter.current.pending){const gesture=shutter.current;gesture.pending=false;setPendingVideo(false);if(gesture.down||gesture.locked){const started=startVideo(!gesture.locked,true);void started.then(success=>{if(success===false&&alive.current&&!closing.current){gesture.locked=false;setRecordLocked(false);returnToPhoto();}});}else returnToPhoto();}}}} onMountError={()=>{if(alive.current&&!needsPreviewRecovery.current&&cameraCycle.current.fail(previewRevision)){if(shutter.current.pending){shutter.current.pending=false;shutter.current.locked=false;setPendingVideo(false);setRecordLocked(false);returnToPhoto();}setReady(false);setPreviewFailed(true);setMessage(ct("cameraPreviewFailed"));}}} />:null}
        {!verification?<View testID="hoopcam-gesture-surface" style={StyleSheet.absoluteFill} onStartShouldSetResponder={()=>!captureLock.current.isLocked()} onMoveShouldSetResponder={()=>!captureLock.current.isLocked()} onResponderGrant={beginGesture} onResponderMove={moveGesture} onResponderRelease={endGesture} onResponderTerminate={()=>{cancelZoom();gesture.current.lastTap=0;gesture.current.multi=true;}}/>:null}
        <SafeAreaView pointerEvents="box-none" style={{flex:1,justifyContent:"space-between"}}>
          <Animated.View pointerEvents="box-none" entering={!reduceCameraMotion&&Platform.OS==="ios"?cameraChromeEntrance:undefined} style={{flexDirection:"row",direction:nativeDirection(language),alignItems:"center",justifyContent:"space-between",padding:shortViewport?6:12,gap:6}}>
            <IconControl name="close" label={ct("closeCamera")} onPress={()=>{feedback();cancel();}}/>
            <GlassSurface navigation darkChrome solid={verification} style={{borderRadius:22,paddingHorizontal:15,paddingVertical:8,flexShrink:1}}><Text accessibilityRole="header" style={{color:"#fff",fontSize:verification?17:20,fontFamily:verification?tokens.type.ui.fontFamily:"HoopCheckDisplay",textAlign:"center"}}>{verification?socialAccessText(language,"verification"):"HoopCam"}</Text></GlassSurface>
            {combined?<View style={{width:48}}/>:<IconControl name="camera-reverse-outline" label={ct("flipCamera")} onPress={()=>{feedback();flip();}} disabled={busy}/>}
          </Animated.View>
          <View pointerEvents="box-none" style={{alignSelf:shortViewport?"center":"flex-end",maxWidth:"100%",paddingHorizontal:12}}><GlassSurface navigation darkChrome solid={verification} style={{borderRadius:30,padding:4,gap:shortViewport?4:6,flexDirection:shortViewport?"row":"column",flexWrap:shortViewport?"wrap":"nowrap",justifyContent:"center",direction:nativeDirection(language)}}>
            {combined?<><IconControl name={flash==="off"?"flash-off-outline":"flash-outline"} label={ct(flash==="off"?"flashOff":flash==="auto"?"flashAuto":"flashOn")} onPress={()=>{feedback();setTorch(false);setFlash(f=>f==="off"?"on":f==="on"?"auto":"off");}} disabled={!ready||busy||facing==="front"} selected={flash!=="off"}/>
            <IconControl name="camera-reverse-outline" label={ct("flipCamera")} onPress={()=>{feedback();flip();}} disabled={busy}/>
            <IconControl name="ellipsis-horizontal" label={hoopCamTighteningText(language,"more")} onPress={()=>{feedback();setMoreOpen(previous=>!previous);}} disabled={busy||pendingVideo||audioPending} selected={moreOpen}/>
            {moreOpen?<View style={{gap:4,flexDirection:shortViewport?"row":"column",flexWrap:"wrap"}}>
              <IconControl name="timer-outline" label={timer?seconds("timerSeconds",timer):ct("timerOff")} onPress={()=>{feedback();setTimer(t=>t===0?3:t===3?10:0);}} disabled={busy} selected={timer>0}/>
              <IconControl name={audio?"mic-outline":"mic-off-outline"} label={ct(audio?"audioOn":"audioOff")} onPress={()=>{feedback();void toggleAudio();}} disabled={busy||pendingVideo||audioPending} selected={audio}/>
              {facing==="back"?<IconControl name={torch?"flashlight":"flashlight-outline"} label={ct(torch?"torchOn":"torchOff")} onPress={()=>{if(!ready||captureLock.current.isLocked()||AppState.currentState!=="active")return;feedback();setFlash("off");setTorch(v=>!v);}} disabled={!ready||busy} selected={torch}/>:null}
            </View>:null}</>:<>            <IconControl name="remove" label={ct("zoomOut")} onPress={()=>{cancelZoom();feedback();setZoom(z=>Math.max(0,Math.round((z-.1)*10)/10));}} disabled={busy||zoom===0}/>
            <IconControl name="add" label={ct("zoomIn")} onPress={()=>{cancelZoom();feedback();setZoom(z=>Math.min(1,Math.round((z+.1)*10)/10));}} disabled={busy||zoom===1}/>
            {!verification&&facing==="back"?<IconControl name={torch?"flashlight":"flashlight-outline"} label={ct(torch?"torchOn":"torchOff")} onPress={()=>{if(!ready||captureLock.current.isLocked()||AppState.currentState!=="active")return;feedback();setFlash("off");setTorch(v=>!v);}} disabled={!ready||busy} selected={torch}/>:null}
            {mode==="picture"?<>
              <IconControl name={flash==="off"?"flash-off-outline":"flash-outline"} label={ct(flash==="off"?"flashOff":flash==="auto"?"flashAuto":"flashOn")} onPress={()=>{feedback();setTorch(false);setFlash(f=>f==="off"?"on":f==="on"?"auto":"off");}} disabled={!ready||busy||facing==="front"} selected={flash!=="off"}/>
              <IconControl name="timer-outline" label={timer?seconds("timerSeconds",timer):ct("timerOff")} onPress={()=>{feedback();setTimer(t=>t===0?3:t===3?10:0);}} disabled={busy} selected={timer>0}/>
            </>:null}{!photoOnly?<IconControl name={audio?"mic-outline":"mic-off-outline"} label={ct(audio?"audioOn":"audioOff")} onPress={()=>{feedback();void toggleAudio();}} disabled={busy||pendingVideo||audioPending} selected={audio}/>:null}
</>}
          </GlassSurface></View>
          <View pointerEvents="box-none" style={{alignItems:"center",gap:shortViewport?5:12,paddingHorizontal:16,paddingBottom:shortViewport?6:16}}>
            {combined&&showHint&&!busy&&!pendingVideo?<Text style={{color:"#fff",textAlign:"center",backgroundColor:"#0009",borderRadius:12,paddingHorizontal:8,paddingVertical:4}}>{nativeFeatureText(language,"Tap for photo · Hold for video · Slide right to lock")}</Text>:null}
            {combined?<View style={{flexDirection:"row",gap:4}}>
              {/* Expo Camera exposes a normalized zoom fraction, not physical focal lengths. */}
              {([0,.15,.30] as const).map((stop,index)=>{
                const selected=Math.abs(zoom-stop)<.005,disabled=!ready||busy||pendingVideo||audioPending;
                return <Pressable key={stop} accessibilityRole="button" accessibilityLabel={index===0?hoopCamTighteningText(language,"zoomReset"):ct("zoomIn")+" · "+index} accessibilityState={{selected,disabled}} disabled={disabled} onPress={()=>{if(!ready||AppState.currentState!=="active"||captureLock.current.isLocked()||audioRequest.current||closing.current||shutter.current.pending)return;cancelZoom();feedback();setZoom(stop);}} style={{minWidth:48,minHeight:44,borderRadius:22,backgroundColor:selected?"#FFFFFFE8":"#1010109C",alignItems:"center",justifyContent:"center",opacity:disabled?.45:1}}><View accessible={false} style={{width:7+index*4,height:7+index*4,borderRadius:8,backgroundColor:selected?"#121212":"#fff"}}/></Pressable>;
              })}
            </View>:null}
            <View style={{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:shortViewport?4:8}}>
            <View style={{flexDirection:"row",width:96,justifyContent:"flex-end"}}>
            {combined&&onOpenDrafts?<IconControl name="folder-open-outline" label={ct("resumeDraft")} disabled={busy||pendingVideo} onPress={onOpenDrafts}/>:null}
            {galleryEnabled?<IconControl name="images-outline" label={messagingCopy(language).photos} disabled={busy||pendingVideo||audioPending} onPress={()=>{feedback();void pickFromGallery();}}/>:null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={ct(recording||(pendingVideo&&recordLocked)?"stopRecording":mode==="picture"?"takePhoto":"recordVideo")}
             accessibilityHint={combined&&!recording?nativeFeatureText(language,"Hold for video or use the Record Video action."):undefined}
             accessibilityActions={combined&&!recording&&!pendingVideo?[{name:"longpress",label:ct("recordVideo")}]:undefined}
             onAccessibilityAction={event=>{if(event.nativeEvent.actionName==="longpress")startCombinedVideo(true);}}
             disabled={(!ready&&!pendingVideo)||audioPending||stopping||(busy&&!recording)}
             pressRetentionOffset={{left:24,right:150,top:36,bottom:44}}
             onPressIn={event=>{const {pageX,pageY}=event.nativeEvent;Object.assign(shutter.current,{startX:pageX,startY:pageY,down:true});pressWasHold.current=false;}}
             onTouchMove={combined?slideToLock:undefined}
             onTouchCancel={()=>endShutter(true)}
             onPress={()=>{if(pressWasHold.current)return;if(recordingLease.current){stop();return;}if(shutter.current.pending&&shutter.current.locked){endShutter(true);return;}if(combined||mode==="picture")photo();else void startVideo();}}
             onLongPress={!photoOnly?()=>{if(!recordingLease.current){pressWasHold.current=true;if(combined)startCombinedVideo();else if(mode==="video")void startVideo(true);}}:undefined}
             delayLongPress={180} onPressOut={()=>endShutter()} style={({pressed})=>({width:shutterSize,height:shutterSize,borderRadius:shutterSize/2,borderWidth:5,borderColor:recording?"transparent":"#fff",backgroundColor:"#0006",opacity:!ready?.5:1,alignItems:"center",justifyContent:"center",transform:[{scale:(pressed&&mode==="video"&&!combined)?.94:1}]})}>
              {recording?<RecordingRing size={shutterSize} stopping={stopping}/>:null}
              <View style={{width:recording?30:shutterSize-20,height:recording?30:shutterSize-20,borderRadius:recording?7:(shutterSize-20)/2,backgroundColor:recording||pendingVideo||!combined&&mode==="video"?tokens.brand.orange:"#fff"}}/>
            </Pressable><View accessible={false} pointerEvents="none" style={{width:96,alignItems:"flex-start",paddingLeft:12}}>{combined&&(recording||pendingVideo)?<Ionicons name={recordLocked?"lock-closed-outline":"lock-open-outline"} color={recordLocked?tokens.brand.orange:"#fff"} size={23}/>:null}</View></View>
            {recording?<Text accessibilityLiveRegion="polite" style={{color:"#fff",textAlign:"center",backgroundColor:"#0009",borderRadius:12,paddingHorizontal:10,paddingVertical:5}}>{ct("recordingStatus")}</Text>:null}
            {previewFailed?<CameraControl label={nativeFeatureText(language,"Try again")} onPress={()=>{endShutter(true);resetPreview();}} disabled={busy}/>:null}
            {!photoOnly&&micPermissionAction==="settings"&&message===ct("microphoneDenied")?<CameraControl label={ct("deviceSettings")} onPress={()=>void openPermissionSettings()} disabled={busy||pendingVideo}/>:null}
            {message?<Text accessibilityLiveRegion="polite" style={{color:"#fff",textAlign:"center",backgroundColor:"#000b",padding:8,borderRadius:12}}>{message}</Text>:null}
          </View>
        </SafeAreaView>
      </>}
    </SafeAreaProvider>
  </Modal>;
}
