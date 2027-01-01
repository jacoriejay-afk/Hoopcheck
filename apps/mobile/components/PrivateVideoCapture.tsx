import { guardNativeFileAccess } from "../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../src/native/useForegroundHomeResetProtection";
import {HoopCamEditorToolRail} from "./HoopCamEditorToolRail";
import {ReelDraftPublishGate} from "./ReelDraftPublishGate";
import { nativeNavigationText } from "../src/native/navigationCopy";
import {socialSurfaceLayout} from "../src/native/socialSurfaceLayout";
import {nativeDirection} from "../src/native/languageCopy";
import {reelEditorText} from "../../../lib/mobile-copy/reel-editor-copy";
import {messagingCopy} from "../../../lib/mobile-copy/messaging-copy";
import {HoopCamPhotoStudio} from "./HoopCamPhotoStudio";
import {choosePhoto,chooseHoopCamAsset,chooseVideo,uploadVideoFile,type Photo} from "../src/native/mediaSelection";
import {hoopCamStudioText} from "../../../lib/mobile-copy/hoopcam-studio-copy";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import {useCallback,useEffect,useLayoutEffect,useRef,useState,useMemo,useReducer} from "react";
import {Alert,AppState,KeyboardAvoidingView,Platform,ScrollView,Text,TextInput,Pressable,View,useWindowDimensions} from "react-native";
import {File,Paths} from "expo-file-system";
import {copyAsync} from "expo-file-system/legacy";
import {copyGalleryVideoForReview} from "../src/native/galleryVideoCopy";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {randomUUID} from "expo-crypto";
import {hoopCamAdvancedOverlayAvailable,hoopCamUnicodeAvailable,highlightRendererAvailable,hoopCamEditorAvailable,hoopCamFiltersAvailable,hoopCamTrimAvailable,hoopCamSpeedAvailable,hoopCamStickersAvailable,hoopCamDrawingAvailable,hoopCamTextAvailable,hoopCamSpotlightAvailable,renderPrivateHighlight,sharePrivateHighlight,privateHighlightPublicationVideo,discardPrivateHighlight} from "../src/native/highlightExport";
import type {HighlightRenderReceipt} from "../src/native/highlightExportPolicy";
import {useFocusEffect,useNavigation,useRouter} from "expo-router";
import {Button,GlassCard} from "../src/primitives";
import {GlassSurface} from "./GlassSurface";
import {Ionicons} from "@expo/vector-icons";
import type {ComponentProps} from "react";

type StudioTool="looks"|"timing"|"text"|"drawing"|"stickers"|"spotlight"|"titles";
import {useEntryTheme} from "../src/theme";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {nativeCameraEnabled,discardCameraFile,isCameraCacheFile,prepareCameraVideo,type NativeCapture} from "../src/native/cameraCapture";
import {privateCaptureAllowed,createCaptureEpoch,type PrivateCapturePurpose} from "../src/native/privateVideoCapture";
import {HoopCheckCamera} from "./HoopCheckCamera";
import {BrandMark} from "./BrandLockup";
import {HoopCamVideoPreview,type HoopCamPlayback,type HoopCamPreviewHandle} from "./HoopCamVideoPreview";
import {hoopCamPreviewLifetime} from "../src/native/hoopCamPreviewLifetime";
import {useMfaSession} from "../src/native/mfa";
import {stageFeedCameraReceipt} from "../src/native/feedCameraReceipt";
import {HoopCamPreviewLayers} from "./HoopCamPreviewLayers";
import {HoopCamTrimTimeline} from "./HoopCamTrimTimeline";
import type {ReactNode} from "react";
import {HoopCamFeedPublisher} from "./HoopCamFeedPublisher";
import {nativeReelSubmissionsEnabled} from "../src/native/reelSubmissions";
import {reelSourceHint,hoopCamReelSourceEligible} from "../src/native/reelSubmissionReceipts";
import {publicationReceiptsEnabled} from "../src/native/publicationReceipt";
import {photoStoriesEnabled} from "../src/native/photoStories";
import {stageVideoStoryDraft,validateStoryVideoInput} from "../src/native/storyVideoStaging";
import {firstPartyMediaFetch} from "../src/native/firstPartyJsonFetch";

const hoopCamStoriesAvailable=photoStoriesEnabled
 &&process.env.EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_STAGING_ENABLED==="true"
 &&process.env.EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_REVIEW_LIFECYCLE_ENABLED==="true"
 &&process.env.EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED==="true";

import {HoopCamStickerDrag} from "./HoopCamStickerDrag";
import {useHaptics} from "../src/native/haptics";
import {initialVideoHistory,videoHistoryReducer,type VideoEditState,type VideoEditAction} from "../src/native/hoopCamVideoHistory";
import type {SetStateAction} from "react";
import {HoopCamDrawingEditor} from "./HoopCamDrawingEditor";
import {HoopCamTextEditor} from "./HoopCamTextEditor";
import {HoopCamSpotlightEditor} from "./HoopCamSpotlightEditor";
import {HoopCamBasketballOverlay} from "./HoopCamBasketballOverlay";
import {hoopCamTitle,cleanHoopCamOverlayText,HOOPCAM_PRESETS,HOOPCAM_FILTERS,HOOPCAM_SPEEDS,HOOPCAM_STICKERS,HOOPCAM_EMOJI_STICKERS,HOOPCAM_STICKER_POSITIONS,validateHoopCamEdit,parseHoopCamTrim,type HoopCamSticker} from "../src/native/hoopCamEdit";
import {supabase} from "../src/lib/supabase";
import {waitForPhotoForeground} from "../src/native/cameraForeground";
import {useNetwork} from "../src/native/network";
import {readWithDeadline} from "../src/native/readDeadline";
import {readStableMfaSession,sameAuthSessionToken} from "../../../lib/auth/mfa-core";
import {verifyHoopCamEntry} from "../src/native/hoopCamEntryAccess";
import {savePrivatePhotoDraft,restorePrivatePhotoDraft,deletePrivatePhotoDraft} from "../src/native/privateHoopCamPhotoDraft";
import {savePrivateHoopCamDraft,restorePrivateHoopCamDraft,deletePrivateHoopCamDraft} from "../src/native/privateHoopCamDraft";

export function PrivateVideoCapture({purpose,direct=false,fromFeed=false,storyEntry=false,resumeSavedDraft=false,selectedDraftId,reelDraft=false,uploadOnly=false,resumePhotoDraft=false}:{purpose:PrivateCapturePurpose;direct?:boolean;fromFeed?:boolean;storyEntry?:boolean;resumeSavedDraft?:boolean;selectedDraftId?:string;reelDraft?:boolean;uploadOnly?:boolean;resumePhotoDraft?:boolean}){
 const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
 const {offline}=useNetwork();
 const {language}=useNativeLanguage(),security=useMfaSession();
 const checking=loading||security.phase==="loading";
 const eligibleAccount=account&&privateCaptureAllowed(purpose,account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true)&&highlightRendererAvailable()?account:null;
 const grant=!checking&&!offline&&eligibleAccount?eligibleAccount:null;
 // Keep the mounted draft only while the same secure owner is rechecking;
 // the retained grant never authorizes playback, capture or publication.
 const canHold=security.phase==="ready"||security.phase==="loading";
 const mayPreserve=canHold&&(!account||((checking||offline)&&!!eligibleAccount));
 const [lastGrant,setLastGrant]=useState(grant);
 useEffect(()=>{
  if(grant)setLastGrant(grant);
  else if(!mayPreserve||lastGrant?.user.id!==security.owner)setLastGrant(null);
 },[grant,lastGrant,mayPreserve,security.owner]);
 const preserved=grant??(mayPreserve&&lastGrant?.user.id===security.owner?lastGrant:null);
 if(preserved)return <CaptureContent key={preserved.user.id+":"+purpose} owner={preserved.user.id} role={preserved.user.accountType} paidMembership={preserved.hasPaidMembership===true} purpose={purpose} direct={direct&&purpose==="highlight"} canWriteFeed={preserved.features.canWriteHoopFeed===true} accessVerified={grant!==null} validating={checking} retryAccess={retry} fromFeed={fromFeed} storyEntry={storyEntry} resumeSavedDraft={resumeSavedDraft&&purpose==="highlight"} selectedDraftId={resumeSavedDraft&&purpose==="highlight"?selectedDraftId:undefined} reelDraft={reelDraft&&purpose==="highlight"} uploadOnly={uploadOnly&&direct&&reelDraft&&purpose==="highlight"} resumePhotoDraft={resumePhotoDraft&&purpose==="highlight"&&!direct&&!resumeSavedDraft}/>;
 const offerUpgrade=purpose==="highlight"&&account?.tier==="free"&&account.hasPaidMembership===false&&privateCaptureAllowed("highlight",account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,true)&&highlightRendererAvailable();
 if(!account||checking||offline)return <View style={{flex:1,padding:20,gap:12,backgroundColor:t.background}}><Text accessibilityRole="alert" style={{color:t.foreground}}>{offline?"Reconnect to check HoopCam access.":checking?"Checking HoopCam access…":"Couldn’t verify HoopCam access. Try again."}</Text><Button secondary disabled={checking||offline} onPress={retry}>Retry account access</Button><Button secondary onPress={()=>router.canGoBack()?router.back():router.replace("/account")}>Go back</Button></View>;
 if(!account||!privateCaptureAllowed(purpose,account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true))return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg}}><GlassCard style={{gap:t.spacing.md}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Private video capture is unavailable for this account or release.</Text><Text style={{...t.type.body,color:t.muted}}>Recording and uploads remain unavailable until access is verified.</Text>{offerUpgrade?<Button onPress={()=>router.push("/membership")}>{nativeNavigationText(language,"Membership")}</Button>:null}<Button secondary onPress={()=>router.replace("/account")}>Back to account</Button></GlassCard></ScrollView>;
 if(purpose==="highlight"&&!highlightRendererAvailable())return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text accessibilityRole="alert" style={{color:t.foreground}}>Branded highlight export is unavailable on this device. No original video will be recorded for export.</Text><Button secondary onPress={()=>router.replace("/settings")}>Back to settings</Button></View>;
 return null;
}
function CaptureContent({owner,role,paidMembership,purpose,direct,canWriteFeed,accessVerified,validating,retryAccess,fromFeed,storyEntry,resumeSavedDraft,selectedDraftId,reelDraft,uploadOnly,resumePhotoDraft}:{owner:string;role:string;paidMembership:boolean;purpose:PrivateCapturePurpose;direct:boolean;canWriteFeed:boolean;accessVerified:boolean;validating:boolean;retryAccess:()=>void;fromFeed:boolean;storyEntry:boolean;resumeSavedDraft:boolean;selectedDraftId?:string;reelDraft:boolean;uploadOnly:boolean;resumePhotoDraft:boolean}){
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),router=useRouter();
 const {height,width,fontScale}=useWindowDimensions(),insets=useSafeAreaInsets();
 const {stackActions}=socialSurfaceLayout(width,height,fontScale);
 const haptic=useHaptics(),advancedOverlay=hoopCamAdvancedOverlayAvailable();
 const [canvas,setCanvas]=useState({width,height:0});
  const canvasHeight=canvas.height||Math.max(120,height-insets.top-insets.bottom-230);
  const [fitVideo,setFitVideo]=useState(false);
  const previewWidth=(fitVideo?Math.min:Math.max)(canvas.width,canvasHeight*9/16),previewHeight=previewWidth*16/9;
  const playback=useRef<HoopCamPreviewHandle|null>(null),[playhead,setPlayhead]=useState<HoopCamPlayback>({durationSeconds:0,currentSeconds:0});
  const captureAccess=useRef(accessVerified);
  const [foreground,setForeground]=useState(()=>AppState.currentState==="active");
  const [routeFocused,setRouteFocused]=useState(false);
 const [editHistory,editDispatch]=useReducer(videoHistoryReducer,undefined,initialVideoHistory);
 const {preset,caption,filter,spotlight,floatingText,drawing,sticker,speed,trimStart,trimEnd}=editHistory.value;
 const {setPreset,setCaption,setFilter,setSpotlight,setFloatingText,setDrawing,setSticker,setSpeed,setTrimStart,setTrimEnd,clearEditHistory}=useMemo(()=>{
  function setter<K extends keyof VideoEditState>(key:K){return (value:SetStateAction<VideoEditState[K]>)=>editDispatch({type:"set",key,value,at:Date.now()} as VideoEditAction);}
  return {setPreset:setter("preset"),setCaption:setter("caption"),setFilter:setter("filter"),setSpotlight:setter("spotlight"),setFloatingText:setter("floatingText"),setDrawing:setter("drawing"),setSticker:setter("sticker"),setSpeed:setter("speed"),setTrimStart:setter("trimStart"),setTrimEnd:setter("trimEnd"),clearEditHistory:()=>editDispatch({type:"clearHistory"})};
 },[]);
 const [photo,setPhoto]=useState<Photo|null>(null),[photoCaption,setPhotoCaption]=useState("");
 const privatePhoto=useRef<Photo|null>(null);
 const galleryRevision=useRef(0);
 const discardPhoto=useCallback(()=>{const file=privatePhoto.current;privatePhoto.current=null;if(file)discardCameraFile(file.uri);},[]);
 const [directReady,setDirectReady]=useState(!direct);
 const [open,setOpen]=useState<number|null>(null),[uri,setUri]=useState<string|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[invalid,setInvalid]=useState(false);
 const [consent,setConsent]=useState(false);
 const [restoredReelDraft,setRestoredReelDraft]=useState<{id:string;uri:string}|null>(null);
 const [previewVersion,setPreviewVersion]=useState(0);
 const [failedPreview,setFailedPreview]=useState<string|null>(null);
 const [tool,setTool]=useState<StudioTool|null>(null);
 const [destination,setDestination]=useState<"feed"|"reels"|"story"|null>(null);
 const navigation=useNavigation();
 const immersiveEditor=purpose==="highlight"&&!invalid&&(direct||Boolean(photo||uri));
 useLayoutEffect(()=>{
   if(purpose!=="highlight")return;
   navigation.setOptions({headerShown:!immersiveEditor});
 },[navigation,purpose,immersiveEditor]);
 const [publishCaption,setPublishCaption]=useState("");
 const [pendingPublication,setPendingPublication]=useState<string|null>(null);
 const [branded,setBranded]=useState<HighlightRenderReceipt|null>(null);
 const brandedRef=useRef<HighlightRenderReceipt|null>(null),brandToken=useRef<string|null>(null);
 const storyUploads=useRef(new WeakMap<HighlightRenderReceipt,{id:string;confirmed:boolean}>());
 const [storyPendingReceipt,setStoryPendingReceipt]=useState<HighlightRenderReceipt|null>(null);
 const [confirmedStoryReceipt,setConfirmedStoryReceipt]=useState<HighlightRenderReceipt|null>(null);
 useForegroundHomeResetProtection(Boolean(photo||uri||branded||busy||open!==null||pendingPublication||storyPendingReceipt||confirmedStoryReceipt));
 const uploadAbort=useRef<AbortController|null>(null);
 const entryAbort=useRef<AbortController|null>(null);
 const draft=useRef<string|null>(null),focused=useRef(false),generation=useRef(0),captureEpoch=useRef(createCaptureEpoch()),lock=useRef(false),invalidated=useRef(false),mounted=useRef(true);
 const discard=useCallback(()=>{const previous=draft.current;draft.current=null;if(previous)hoopCamPreviewLifetime.discard(previous,()=>discardCameraFile(previous));},[]);
 const discardBranded=useCallback(()=>{const previous=brandedRef.current;brandedRef.current=null;brandToken.current=null;if(previous)hoopCamPreviewLifetime.discard(previous.uri,()=>discardPrivateHighlight(previous));},[]);
 const clear=useCallback(()=>{setRestoredReelDraft(null);galleryRevision.current++;generation.current++;entryAbort.current?.abort();uploadAbort.current?.abort();captureEpoch.current.invalidate();discard();discardBranded();discardPhoto();setPhoto(null);setPhotoCaption("");setBranded(null);setConfirmedStoryReceipt(null);setStoryPendingReceipt(null);setDestination(null);setPublishCaption("");setPendingPublication(null);setPreset("none");setCaption("");setFilter("original");setSpeed(100);setSticker(undefined);setDrawing([]);setFloatingText(undefined);setSpotlight(undefined);setTrimStart("");setTrimEnd("");setUri(null);setOpen(null);setMessage("");setConsent(false);clearEditHistory();},[discard,discardBranded,discardPhoto,clearEditHistory,setPreset,setCaption,setFilter,setSpeed,setSticker,setDrawing,setFloatingText,setSpotlight,setTrimStart,setTrimEnd]);
 const leaveCapture=()=>{focused.current=false;setRouteFocused(false);interrupt();if(router.canGoBack())router.back();else router.replace(reelDraft||resumePhotoDraft?"/account/creator-studio":fromFeed?"/feed":"/dashboard");};
 const returnToCapture=()=>{clear();if(reelDraft&&resumeSavedDraft||resumePhotoDraft){leaveCapture();return;}if(direct)setDirectReady(false);};
 const interrupt=useCallback((closeCamera=true)=>{
    generation.current++;entryAbort.current?.abort();uploadAbort.current?.abort();
    if(closeCamera){captureEpoch.current.invalidate();setOpen(null);}
  },[]);
  useLayoutEffect(()=>{
    captureAccess.current=accessVerified;
    if(!accessVerified){
      // A temporary recheck must stop the preview. Once the same owner is
      // reverified, return to capture instead of leaving the launch screen open.
      if(direct&&open!==null)setDirectReady(false);
      interrupt();
    }
  },[accessVerified,direct,open,interrupt]);
  useFocusEffect(useCallback(()=>{
    focused.current=true;setRouteFocused(true);
    return()=>{focused.current=false;setRouteFocused(false);interrupt(false);};
  },[interrupt]));
 useEffect(()=>{
  mounted.current=true;
  const app=AppState.addEventListener("change",state=>{
   setForeground(state==="active");
   // Let the camera's recording lease stop the physical camera on interruption.
   if(state==="background"||(state!=="active"&&entryAbort.current))interrupt(false);
  });
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==owner){invalidated.current=true;clear();setInvalid(true);}});
  return()=>{mounted.current=false;generation.current++;entryAbort.current?.abort();uploadAbort.current?.abort();captureEpoch.current.invalidate();discard();discardBranded();discardPhoto();app.remove();subscription.unsubscribe();};
 },[owner,clear,discard,discardBranded,discardPhoto,interrupt]);
 const current=useCallback((epoch:number)=>mounted.current&&focused.current&&captureAccess.current&&!invalidated.current&&AppState.currentState==="active"&&generation.current===epoch,[]);
 async function draftAction(action:"save"|"restore"|"delete"){
  const epoch=generation.current,local=draft.current;
  if(purpose!=="highlight"||lock.current||!current(epoch)||(action==="save"&&!local)||(action==="restore"&&local))return;
  lock.current=true;setBusy(true);setMessage("");
  const valid=()=>current(epoch);
  try{
   if(action==="save"&&local){
    const edit=validateHoopCamEdit({preset,caption,filter,trim:parseHoopCamTrim(trimStart,trimEnd),speed,sticker,drawing,floatingText,spotlight});
    await savePrivateHoopCamDraft(owner,local,edit,valid,Math.round(playhead.durationSeconds*1000),publishCaption);
    if(valid()){if(reelDraft&&!resumeSavedDraft)leaveCapture();else setMessage(ct("draftSaved"));}
   }else if(action==="restore"){
    const restored=await restorePrivateHoopCamDraft(owner,valid,selectedDraftId);
    if(!restored){if(valid())setMessage(ct("noSavedDraft"));return;}
    if(!valid()||draft.current){discardCameraFile(restored.uri);return;}
    captureEpoch.current.invalidate();setOpen(null);
    setRestoredReelDraft(reelDraft&&resumeSavedDraft&&selectedDraftId?{id:selectedDraftId,uri:restored.uri}:null);
    const edit=restored.edit;setPublishCaption(restored.publishCaption);draft.current=restored.uri;setUri(restored.uri);setPlayhead({durationSeconds:0,currentSeconds:0});setPreset(edit.preset);setCaption(edit.caption);setFilter(edit.filter??"original");setSpeed(edit.speed??100);setSticker(edit.sticker);setDrawing(edit.drawing??[]);setFloatingText(edit.floatingText);setSpotlight(edit.spotlight);setTrimStart(edit.trim?String(edit.trim.startMs/1000):"");setTrimEnd(edit.trim?String(edit.trim.endMs/1000):"");clearEditHistory();setConsent(false);setMessage("");
   }else if(action==="delete"){
    await deletePrivateHoopCamDraft(owner,valid,selectedDraftId);if(valid())setMessage(ct("draftDeleted"));
   }
  }catch(error){if(valid())setMessage(error instanceof Error?error.message:ct("draftFailed"));}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 const attemptedDraftResume=useRef(false);
 useEffect(()=>{
  if(!resumeSavedDraft||attemptedDraftResume.current||!routeFocused||!foreground||busy||!current(generation.current))return;
  attemptedDraftResume.current=true;
  void draftAction("restore");
 },[resumeSavedDraft,routeFocused,foreground,busy,accessVerified,current,draftAction]);
 async function photoDraftAction(action:"restore"|"delete"){const epoch=generation.current;if(purpose!=="highlight"||lock.current||!current(epoch)||draft.current||privatePhoto.current)return;lock.current=true;setBusy(true);setMessage("");try{const valid=()=>current(epoch);if(action==="delete"){await deletePrivatePhotoDraft(owner,valid);if(valid())setMessage(ct("draftDeleted"));}else{const restored=await restorePrivatePhotoDraft(owner,valid);if(!restored){if(valid())setMessage(ct("noSavedDraft"));return;}if(!valid()){discardCameraFile(restored.photo.uri);return;}captureEpoch.current.invalidate();setOpen(null);privatePhoto.current=restored.photo;setPhoto(restored.photo);setPhotoCaption(restored.caption);}}catch(e){if(current(epoch))setMessage(e instanceof Error?e.message:"Photo draft unavailable.");}finally{lock.current=false;if(mounted.current)setBusy(false);}}
 const attemptedPhotoResume=useRef(false);
 useEffect(()=>{
  if(!resumePhotoDraft||attemptedPhotoResume.current||!accessVerified||!routeFocused||!foreground||busy||invalid||lock.current||!current(generation.current))return;
  attemptedPhotoResume.current=true;void photoDraftAction("restore");
 },[resumePhotoDraft,accessVerified,routeFocused,foreground,busy,invalid,current,photoDraftAction]);
 function confirmDeleteDraft(){Alert.alert(ct("deleteSavedDraft"),ct("deleteDraftConfirm"),[{text:ct("closeCamera"),style:"cancel"},{text:ct("deleteSavedDraft"),style:"destructive",onPress:()=>void draftAction("delete")}]);}
 function confirmDeletePhotoDraft(){Alert.alert(hoopCamStudioText(language,"deletePhotoDraft"),ct("deleteDraftConfirm"),[{text:ft("Cancel"),style:"cancel"},{text:ft("Delete"),style:"destructive",onPress:()=>void photoDraftAction("delete")}]);}
 function openDrafts(){
  const epoch=generation.current;
  if(!current(epoch)||lock.current||!!draft.current||!!privatePhoto.current)return;
  const sameEntry=(f:()=>void)=>()=>{if(current(epoch))f();};
  Alert.alert(ct("resumeDraft"),ct("draftLocalNotice"),[
   {text:ct("resumeDraft"),onPress:sameEntry(()=>Alert.alert(ct("resumeDraft"),ct("draftLocalNotice"),[
    {text:ct("photo"),onPress:sameEntry(()=>void photoDraftAction("restore"))},
    {text:ct("video"),onPress:sameEntry(()=>void draftAction("restore"))},
    {text:ft("Cancel"),style:"cancel"},
   ]))},
   {text:ct("deleteSavedDraft"),onPress:sameEntry(()=>Alert.alert(ct("deleteSavedDraft"),ct("draftLocalNotice"),[
    {text:ct("photo"),onPress:sameEntry(confirmDeletePhotoDraft)},
    {text:ct("video"),onPress:sameEntry(confirmDeleteDraft)},
    {text:ft("Cancel"),style:"cancel"},
   ]))},
   {text:ft("Cancel"),style:"cancel"},
  ]);
 }
 const start=useCallback(async function start(){
  const epoch=generation.current;
  if(lock.current||!current(epoch))return "interrupted";
  lock.current=true;setBusy(true);setMessage("");
  const controller=new AbortController();entryAbort.current=controller;
  try{
   await verifyHoopCamEntry(supabase,owner,()=>current(epoch),undefined,controller.signal);
   if(!current(epoch))return "interrupted";
   // Keep an existing highlight until the replacement has been accepted.
   setOpen(captureEpoch.current.begin());
   return "opened";
  }catch{
   if(!current(epoch))return "interrupted";
   setMessage("Couldn’t open HoopCam. Tap Open HoopCam to try again.");
   return "failed";
  }
  finally{if(entryAbort.current===controller)entryAbort.current=null;lock.current=false;if(mounted.current)setBusy(false);}
 },[owner,current]);
 // Do not consume automatic opening until an authorized attempt finishes.
 // A focus or foreground interruption resumes it without a second tap.
 useEffect(()=>{
  if(!direct||uploadOnly||directReady||!accessVerified||!routeFocused||!foreground||busy||open!==null||invalid)return;
  const epoch=generation.current;
  void start().then(outcome=>{if(current(epoch)&&outcome!=="interrupted")setDirectReady(true);});
 },[accessVerified,busy,current,direct,directReady,foreground,invalid,open,routeFocused,start,uploadOnly]);
 async function highlightAction(action:"render"|"share",approvedRender=false){
  const epoch=generation.current,local=draft.current,receipt=brandedRef.current;
  if(purpose!=="highlight"||!highlightRendererAvailable()||!(action==="render"?approvedRender:consent)||!local||lock.current||!current(epoch))return;
  if(action==="share"&&(!receipt||receipt.sourceUri!==local||!brandToken.current))return;
  if(action==="render"&&receipt)return;
  const releaseSource=hoopCamPreviewLifetime.hold(local),releaseRender=receipt?hoopCamPreviewLifetime.hold(receipt.uri):undefined;
  const controller=new AbortController();uploadAbort.current=controller;
  playback.current?.pause();
  lock.current=true;setBusy(true);setMessage("");
  try{
   // Verify once before the native operation, then fence before and after it.
   const token=await readCurrentOwnerToken();
   if(action==="share"&&(!brandToken.current||!sameAuthSessionToken(brandToken.current,token)))throw Error("Session changed");
   const stillCurrent=async()=>{
    if(!current(epoch)||draft.current!==local)return false;
    const session=await readWithDeadline(()=>supabase.auth.getSession());
    return !session.error&&session.data.session?.user.id===owner&&session.data.session?.access_token===token&&current(epoch)&&draft.current===local;
   };
   let trim;
   try{trim=parseHoopCamTrim(trimStart,trimEnd);}catch{if(current(epoch))setMessage(ct("trimInvalid"));return;}
   try{validateHoopCamEdit({preset,caption:caption.trim(),filter,trim,speed,sticker,drawing,floatingText,spotlight});}catch(error){if(current(epoch))setMessage(error instanceof Error?error.message:"Invalid trim");return;}
   const scope={owner,role,paidMembership,purpose,consent:action==="render"?approvedRender:consent,stillCurrent,signal:controller.signal,...(preset!=="none"||caption.trim()||filter!=="original"||trim||speed!==100||sticker||drawing.length||floatingText||spotlight?{edit:{preset,caption:caption.trim(),filter,trim,speed,sticker,drawing,floatingText,spotlight}}:{})};
   if(action==="render"){
    const result=await renderPrivateHighlight(local,scope);
    if(!current(epoch)||draft.current!==local){discardPrivateHighlight(result);return;}
    brandedRef.current=result;brandToken.current=token;setBranded(result);setPlayhead({durationSeconds:0,currentSeconds:0});setMessage("Your highlight is ready to share.");
   }else if(receipt){
    await sharePrivateHighlight(receipt,scope);
    if(current(epoch))setMessage("Sharing window closed. HoopCheck does not automatically publish your video.");
   }
  }catch{if(current(epoch))setMessage("Branded export unavailable. Your recording is still here. Check account access and try again.");}
  finally{releaseRender?.();releaseSource();if(uploadAbort.current===controller)uploadAbort.current=null;lock.current=false;if(mounted.current)setBusy(false);}
 }
 async function readCurrentOwnerToken(){
  const epoch=generation.current;
  const proof=await readWithDeadline(()=>readStableMfaSession(supabase,owner));
  if(proof.assurance.required||!current(epoch))throw Error("Session changed.");
  return proof.token;
 }
 function retainPhoto(value:Photo){
  if(purpose!=="highlight"||!isCameraCacheFile(value.uri)||value.type!=="image/jpeg"||!Number.isSafeInteger(value.size)||value.size<=0||value.size>750000||privatePhoto.current?.uri===value.uri)return false;
  setRestoredReelDraft(null);discardPhoto();discard();discardBranded();setBranded(null);setConfirmedStoryReceipt(null);setStoryPendingReceipt(null);setUri(null);setDestination(null);setPublishCaption("");setPendingPublication(null);setConsent(false);
  privatePhoto.current=value;setPhoto(value);setPhotoCaption("");setMessage("");
  return true;
 }
 async function fromGallery(cameraEpoch?:number){
  const epoch=generation.current;
  if(purpose!=="highlight"||lock.current||(cameraEpoch!==undefined&&!captureEpoch.current.matches(cameraEpoch))||!current(epoch))return;
  const request=++galleryRevision.current;
  const active=()=>mounted.current&&galleryRevision.current===request&&focused.current&&!invalidated.current&&(cameraEpoch===undefined||captureEpoch.current.matches(cameraEpoch));
  lock.current=true;setBusy(true);setMessage("");
  let selected:Photo|null=null,retained=false;
  try{
   await readCurrentOwnerToken();
   selected=await choosePhoto();
   if(!selected||!active())return;
   // Android may briefly background this screen for its system picker.
   // A new authenticated foreground check is still required afterward.
   await waitForPhotoForeground(active);
   await readCurrentOwnerToken();
   if(active()){
    if(retainPhoto(selected)){retained=true;if(cameraEpoch!==undefined){captureEpoch.current.invalidate();setOpen(null);}}else throw Error(ct("photoFailed"));
   }
  }catch{if(active()){setMessage(ct("photoFailed"));if(cameraEpoch!==undefined)throw Error(ct("photoFailed"));}}
  finally{if(selected&&!retained&&selected.uri!==privatePhoto.current?.uri)discardCameraFile(selected.uri);lock.current=false;if(mounted.current)setBusy(false);}
 }
 function retainVideo(source:string){
  try{const video=prepareCameraVideo(source);if(video.uri===draft.current)return false;setRestoredReelDraft(null);discard();discardBranded();discardPhoto();setPhoto(null);setPhotoCaption("");setBranded(null);setConfirmedStoryReceipt(null);setStoryPendingReceipt(null);setConsent(false);setPreset("none");setCaption("");setFilter("original");setSpeed(100);setSticker(undefined);setDrawing([]);setFloatingText(undefined);setSpotlight(undefined);setTrimStart("");setTrimEnd("");clearEditHistory();setDestination(null);setPublishCaption("");setPendingPublication(null);draft.current=video.uri;captureEpoch.current.invalidate();setUri(video.uri);setPlayhead({durationSeconds:0,currentSeconds:0});setOpen(null);setMessage("");return true;}catch{return false;}
 }
 async function anyFromGallery(cameraEpoch?:number){
  const epoch=generation.current;
  if(purpose!=="highlight"||lock.current||(open!==null&&cameraEpoch===undefined)||(cameraEpoch!==undefined&&!captureEpoch.current.matches(cameraEpoch))||!current(epoch))return;
  const request=++galleryRevision.current;
  const active=()=>mounted.current&&galleryRevision.current===request&&focused.current&&!invalidated.current&&(cameraEpoch===undefined||captureEpoch.current.matches(cameraEpoch));
  lock.current=true;setBusy(true);setMessage("");
  let selected:Awaited<ReturnType<typeof chooseHoopCamAsset>>=null,temporary:File|null=null,retained=false;
  try{
   await readCurrentOwnerToken();
   if(reelDraft){
    const video=await chooseVideo();
    selected=video?{kind:"video",video}:null;
   }else selected=await chooseHoopCamAsset();
   if(!selected||!active())return;
   await waitForPhotoForeground(active);
   await readCurrentOwnerToken();
   if(!active())return;
   if(selected.kind==="photo"){
    if(!retainPhoto(selected.photo))throw Error("Photo unavailable");
    retained=true;captureEpoch.current.invalidate();setOpen(null);
   }else{
    const video=selected.video;
    if((video.type!=="video/mp4"&&video.type!=="video/quicktime")||!Number.isSafeInteger(video.durationMs)||video.durationMs!<=0||video.durationMs!>60000||!video.uri.startsWith("file://"))throw Error("Unsupported highlight clip");
    const source=guardNativeFileAccess(()=>new File(video.uri));
    if(!source.exists||source.size!==video.size)throw Error("Clip changed");
    temporary=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcam-import-"+randomUUID()+(video.type==="video/mp4"?".mp4":".mov")));
    if(temporary.exists){temporary=null;throw Error("Working copy already exists");}
    // The picker may have backgrounded the route; bind the actual import to
    // the newly verified foreground generation, not the prior picker epoch.
    const copyEpoch=generation.current;
    const copyActive=()=>active()&&current(copyEpoch);
    if(!await copyGalleryVideoForReview(source,temporary,video.size,copyAsync,copyActive,readCurrentOwnerToken)||!copyActive())return;
    if(!retainVideo(temporary.uri))throw Error("Clip unavailable");
    retained=true;
   }
  }catch{if(active()){setMessage("Choose a supported photo or MP4/MOV video up to 60 seconds and 50 MB.");if(cameraEpoch!==undefined)throw Error("Library selection failed");}}
  finally{
   if(selected?.kind==="photo"&&!retained&&selected.photo.uri!==privatePhoto.current?.uri)discardCameraFile(selected.photo.uri);
   if(temporary&&!retained)discardCameraFile(temporary.uri);
   lock.current=false;if(mounted.current)setBusy(false);
  }
 }
 const attemptedUpload=useRef(false);
 useEffect(()=>{
  if(!uploadOnly||attemptedUpload.current||!accessVerified||!routeFocused||!foreground||busy||invalid||lock.current||!current(generation.current))return;
  attemptedUpload.current=true;void anyFromGallery();
 },[uploadOnly,accessVerified,routeFocused,foreground,busy,invalid,current,anyFromGallery]);
 function accept(epoch:number,capture:NativeCapture){
  if(capture.kind==="photo"){
   if(reelDraft)return false;
   if(!current(generation.current)||!captureEpoch.current.matches(epoch)||!retainPhoto(capture.photo))return false;
   captureEpoch.current.invalidate();setOpen(null);return true;
  }
  if(capture.kind!=="video"||!current(generation.current)||!captureEpoch.current.matches(epoch)||!isCameraCacheFile(capture.video.uri))return false;
  return retainVideo(capture.video.uri);
 }
 async function authorizeFeed(receipt:HighlightRenderReceipt){
  const epoch=generation.current,local=draft.current;
  if(purpose!=="highlight"||!canWriteFeed||!publicationReceiptsEnabled||!consent||!local||receipt!==brandedRef.current||receipt.sourceUri!==local||!current(epoch))throw Error("HoopFeed access unavailable");
  const anchor=brandToken.current;
  const token=await readCurrentOwnerToken();
  if(!anchor||!sameAuthSessionToken(anchor,token))throw Error("Session changed");
  const stillCurrent=async()=>{
   if(!current(epoch)||draft.current!==local||brandedRef.current!==receipt||brandToken.current!==anchor)return false;
   const after=await readWithDeadline(()=>supabase.auth.getSession());
   return !after.error&&after.data.session?.user.id===owner&&after.data.session?.access_token===token&&current(epoch)&&brandedRef.current===receipt;
  };
  const video=await privateHighlightPublicationVideo(receipt,{owner,role,paidMembership,purpose,consent,stillCurrent});
  return {video,token};
 }
 async function submitVideoStory(receipt:HighlightRenderReceipt){
  const epoch=generation.current;
  if(!hoopCamStoriesAvailable||lock.current||!current(epoch)||!canWriteFeed||receipt!==brandedRef.current||!consent)return;
  const existing=storyUploads.current.get(receipt);
  if(existing?.confirmed){router.navigate({pathname:"/feed",params:{stories:"1"}});return;}
  const job=existing??{id:randomUUID(),confirmed:false};
  lock.current=true;setBusy(true);setMessage("Checking video before sending…");
  const controller=new AbortController(),release=hoopCamPreviewLifetime.hold(receipt.uri);
  const timer=setTimeout(()=>controller.abort(),180000);
  uploadAbort.current=controller;
  try{
   const {video,token}=await authorizeFeed(receipt);
   if(!current(epoch)||controller.signal.aborted)return;
   const input=validateStoryVideoInput({id:job.id,content_type:video.type,size:video.size,duration_ms:video.durationMs});
   storyUploads.current.set(receipt,job);setStoryPendingReceipt(receipt);
   setMessage("Sending privately for review…");
   await stageVideoStoryDraft(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online",
    process.env.EXPO_PUBLIC_SUPABASE_URL||"",owner,token,input,controller.signal,
    (url,headers,signal)=>uploadVideoFile(url,headers,video,signal),true,firstPartyMediaFetch);
   if(!current(epoch)||controller.signal.aborted||token!==await readCurrentOwnerToken()||!current(epoch)||controller.signal.aborted)return;
   job.confirmed=true;
   setConfirmedStoryReceipt(receipt);
   setMessage("Video received for review. It isn’t published yet.");
  }catch{if(current(epoch))setMessage(storyUploads.current.has(receipt)?"Upload not confirmed. Retry this same video or check HoopStories.":"This video couldn’t be prepared for HoopStories.");}
  finally{clearTimeout(timer);release();if(uploadAbort.current===controller)uploadAbort.current=null;lock.current=false;if(mounted.current)setBusy(false);}
 }
 function completeFeed(postId?:string|null,tagAfter=false){
   const id=reelSourceHint(postId);
   if(!current(generation.current))return false;
   if(id)stageFeedCameraReceipt(owner,id);
   if(id&&tagAfter)router.navigate({pathname:"/feed",params:{post:id,tagPost:"1"}});
   else if(storyEntry&&!id)router.navigate({pathname:"/feed",params:{stories:"1"}});
   else if(fromFeed&&router.canGoBack())router.back();
   else router.navigate("/feed");
   clear();
   return true;
  }
  const holdPlayback=useCallback((handle:HoopCamPreviewHandle|null)=>{playback.current=handle;},[]);
  const accessPending=<View style={{flex:1,padding:t.spacing.lg,gap:12,backgroundColor:t.background}}><Text accessibilityRole="alert" style={{color:t.foreground}}>{validating?"Checking account…":"Reconnect and verify access to continue your private draft."}</Text><Button secondary disabled={validating} onPress={retryAccess}>Retry account access</Button></View>;
 if(invalid)return <Text accessibilityRole="alert" style={{color:t.muted,padding:20}}>Your account changed. Reopen this screen.</Text>;
 const tools:{id:StudioTool;label:string;icon:ComponentProps<typeof Ionicons>["name"];available:boolean}[]=[
  {id:"looks",label:ct("looks"),icon:"color-palette-outline",available:hoopCamFiltersAvailable()},
  {id:"timing",label:ft("Trim clip"),icon:"cut-outline",available:hoopCamTrimAvailable()||hoopCamSpeedAvailable()},
  {id:"text",label:ct("textLabel"),icon:"text-outline",available:hoopCamTextAvailable()},
  {id:"drawing",label:ct("draw"),icon:"brush-outline",available:hoopCamDrawingAvailable()},
  {id:"stickers",label:ct("stickers"),icon:"happy-outline",available:hoopCamStickersAvailable()},
  {id:"spotlight",label:hoopCamTitle("spotlight"),icon:"locate-outline",available:hoopCamSpotlightAvailable()},
  {id:"titles",label:ct("titles"),icon:"basketball-outline",available:true}
 ];
 const confirmRender=()=>{
  const epoch=generation.current,original=draft.current;
  if(!original||!current(epoch)||lock.current)return;
  Alert.alert(hoopCamStudioText(language,"next"),ct("exportAsk"),[
   {text:ft("Cancel"),style:"cancel"},
   {text:ct("createHighlight"),onPress:()=>{
    if(draft.current!==original||!current(epoch)||lock.current)return;
    setConsent(true);setTool(null);void highlightAction("render",true);
   }},
  ]);
 };
 const confirmDiscardRecording=()=>{Alert.alert(ft("Discard recording"),"Discard the current recording and edits?",[{text:ct("closeCamera"),style:"cancel"},{text:ft("Discard recording"),style:"destructive",onPress:returnToCapture}]);};
 const studioToolsEnabled=hoopCamEditorAvailable();
 const visibleTools=tools.filter(item=>item.available);
 const activeTool=visibleTools.find(item=>item.id===tool)?.id??(studioToolsEnabled?null:visibleTools[0]?.id??"titles");
 const canUseReelDestination=purpose==="highlight"&&role==="player"&&canWriteFeed&&publicationReceiptsEnabled&&nativeReelSubmissionsEnabled;
 const canCreateReel=canUseReelDestination&&!!branded&&hoopCamReelSourceEligible(branded);
 const cameraModal=accessVerified&&open!==null?<HoopCheckCamera key={open} hintOwner={owner} videoOnly={reelDraft} onClose={()=>{if(captureEpoch.current.matches(open)){captureEpoch.current.invalidate();setOpen(null);if(direct&&!privatePhoto.current&&!draft.current)leaveCapture();}}} onCapture={capture=>accept(open,capture)} onOpenDrafts={direct?reelDraft?leaveCapture:openDrafts:undefined} onOpenGallery={purpose==="highlight"?(()=>anyFromGallery(open)):undefined}/>:null;
 // The native modal must not unmount review; cancellation keeps the original edits.
 if(photo&&purpose==="highlight")return <View style={{flex:1,backgroundColor:t.background}}>{!accessVerified?accessPending:null}<HoopCamPhotoStudio key={photo.uri} photo={photo} owner={owner} canPublish={canWriteFeed&&publicationReceiptsEnabled} token={readCurrentOwnerToken}
  openingCamera={busy||open!==null} preferStory={storyEntry} cameraError={message} suspended={!accessVerified||!foreground||!routeFocused} caption={photoCaption} onCaption={setPhotoCaption} onSaveDraft={async edited=>{const epoch=generation.current;await savePrivatePhotoDraft(owner,edited,photoCaption,()=>current(epoch));}} onRetake={()=>void start()} onChoosePhoto={()=>void fromGallery()} onExit={returnToCapture} onPublished={postId=>completeFeed(postId)}/>{cameraModal}</View>;
 const canUseFeedDestination=purpose==="highlight"&&canWriteFeed&&publicationReceiptsEnabled;
 const canUseStoryDestination=canUseFeedDestination&&hoopCamStoriesAvailable&&!!branded&&hoopCamReelSourceEligible(branded);
 if(branded&&purpose==="highlight"&&!reelDraft){
  // Rendering is local-only; it opens the decision screen but starts no transfer.
  const selected=destination==="reels"&&canCreateReel?"reels":destination==="story"&&canUseStoryDestination?"story":canUseFeedDestination?"feed":null;
  const storyLocked=storyPendingReceipt===branded;
  return <>{!accessVerified?accessPending:null}<HoopCamFeedPublisher key={branded.uri} owner={owner} receipt={branded} active={accessVerified&&foreground&&routeFocused} destination={selected}
   canFeed={canUseFeedDestination} canReel={canCreateReel} canStory={canUseStoryDestination} onDestination={value=>{if(!lock.current&&!pendingPublication&&!storyLocked)setDestination(value);}}
   claimAction={()=>{if(lock.current||!current(generation.current))return false;lock.current=true;setBusy(true);return true;}} releaseAction={()=>{lock.current=false;if(mounted.current)setBusy(false);}} actionBusy={busy} actionMessage={message} storyLocked={storyLocked} storyConfirmed={confirmedStoryReceipt===branded}
   onStory={()=>void submitVideoStory(branded)} onSavePrivate={()=>void draftAction("save")} onShareOutside={()=>void highlightAction("share")}
   caption={publishCaption} setCaption={setPublishCaption} pendingId={pendingPublication} onReserved={setPendingPublication} authorize={()=>authorizeFeed(branded)} authorizeRecovery={readCurrentOwnerToken} onClose={()=>{if(lock.current||pendingPublication||storyLocked)return;discardBranded();setBranded(null);setConfirmedStoryReceipt(null);setStoryPendingReceipt(null);setDestination(null);setMessage("");setPlayhead({durationSeconds:0,currentSeconds:0});}} onPublished={(postId,tagAfter)=>{const id=reelSourceHint(postId);if(!id||!current(generation.current))return false;if(selected==="feed")return completeFeed(id,tagAfter);router.navigate({pathname:"/account/creator-studio",params:{post:id}});clear();setMessage(reelEditorText(language,"publishedSafety"));return true;}}/></>;
 }

  if(!accessVerified)return accessPending;
  if(uri){
   const source=branded?.uri??uri;
   const previewKey=source+":"+previewVersion;
   const previewFailed=failedPreview===previewKey;
   const loaded=foreground&&routeFocused&&open===null;
   const interactiveTool=!branded&&(activeTool==="drawing"||activeTool==="text"||activeTool==="spotlight"||(activeTool==="stickers"&&advancedOverlay&&!!sticker));
   const renderStudio=(overlay:ReactNode,controls:ReactNode)=><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,backgroundColor:"#090909"}}>
    <View onLayout={({nativeEvent:{layout}})=>setCanvas(old=>old.width===layout.width&&old.height===layout.height?old:{width:layout.width,height:layout.height})} style={{position:"absolute",top:0,bottom:0,left:0,right:0,backgroundColor:"#090909",justifyContent:"center",alignItems:"center",overflow:"hidden"}}>
     <View style={{width:previewWidth,height:previewHeight,backgroundColor:"#090909"}}>
      {loaded?<HoopCamVideoPreview key={previewKey} uri={source} editing={!branded} fill={!fitVideo} hideControls={interactiveTool||busy} onFailure={()=>setFailedPreview(previewKey)} onPlayback={value=>setPlayhead(old=>old.durationSeconds===value.durationSeconds&&(activeTool!=="timing"||old.currentSeconds===value.currentSeconds)?old:value)} onHandle={holdPlayback}/>:null}
      {loaded&&!branded?<HoopCamPreviewLayers width={previewWidth} filter={filter} sticker={sticker} drawing={activeTool==="drawing"?[]:drawing} floatingText={floatingText} preset={preset} caption={caption}/>:null}
      {loaded?overlay:null}
      {loaded&&!branded&&advancedOverlay&&activeTool==="stickers"&&sticker?<HoopCamStickerDrag width={previewWidth} height={previewHeight} busy={busy} value={sticker} onChange={setSticker}/>:null}
     </View>
     <View pointerEvents="box-none" style={{position:"absolute",top:insets.top+8,left:10,right:10,flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:4}}>
      <Pressable accessibilityRole="button" accessibilityLabel={ft("Cancel")} disabled={busy} onPress={confirmDiscardRecording} style={{minHeight:44,minWidth:44,borderRadius:22,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={22} color="#fff"/></Pressable>
      <View pointerEvents="box-none" style={{flexDirection:"row",alignItems:"center",gap:4}}>
       {previewFailed?<Pressable accessibilityRole="button" accessibilityLabel={ft("Retry video")} disabled={busy} onPress={()=>{setFailedPreview(null);setPlayhead({durationSeconds:0,currentSeconds:0});setPreviewVersion(v=>v+1);}} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="refresh-outline" size={22} color="#fff"/></Pressable>:null}
       <Pressable accessibilityRole="button" accessibilityLabel={fitVideo?"Fill screen":"Fit entire video"} onPress={()=>setFitVideo(value=>!value)} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name={fitVideo?"expand-outline":"contract-outline"} size={20} color="#fff"/></Pressable>
       <Pressable accessibilityRole="button" accessibilityLabel="Record replacement" disabled={busy||open!==null} onPress={()=>void start()} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="videocam-outline" size={22} color="#fff"/></Pressable>
      </View>
     </View>
    </View>
    <View pointerEvents="box-none" style={{marginTop:"auto"}}>
    {!branded&&studioToolsEnabled?<HoopCamEditorToolRail tools={visibleTools} selected={activeTool}
     rtl={nativeDirection(language)==="rtl"} blocked={busy} onTool={id=>{setTool(previous=>previous===id?null:id);haptic("tab");}}
     undo={{label:ct("undoDrawing"),enabled:editHistory.past.length>0,run:()=>{editDispatch({type:"undo"});haptic("tab");}}}
     redo={{label:hoopCamStudioText(language,"redo"),enabled:editHistory.future.length>0,run:()=>{editDispatch({type:"redo"});haptic("tab");}}}/>:null}
    {activeTool&&controls?<ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} style={{flexGrow:0,maxHeight:Math.max(72,Math.min(150,height*.18))}} contentContainerStyle={{gap:8,paddingHorizontal:14,paddingVertical:8,direction:nativeDirection(language)}}>{controls}</ScrollView>:null}
    <GlassSurface navigation branded style={{paddingHorizontal:12,paddingTop:8,paddingBottom:Math.max(insets.bottom,8),gap:8}}>
     {previewFailed?<Text accessibilityRole="alert" style={{color:t.foreground}}>{ft("This video couldn’t open. Try again.")}</Text>:null}
     {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
     {!branded&&loaded&&reelDraft&&restoredReelDraft?.uri===uri?<ReelDraftPublishGate draftId={restoredReelDraft.id} draftCaption={{value:publishCaption,onChange:setPublishCaption,label:ft("What’s on your mind?"),disabled:busy||!accessVerified}}/>:null}
     {!branded?<View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",gap:6}}>
       {reelDraft||message&&consent?<Button secondary disabled={busy||open!==null} onPress={()=>void draftAction("save")}>{ct("saveDraft")}</Button>:null}{!reelDraft?<Button disabled={busy||!loaded||previewFailed} onPress={confirmRender}>{busy?ct("rendering"):hoopCamStudioText(language,"next")}</Button>:null}
      </View>:null}
    </GlassSurface>
    </View>
    {cameraModal}
   </KeyboardAvoidingView>;
   const common={width:previewWidth,height:previewHeight,busy:busy||!foreground||!routeFocused||open!==null};
   const standardControls=branded?null:<View style={{gap:8}}>     {activeTool==="stickers"&&hoopCamStickersAvailable()?<View style={{gap:8}}>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ct("stickers")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
       <Pressable accessibilityRole="button" accessibilityState={{selected:!sticker,disabled:busy}} disabled={busy} onPress={()=>setSticker(undefined)} style={{padding:12,borderWidth:1,borderRadius:16,borderColor:!sticker?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct("none")}</Text></Pressable>
       {(advancedOverlay?[...HOOPCAM_STICKERS,...HOOPCAM_EMOJI_STICKERS]:HOOPCAM_STICKERS).map(option=><Pressable key={option.id} accessibilityRole="button" accessibilityState={{selected:sticker?.id===option.id,disabled:busy}} disabled={busy} onPress={()=>setSticker(old=>({id:option.id,position:old?.position??"middle"}))} style={{padding:12,borderRadius:16,borderWidth:2,borderColor:sticker?.id===option.id?t.accent:t.border,backgroundColor:"#18202c"}}><Text style={{color:"#fff",fontWeight:"900"}}>{option.label}</Text></Pressable>)}
      </ScrollView>
      {sticker?<>
      <View style={{flexDirection:"row",gap:6,flexWrap:"wrap"}}>{HOOPCAM_STICKER_POSITIONS.map(position=><Pressable key={position} accessibilityRole="button" accessibilityLabel={ct(position)} accessibilityState={{selected:sticker.position===position,disabled:busy}} disabled={busy} onPress={()=>setSticker(old=>old?{...old,position}:old)} style={{padding:10,borderWidth:1,borderRadius:12,borderColor:sticker.position===position?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct(position)}</Text></Pressable>)}</View></>:null}
     </View>:null}
     {activeTool==="timing"&&hoopCamSpeedAvailable()?<View style={{gap:8}}>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ft("Playback speed")}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
       {HOOPCAM_SPEEDS.map(option=><Pressable key={option} accessibilityRole="button" accessibilityLabel={ft("Playback speed")+" "+formatNativeNumber(language,option/100)+"×"} accessibilityState={{selected:speed===option,disabled:busy}} disabled={busy} onPress={()=>setSpeed(option)} style={{borderWidth:1,borderColor:speed===option?t.accent:t.border,borderRadius:22,paddingVertical:12,paddingHorizontal:16}}><Text style={{color:speed===option?t.accent:t.foreground,fontWeight:"700"}}>{formatNativeNumber(language,option/100)}×</Text></Pressable>)}
      </View>
     </View>:null}
     {activeTool==="timing"&&hoopCamTrimAvailable()?<View style={{gap:8}}>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ft("Trim clip")}</Text>
      {playhead.durationSeconds>=.5?<HoopCamTrimTimeline durationSeconds={playhead.durationSeconds} currentSeconds={playhead.currentSeconds}
       start={trimStart} end={trimEnd} busy={common.busy} onTrimChange={(start,end)=>{setTrimStart(start);setTrimEnd(end);}}
       onSeek={seconds=>playback.current?.seek(seconds)}/>:<><Text style={{color:t.muted}}>Enter the start and end in seconds, or leave both blank to keep the full clip.</Text>
      <View style={{flexDirection:stackActions?"column":"row",gap:10}}>
       <View style={{flex:stackActions?undefined:1,minWidth:0,gap:4}}><Text style={{color:t.foreground}}>{ct("trimStart")}</Text><TextInput accessibilityLabel={ct("trimStart")} keyboardType="decimal-pad" maxLength={6} editable={!busy} value={trimStart} onChangeText={setTrimStart} placeholder="0" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:12}}/></View>
       <View style={{flex:stackActions?undefined:1,minWidth:0,gap:4}}><Text style={{color:t.foreground}}>{ct("trimEnd")}</Text><TextInput accessibilityLabel={ct("trimEnd")} keyboardType="decimal-pad" maxLength={6} editable={!busy} value={trimEnd} onChangeText={setTrimEnd} placeholder="12" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:12}}/></View>
      </View>
      </>}
       <Button secondary disabled={busy} onPress={()=>{setTrimStart("");setTrimEnd("");}}>{ct("fullRecording")}</Button>
     </View>:null}
     {activeTool==="looks"&&hoopCamFiltersAvailable()?<>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ct("looks")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10}}>
       {HOOPCAM_FILTERS.map(option=><Pressable key={option.id} accessibilityRole="button" accessibilityLabel={option.label+" color look"} accessibilityState={{selected:filter===option.id,disabled:busy}} disabled={busy} onPress={()=>setFilter(option.id)} style={{width:92,alignItems:"center",gap:6,padding:6,borderWidth:2,borderRadius:14,borderColor:filter===option.id?t.accent:t.border}}><View style={{width:64,height:48,borderRadius:8,backgroundColor:option.swatch}}/><Text style={{color:t.foreground,fontSize:12,textAlign:"center"}}>{option.label}</Text></Pressable>)}
      </ScrollView>
     </>:null}
     {activeTool==="titles"?<>
     <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ct("titles")}</Text>
     <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:8}}>
      {HOOPCAM_PRESETS.map(option=><Pressable key={option.id} accessibilityRole="button" accessibilityState={{selected:preset===option.id,disabled:busy}} disabled={busy} onPress={()=>{if(option.id!==preset&&(option.id==="scoreboard"||option.id==="stats"))setCaption("");setPreset(option.id);}} style={{borderWidth:1,borderColor:preset===option.id?t.accent:t.border,borderRadius:22,paddingVertical:12,paddingHorizontal:16}}><Text style={{color:preset===option.id?t.accent:t.foreground,fontWeight:"700"}}>{option.label}</Text></Pressable>)}
     </ScrollView>
     {(preset==="scoreboard"||preset==="stats")?<HoopCamBasketballOverlay key={preset} kind={preset} busy={busy} onApply={setCaption}/>:null}
     <Text style={{color:t.muted}}>Add a short player, team or game caption (40 characters). Scores and statistics are entered by you, not verified game data.</Text>
     <Text style={{color:t.muted}}>{ct(hoopCamUnicodeAvailable()?"unicodeNotice":"asciiNotice")}</Text>
     <TextInput accessibilityLabel={ct("highlightCaption")} editable={!busy} value={caption} maxLength={40} onChangeText={value=>setCaption(cleanHoopCamOverlayText(value,hoopCamUnicodeAvailable()))} placeholder="e.g. #23 | 24 PTS" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:12}}/>

     </>:null}</View>;
   if(branded)return renderStudio(null,null);
   // Keep the canvas in one React position while switching tools. The
   // selected tool contributes only its gesture layer and controls.
   return <HoopCamDrawingEditor key={uri} {...common} enabled={activeTool==="drawing"&&!branded} strokes={drawing} onChange={setDrawing} renderStudio={(draw,drawTools)=><HoopCamTextEditor {...common} active={activeTool==="text"} value={floatingText} onChange={setFloatingText} renderStudio={(text,textTools)=><HoopCamSpotlightEditor {...common} duration={playhead.durationSeconds} seek={seconds=>playback.current?.seek(seconds)} value={spotlight} onChange={setSpotlight} renderStudio={(spot,spotTools)=>renderStudio(activeTool==="drawing"?draw:activeTool==="text"?text:activeTool==="spotlight"?spot:null,activeTool==="drawing"?drawTools:activeTool==="text"?textTools:activeTool==="spotlight"?spotTools:standardControls)}/>}/>}/>;
  }
  if(resumePhotoDraft)return <View style={{flex:1,justifyContent:"center",padding:t.spacing.lg,gap:12,backgroundColor:t.background}}>
   <Text accessibilityRole={message?"alert":"text"} style={{color:t.foreground}}>{message||ft("Opening your saved draft…")}</Text>
   {message?<Button secondary disabled={busy} onPress={()=>void photoDraftAction("restore")}>{ft("Try again")}</Button>:null}
   <Button secondary onPress={leaveCapture}>{ft("Back to Studio")}</Button>
  </View>;
  if(reelDraft&&resumeSavedDraft)return <View style={{flex:1,justifyContent:"center",padding:t.spacing.lg,gap:12,backgroundColor:t.background}}>
   <Text accessibilityRole={message?"alert":"text"} style={{color:t.foreground}}>{message||ft("Opening your saved draft…")}</Text>
   {message?<Button secondary disabled={busy} onPress={()=>void draftAction("restore")}>{ft("Try again")}</Button>:null}
   <Button secondary onPress={leaveCapture}>{ft("Back to Studio")}</Button>
  </View>;
  if(direct&&uploadOnly)return <View style={{flex:1,justifyContent:"center",padding:t.spacing.lg,gap:12,backgroundColor:t.background}}>{message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}<Button disabled={busy||!foreground||!routeFocused} onPress={()=>void anyFromGallery()}>{ct("video")}</Button><Button secondary onPress={leaveCapture}>{ft("Back to Studio")}</Button></View>;
  if(direct)return <View style={{flex:1,backgroundColor:"#090909",paddingTop:insets.top+8,paddingHorizontal:12}}>
   <Pressable accessibilityRole="button" accessibilityLabel={ft("Go back")} onPress={leaveCapture} style={{width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={24} color="#fff"/></Pressable>
   {open===null?(message?<View style={{flex:1,justifyContent:"center",gap:12}}><Text accessibilityRole="alert" style={{color:"#fff",textAlign:"center"}}>{message}</Text><Button disabled={busy||!foreground||!routeFocused} onPress={()=>void start()}>Open HoopCam</Button></View>:busy||!directReady?<View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{flex:1,justifyContent:"center",alignItems:"center"}}><BrandMark size={44}/></View>:<View style={{flex:1,justifyContent:"center"}}><Button disabled={!foreground||!routeFocused} onPress={()=>void start()}>Open HoopCam</Button></View>):null}
   {cameraModal}
  </View>;
  return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{direction:nativeDirection(language),padding:t.spacing.lg,paddingTop:immersiveEditor?insets.top+t.spacing.lg:t.spacing.lg,paddingBottom:120,gap:t.spacing.lg}}>
   <GlassCard style={{gap:10}}>
    <Button disabled={busy||open!==null} onPress={()=>void start()}>{busy?ft("Loading…"):"Open HoopCam"}</Button>
    <Button secondary disabled={busy||open!==null} onPress={()=>void anyFromGallery()}>{messagingCopy(language).photos}</Button>
    <Button secondary disabled={busy||open!==null} onPress={()=>void draftAction("restore")}>{ct("resumeDraft")}</Button>
    <Button secondary disabled={busy||open!==null} onPress={confirmDeleteDraft}>{ct("deleteSavedDraft")}</Button>
    <Button secondary disabled={busy||open!==null} onPress={()=>void photoDraftAction("restore")}>{ct("resumeDraft")} · {ct("photo")}</Button>
    <Button secondary disabled={busy||open!==null} onPress={()=>Alert.alert(hoopCamStudioText(language,"deletePhotoDraft"),ct("deleteDraftConfirm"),[{text:ft("Cancel"),style:"cancel"},{text:ft("Delete"),style:"destructive",onPress:()=>void photoDraftAction("delete")}])}>{hoopCamStudioText(language,"deletePhotoDraft")}</Button>
    <Text style={{color:t.muted}}>{ct("draftLocalNotice")}</Text>
    {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
   </GlassCard>
   {cameraModal}
  </ScrollView>;
}
