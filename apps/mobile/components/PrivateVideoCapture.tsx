import { nativeNavigationText } from "../src/native/navigationCopy";
import {socialSurfaceLayout} from "../src/native/socialSurfaceLayout";
import {nativeDirection} from "../src/native/languageCopy";
import {socialFeedbackText,type SocialFeedbackKey} from "../../../lib/mobile-copy/social-feedback-copy";
import {socialAccessText} from "../../../lib/mobile-copy/social-access-copy";
import {reelEditorText} from "../../../lib/mobile-copy/reel-editor-copy";
import {messagingCopy} from "../../../lib/mobile-copy/messaging-copy";
import {HoopCamPhotoStudio} from "./HoopCamPhotoStudio";
import {choosePhoto,chooseVideo,type Photo} from "../src/native/mediaSelection";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import {useCallback,useEffect,useRef,useState} from "react";
import {Alert,AppState,Platform,ScrollView,Text,TextInput,Pressable,View,useWindowDimensions} from "react-native";
import {File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {hoopCamUnicodeAvailable,highlightRendererAvailable,hoopCamEditorAvailable,hoopCamFiltersAvailable,hoopCamTrimAvailable,hoopCamSpeedAvailable,hoopCamStickersAvailable,hoopCamDrawingAvailable,hoopCamTextAvailable,hoopCamSpotlightAvailable,renderPrivateHighlight,sharePrivateHighlight,privateHighlightPublicationVideo,discardPrivateHighlight} from "../src/native/highlightExport";
import type {HighlightRenderReceipt} from "../src/native/highlightExportPolicy";
import {nativeVerificationSubmissionEnabled,requestVerificationUpload,verificationStagingBucket,awaitVerificationOperation} from "../src/native/verificationVideoSubmission";
import {useFocusEffect,useRouter} from "expo-router";
import {Button,GlassCard} from "../src/primitives";
import {GlassSurface} from "./GlassSurface";
import {BrandLogo} from "./BrandLogo";
import {Ionicons} from "@expo/vector-icons";
import type {ComponentProps} from "react";

type StudioTool="looks"|"timing"|"text"|"drawing"|"stickers"|"spotlight"|"titles";
import {useEntryTheme} from "../src/theme";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {nativeCameraEnabled,discardCameraFile,isCameraCacheFile,prepareCameraVideo,type NativeCapture} from "../src/native/cameraCapture";
import {privateCaptureAllowed,createCaptureEpoch,type PrivateCapturePurpose} from "../src/native/privateVideoCapture";
import {HoopCheckCamera} from "./HoopCheckCamera";
import {FeedVideo} from "./FeedVideo";
import {HoopCamPreviewLayers} from "./HoopCamPreviewLayers";
import {HoopCamFeedPublisher} from "./HoopCamFeedPublisher";
import {nativeReelSubmissionsEnabled} from "../src/native/reelSubmissions";
import {reelSourceHint,hoopCamReelSourceEligible} from "../src/native/reelSubmissionReceipts";
import {publicationReceiptsEnabled} from "../src/native/publicationReceipt";
import {HoopCamDrawingEditor} from "./HoopCamDrawingEditor";
import {HoopCamTextEditor} from "./HoopCamTextEditor";
import {HoopCamSpotlightEditor} from "./HoopCamSpotlightEditor";
import {HoopCamBasketballOverlay} from "./HoopCamBasketballOverlay";
import {hoopCamTitle,cleanHoopCamOverlayText,HOOPCAM_PRESETS,HOOPCAM_FILTERS,HOOPCAM_SPEEDS,HOOPCAM_STICKERS,HOOPCAM_STICKER_POSITIONS,validateHoopCamEdit,parseHoopCamTrim,type HoopCamPreset,type HoopCamFilter,type HoopCamSpeed,type HoopCamSticker,type HoopCamStroke,type HoopCamFloatingText,type HoopCamPoint} from "../src/native/hoopCamEdit";
import {supabase} from "../src/lib/supabase";
import {waitForPhotoForeground} from "../src/native/cameraForeground";
import {readWithDeadline} from "../src/native/readDeadline";
import {savePrivateHoopCamDraft,restorePrivateHoopCamDraft,deletePrivateHoopCamDraft} from "../src/native/privateHoopCamDraft";

export function PrivateVideoCapture({purpose,direct=false}:{purpose:PrivateCapturePurpose;direct?:boolean}){
 const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
 const {language}=useNativeLanguage();
 const offerUpgrade=purpose==="highlight"&&account?.tier==="free"&&account.hasPaidMembership===false&&privateCaptureAllowed("highlight",account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,true)&&highlightRendererAvailable();
 if(loading&&!account)return <View style={{flex:1,padding:20,backgroundColor:t.background}}><Text style={{color:t.foreground}}>Checking account…</Text><Button secondary onPress={retry}>Retry account access</Button></View>;
 if(!account||!privateCaptureAllowed(purpose,account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true))return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg}}><GlassCard style={{gap:t.spacing.md}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Private video capture is unavailable for this account or release.</Text><Text style={{...t.type.body,color:t.muted}}>Recording and uploads remain unavailable until access is verified.</Text>{offerUpgrade?<Button onPress={()=>router.push("/membership")}>{nativeNavigationText(language,"Membership")}</Button>:null}<Button secondary onPress={()=>router.replace("/account")}>Back to account</Button></GlassCard></ScrollView>;
 if(purpose==="highlight"&&!highlightRendererAvailable())return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text accessibilityRole="alert" style={{color:t.foreground}}>Branded highlight export is unavailable on this device. No original video will be recorded for export.</Text><Button secondary onPress={()=>router.replace("/settings")}>Back to settings</Button></View>;
 return <CaptureContent key={account.user.id+":"+purpose} owner={account.user.id} role={account.user.accountType} paidMembership={account.hasPaidMembership===true} purpose={purpose} direct={direct&&purpose==="highlight"} canWriteFeed={account.features.canWriteHoopFeed===true}/>;
}
function CaptureContent({owner,role,paidMembership,purpose,direct,canWriteFeed}:{owner:string;role:string;paidMembership:boolean;purpose:PrivateCapturePurpose;direct:boolean;canWriteFeed:boolean}){
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
  const feedback=(key:SocialFeedbackKey)=>socialFeedbackText(language,key);
 const t=useEntryTheme(),router=useRouter();
 const {height,width,fontScale}=useWindowDimensions();
 const {stackActions}=socialSurfaceLayout(width,height,fontScale);
 const previewWidth=Math.min(360,Math.max(120,width-40),Math.max(160,height*.62)*9/16),previewHeight=previewWidth*16/9;
 const [preset,setPreset]=useState<HoopCamPreset>("none"),[caption,setCaption]=useState(""),[filter,setFilter]=useState<HoopCamFilter>("original");
 const [spotlight,setSpotlight]=useState<HoopCamPoint[]|undefined>(undefined);
 const [floatingText,setFloatingText]=useState<HoopCamFloatingText|undefined>(undefined);
 const [drawing,setDrawing]=useState<HoopCamStroke[]>([]);
 const [sticker,setSticker]=useState<HoopCamSticker|undefined>(undefined);
 const [speed,setSpeed]=useState<HoopCamSpeed>(100);
 const [trimStart,setTrimStart]=useState(""),[trimEnd,setTrimEnd]=useState("");
 const [photo,setPhoto]=useState<Photo|null>(null);
 const privatePhoto=useRef<Photo|null>(null);
 const galleryRevision=useRef(0);
 const discardPhoto=useCallback(()=>{const file=privatePhoto.current;privatePhoto.current=null;if(file)discardCameraFile(file.uri);},[]);
 const [directReady,setDirectReady]=useState(!direct);
 const triedDirect=useRef(false);
 const [open,setOpen]=useState<number|null>(null),[uri,setUri]=useState<string|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[invalid,setInvalid]=useState(false);
 const [consent,setConsent]=useState(false),[submitted,setSubmitted]=useState(false),[uploadAttempted,setUploadAttempted]=useState(false);
 const [previewVersion,setPreviewVersion]=useState(0);
 const [tool,setTool]=useState<StudioTool|null>(null);
 const [destination,setDestination]=useState<"feed"|"reels"|null>(null);
 const [publishCaption,setPublishCaption]=useState("");
 const [pendingPublication,setPendingPublication]=useState<string|null>(null);
 const [branded,setBranded]=useState<HighlightRenderReceipt|null>(null);
 const brandedRef=useRef<HighlightRenderReceipt|null>(null),brandToken=useRef<string|null>(null);
 const uploadAbort=useRef<AbortController|null>(null),attempted=useRef(false);
 const draft=useRef<string|null>(null),focused=useRef(false),generation=useRef(0),captureEpoch=useRef(createCaptureEpoch()),lock=useRef(false),invalidated=useRef(false),mounted=useRef(true);
 const discard=useCallback(()=>{const previous=draft.current;draft.current=null;if(previous)discardCameraFile(previous);},[]);
 const discardBranded=useCallback(()=>{const previous=brandedRef.current;brandedRef.current=null;brandToken.current=null;if(previous)discardPrivateHighlight(previous);},[]);
 const clear=useCallback(()=>{galleryRevision.current++;generation.current++;uploadAbort.current?.abort();captureEpoch.current.invalidate();discard();discardBranded();discardPhoto();setPhoto(null);setBranded(null);setDestination(null);setPublishCaption("");setPendingPublication(null);setPreset("none");setCaption("");setFilter("original");setSpeed(100);setSticker(undefined);setDrawing([]);setFloatingText(undefined);setSpotlight(undefined);setTrimStart("");setTrimEnd("");setUri(null);setOpen(null);setMessage("");setConsent(false);setSubmitted(false);attempted.current=false;setUploadAttempted(false);},[discard,discardBranded,discardPhoto]);
 useFocusEffect(useCallback(()=>{focused.current=true;return()=>{focused.current=false;clear();};},[clear]));
 useEffect(()=>{
  mounted.current=true;
  const app=AppState.addEventListener("change",state=>{
   if(state!=="background")return;
   if(purpose!=="highlight"){clear();return;}
   // Interrupt active work, but keep the private recording and edits in this
   // mounted screen. Account changes, explicit discard and leaving still clear.
   generation.current++;uploadAbort.current?.abort();captureEpoch.current.invalidate();setOpen(null);
  });
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==owner){invalidated.current=true;clear();setInvalid(true);}});
  return()=>{mounted.current=false;generation.current++;uploadAbort.current?.abort();captureEpoch.current.invalidate();discard();discardBranded();discardPhoto();app.remove();subscription.unsubscribe();};
 },[owner,purpose,clear,discard,discardBranded,discardPhoto]);
 const current=useCallback((epoch:number)=>mounted.current&&focused.current&&!invalidated.current&&AppState.currentState==="active"&&generation.current===epoch,[]);
 async function draftAction(action:"save"|"restore"|"delete"){
  const epoch=generation.current,local=draft.current;
  if(purpose!=="highlight"||lock.current||!current(epoch)||(action==="save"&&!local)||(action==="restore"&&local))return;
  lock.current=true;setBusy(true);setMessage("");
  const valid=()=>current(epoch);
  try{
   if(action==="save"&&local){
    const edit=validateHoopCamEdit({preset,caption,filter,trim:parseHoopCamTrim(trimStart,trimEnd),speed,sticker,drawing,floatingText,spotlight});
    await savePrivateHoopCamDraft(owner,local,edit,valid);
    if(valid())setMessage(ct("draftSaved"));
   }else if(action==="restore"){
    const restored=await restorePrivateHoopCamDraft(owner,valid);
    if(!restored){if(valid())setMessage(ct("noSavedDraft"));return;}
    if(!valid()||draft.current){discardCameraFile(restored.uri);return;}
    const edit=restored.edit;draft.current=restored.uri;setUri(restored.uri);setPreset(edit.preset);setCaption(edit.caption);setFilter(edit.filter??"original");setSpeed(edit.speed??100);setSticker(edit.sticker);setDrawing(edit.drawing??[]);setFloatingText(edit.floatingText);setSpotlight(edit.spotlight);setTrimStart(edit.trim?String(edit.trim.startMs/1000):"");setTrimEnd(edit.trim?String(edit.trim.endMs/1000):"");setConsent(false);setMessage("");
   }else if(action==="delete"){
    await deletePrivateHoopCamDraft(owner,valid);if(valid())setMessage(ct("draftDeleted"));
   }
  }catch{if(valid())setMessage(ct("draftFailed"));}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 function confirmDeleteDraft(){Alert.alert(ct("deleteSavedDraft"),ct("deleteDraftConfirm"),[{text:ct("closeCamera"),style:"cancel"},{text:ct("deleteSavedDraft"),style:"destructive",onPress:()=>void draftAction("delete")}]);}
 const start=useCallback(async function start(){
  const epoch=generation.current;
  if(lock.current||!current(epoch))return;
  lock.current=true;setBusy(true);setMessage("");
  try{
   const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());
   if(error||data.session?.user.id!==owner||!current(epoch))throw Error("Session changed");
   const verified=await readWithDeadline(()=>supabase.auth.getUser(data.session!.access_token));
   const after=await readWithDeadline(()=>supabase.auth.getSession());
   if(verified.error||verified.data.user?.id!==owner||after.error||after.data.session?.user.id!==owner||after.data.session?.access_token!==data.session!.access_token||!current(epoch))throw Error("Session changed");
   // Keep an existing highlight until the replacement has been accepted.
   if(purpose!=="highlight"){discard();discardBranded();setBranded(null);setConsent(false);setUri(null);}
   setOpen(captureEpoch.current.begin());
  }catch{if(current(epoch))setMessage("Unable to verify account access. Try again.");}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 },[owner,purpose,current,discard,discardBranded]);
 // A center-dock launch opens the existing permission surface immediately
 // after caller verification; it never requests permission or starts recording by itself.
 useFocusEffect(useCallback(()=>{
  if(!direct||triedDirect.current)return;
  let active=true;
  const frame=requestAnimationFrame(()=>{
   if(!active)return;
   triedDirect.current=true;
   void start().finally(()=>{if(active)setDirectReady(true);});
  });
  return ()=>{active=false;cancelAnimationFrame(frame);};
 },[direct,start]));
 async function highlightAction(action:"render"|"share"){
  const epoch=generation.current,local=draft.current,receipt=brandedRef.current;
  if(purpose!=="highlight"||!highlightRendererAvailable()||!consent||!local||lock.current||!current(epoch))return;
  if(action==="share"&&(!receipt||receipt.sourceUri!==local||!brandToken.current))return;
  if(action==="render"&&receipt)return;
  const controller=new AbortController();uploadAbort.current=controller;
  lock.current=true;setBusy(true);setMessage("");
  try{
   const initial=await readWithDeadline(()=>supabase.auth.getSession());
   const token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||!current(epoch))throw Error("Session changed");
   if(action==="share"&&token!==brandToken.current)throw Error("Session changed");
   const stillCurrent=async()=>{
    if(!current(epoch)||draft.current!==local)return false;
    const session=await readWithDeadline(()=>supabase.auth.getSession());
    if(session.error||session.data.session?.user.id!==owner||session.data.session?.access_token!==token||!current(epoch))return false;
    const verified=await readWithDeadline(()=>supabase.auth.getUser(token));
    const after=await readWithDeadline(()=>supabase.auth.getSession());
    return !verified.error&&verified.data.user?.id===owner&&!after.error&&after.data.session?.user.id===owner&&after.data.session?.access_token===token&&current(epoch)&&draft.current===local;
   };
   let trim;
   try{trim=parseHoopCamTrim(trimStart,trimEnd);}catch{if(current(epoch))setMessage(ct("trimInvalid"));return;}
   try{validateHoopCamEdit({preset,caption:caption.trim(),filter,trim,speed,sticker,drawing,floatingText,spotlight});}catch(error){if(current(epoch))setMessage(error instanceof Error?error.message:"Invalid trim");return;}
   const scope={owner,role,paidMembership,purpose,consent,stillCurrent,signal:controller.signal,...(preset!=="none"||caption.trim()||filter!=="original"||trim||speed!==100||sticker||drawing.length||floatingText||spotlight?{edit:{preset,caption:caption.trim(),filter,trim,speed,sticker,drawing,floatingText,spotlight}}:{})};
   if(action==="render"){
    const result=await renderPrivateHighlight(local,scope);
    if(!current(epoch)||draft.current!==local){discardPrivateHighlight(result);return;}
    brandedRef.current=result;brandToken.current=token;setBranded(result);setMessage("Branded highlight ready. Preview it before sharing.");
   }else if(receipt){
    await sharePrivateHighlight(receipt,scope);
    if(current(epoch))setMessage("Sharing window closed. HoopCheck does not automatically publish your video.");
   }
  }catch{if(current(epoch))setMessage("Branded export unavailable. Your recording is still here. Check account access and try again.");}
  finally{if(uploadAbort.current===controller)uploadAbort.current=null;lock.current=false;if(mounted.current)setBusy(false);}
 }
 async function submit(){
  const epoch=generation.current, local=draft.current;
  if(purpose!=="verification"||!nativeVerificationSubmissionEnabled||!consent||!local||!current(epoch)||lock.current||attempted.current)return;
  lock.current=true;setBusy(true);setMessage("");
  const controller=new AbortController();uploadAbort.current=controller;
  const timer=setTimeout(()=>controller.abort(),120000);
  const alive=()=>current(epoch)&&!controller.signal.aborted;
  const operation=<T,>(task:()=>PromiseLike<T>)=>awaitVerificationOperation(task,controller.signal);
  try{
   const video=prepareCameraVideo(local);
   if(video.type!=="video/mp4"&&video.type!=="video/quicktime")throw Error("Unsupported verification video format");
   const initial=await operation(()=>readWithDeadline(()=>supabase.auth.getSession()));
   const token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||!alive())throw Error("Session changed");
   const verified=await operation(()=>readWithDeadline(()=>supabase.auth.getUser(token)));
   if(verified.error||verified.data.user?.id!==owner||!alive())throw Error("Session changed");
   const sameSession=async()=>{
    const session=await operation(()=>readWithDeadline(()=>supabase.auth.getSession()));
    if(session.error||session.data.session?.user.id!==owner||session.data.session?.access_token!==token||!alive())throw Error("Session changed");
   };
   const pending=await operation(()=>supabase.from("player_verification_requests").select("id").eq("user_id",owner).eq("status","pending").limit(2).setHeader("Authorization","Bearer "+token).abortSignal(controller.signal));
   if(pending.error||pending.data?.length!==1||!alive())throw Error("Pending request unavailable");
   const bytes=await operation(()=>new File(local).arrayBuffer());
   if(bytes.byteLength!==video.size||!alive())throw Error("Recording changed");
   await sameSession();
   // Once a reservation is attempted, never retry blindly with the same clip.
   attempted.current=true;setUploadAttempted(true);
   const grant=await requestVerificationUpload({owner,requestId:pending.data[0].id,contentType:video.type,size:video.size,consent:true,token,signal:controller.signal},firstPartyJsonFetch);
   await sameSession();
   const result=await operation(()=>supabase.storage.from(verificationStagingBucket).uploadToSignedUrl(grant.path,grant.token,bytes,{contentType:video.type,upsert:false}));
   if(result.error||result.data?.path!==grant.path)throw Error("Upload unavailable");
   await sameSession();
   discard();setUri(null);setConsent(false);setSubmitted(true);setMessage(feedback("uploadPrivate"));
  }catch{
   if(current(epoch))setMessage(attempted.current?feedback("uploadUnconfirmed"):"Unable to submit. Check that you have one pending professional verification request and an active connection.");
  }finally{
   clearTimeout(timer);if(uploadAbort.current===controller)uploadAbort.current=null;
   lock.current=false;if(mounted.current)setBusy(false);
  }
 }
 async function readCurrentOwnerToken(){
  const epoch=generation.current;
  const before=await readWithDeadline(()=>supabase.auth.getSession());
  const token=before.data.session?.access_token;
  if(!token||before.error||before.data.session?.user.id!==owner||!current(epoch))throw Error("Session changed.");
  const identity=await readWithDeadline(()=>supabase.auth.getUser(token));
  const after=await readWithDeadline(()=>supabase.auth.getSession());
  if(identity.error||identity.data.user?.id!==owner||after.error||after.data.session?.user.id!==owner||after.data.session?.access_token!==token||!current(epoch))throw Error("Session changed.");
  return token;
 }
 function retainPhoto(value:Photo){
  if(purpose!=="highlight"||!isCameraCacheFile(value.uri)||value.type!=="image/jpeg"||!Number.isSafeInteger(value.size)||value.size<=0||value.size>750000||privatePhoto.current?.uri===value.uri)return false;
  discardPhoto();discard();discardBranded();setBranded(null);setUri(null);setDestination(null);setPublishCaption("");setPendingPublication(null);setConsent(false);
  privatePhoto.current=value;setPhoto(value);setMessage("");
  return true;
 }
 async function fromGallery(){
  const epoch=generation.current;
  if(purpose!=="highlight"||lock.current||!current(epoch))return;
  const request=++galleryRevision.current;
  lock.current=true;setBusy(true);setMessage("");
  let selected:Photo|null=null,retained=false;
  try{
   await readCurrentOwnerToken();
   selected=await choosePhoto();
   if(!selected||galleryRevision.current!==request||!focused.current||invalidated.current)return;
   // Android may briefly background this screen for its system picker.
   // A new authenticated foreground check is still required afterward.
   await waitForPhotoForeground(()=>galleryRevision.current===request&&focused.current&&!invalidated.current);
   await readCurrentOwnerToken();
   if(galleryRevision.current===request){
    if(retainPhoto(selected))retained=true;else setMessage(ct("photoFailed"));
   }
  }catch{if(galleryRevision.current===request&&focused.current)setMessage(ct("photoFailed"));}
  finally{if(selected&&!retained&&selected.uri!==privatePhoto.current?.uri)discardCameraFile(selected.uri);lock.current=false;if(mounted.current)setBusy(false);}
 }
 function retainVideo(source:string){
  try{const video=prepareCameraVideo(source);if(video.uri===draft.current)return false;discard();discardBranded();discardPhoto();setPhoto(null);setBranded(null);setConsent(false);setSubmitted(false);attempted.current=false;setUploadAttempted(false);setPreset("none");setCaption("");setFilter("original");setSpeed(100);setSticker(undefined);setDrawing([]);setFloatingText(undefined);setSpotlight(undefined);setTrimStart("");setTrimEnd("");setDestination(null);setPublishCaption("");setPendingPublication(null);draft.current=video.uri;captureEpoch.current.invalidate();setUri(video.uri);setOpen(null);setMessage("");return true;}catch{return false;}
 }
 async function videoFromGallery(){
  const epoch=generation.current;
  if(purpose!=="highlight"||lock.current||open!==null||!current(epoch))return;
  const request=++galleryRevision.current;
  const active=()=>mounted.current&&galleryRevision.current===request&&focused.current&&!invalidated.current;
  lock.current=true;setBusy(true);setMessage("");
  let temporary:File|null=null,retained=false;
  try{
   await readCurrentOwnerToken();
   const selected=await chooseVideo();
   if(!selected||!active())return;
   await waitForPhotoForeground(active);
   await readCurrentOwnerToken();
   if(!active())return;
   // A selected library clip is not verification evidence. Only a private
   // working copy can enter the highlight editor; never delete the source.
   if((selected.type!=="video/mp4"&&selected.type!=="video/quicktime")||!Number.isSafeInteger(selected.durationMs)||selected.durationMs!<=0||selected.durationMs!>60000||!selected.uri.startsWith("file://"))throw Error("Unsupported highlight clip");
   const source=new File(selected.uri);
   if(!source.exists||source.size!==selected.size)throw Error("Clip changed");
   temporary=new File(Paths.cache,"hoopcam-import-"+randomUUID()+(selected.type==="video/mp4"?".mp4":".mov"));
   if(temporary.exists){temporary=null;throw Error("Working copy already exists");}
   source.copy(temporary);
   if(!temporary.exists||temporary.size!==selected.size)throw Error("Clip copy changed");
   await readCurrentOwnerToken();
   if(!active())return;
   if(!retainVideo(temporary.uri))throw Error("Clip unavailable");
   retained=true;
  }catch{if(active())setMessage("Choose an MP4 or MOV video up to 60 seconds and 50 MB, with a known duration.");}
  finally{if(temporary&&!retained)discardCameraFile(temporary.uri);lock.current=false;if(mounted.current)setBusy(false);}
 }
 function accept(epoch:number,capture:NativeCapture){
  if(capture.kind==="photo"){
   if(!current(generation.current)||!captureEpoch.current.matches(epoch)||!retainPhoto(capture.photo))return false;
   captureEpoch.current.invalidate();setOpen(null);return true;
  }
  if(capture.kind!=="video"||!current(generation.current)||!captureEpoch.current.matches(epoch)||!isCameraCacheFile(capture.video.uri))return false;
  return retainVideo(capture.video.uri);
 }
 async function authorizeFeed(receipt:HighlightRenderReceipt){
  const epoch=generation.current,local=draft.current;
  if(purpose!=="highlight"||!canWriteFeed||!publicationReceiptsEnabled||!consent||!local||receipt!==brandedRef.current||receipt.sourceUri!==local||!current(epoch))throw Error("HoopFeed access unavailable");
  const initial=await readWithDeadline(()=>supabase.auth.getSession());
  const token=initial.data.session?.access_token;
  if(initial.error||initial.data.session?.user.id!==owner||!token||token!==brandToken.current)throw Error("Session changed");
  const stillCurrent=async()=>{
   if(!current(epoch)||draft.current!==local||brandedRef.current!==receipt||brandToken.current!==token)return false;
   const verified=await readWithDeadline(()=>supabase.auth.getUser(token));
   const after=await readWithDeadline(()=>supabase.auth.getSession());
   return !verified.error&&verified.data.user?.id===owner&&!after.error&&after.data.session?.user.id===owner&&after.data.session?.access_token===token&&current(epoch)&&brandedRef.current===receipt;
  };
  const video=await privateHighlightPublicationVideo(receipt,{owner,role,paidMembership,purpose,consent,stillCurrent});
  return {video,token};
 }
 const failure=useCallback(()=>{setMessage(socialFeedbackText(language,"previewError"));},[language]);
 if(!directReady&&open===null&&!message&&!invalid)return <View style={{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:t.background}}><Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{ft("Loading…")}</Text></View>;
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
 const visibleTools=tools.filter(item=>item.available),activeTool=visibleTools.find(item=>item.id===tool)?.id??visibleTools[0]?.id??"titles";
 const canCreateReel=purpose==="highlight"&&canWriteFeed&&publicationReceiptsEnabled&&nativeReelSubmissionsEnabled&&!!branded&&hoopCamReelSourceEligible(branded);
 const cameraModal=open!==null?<HoopCheckCamera videoOnly={purpose==="verification"} verification={purpose==="verification"} key={open} onClose={()=>{if(captureEpoch.current.matches(open)){captureEpoch.current.invalidate();setOpen(null);}}} onCapture={capture=>accept(open,capture)}/>:null;
 // The native modal must not unmount review; cancellation keeps the original edits.
 if(photo&&purpose==="highlight")return <><HoopCamPhotoStudio key={photo.uri} photo={photo} owner={owner} canPublish={canWriteFeed&&publicationReceiptsEnabled} token={readCurrentOwnerToken}
  openingCamera={busy||open!==null} cameraError={message} onRetake={()=>void start()} onChoosePhoto={()=>void fromGallery()} onExit={clear} onPublished={()=>{clear();router.navigate("/feed");}}/>{cameraModal}</>;
 if(destination&&branded&&purpose==="highlight"&&canWriteFeed&&publicationReceiptsEnabled&&(destination==="feed"||canCreateReel))return <HoopCamFeedPublisher key={branded.uri+":"+destination} owner={owner} receipt={branded} destination={destination} caption={publishCaption} setCaption={setPublishCaption} pendingId={pendingPublication} onReserved={setPendingPublication} authorize={()=>authorizeFeed(branded)} authorizeRecovery={readCurrentOwnerToken} onClose={()=>setDestination(null)} onPublished={(postId,tagAfter)=>{const reel=destination==="reels",id=reelSourceHint(postId);clear();setMessage(reelEditorText(language,"publishedSafety"));if(reel){router.push({pathname:"/account/reel-submissions",params:id?{post:id}:{}});return;}if(id)router.push({pathname:"/feed",params:tagAfter?{post:id,tagPost:"1"}:{post:id}});}}/>;
 return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{direction:nativeDirection(language),padding:t.spacing.lg,paddingBottom:120,gap:t.spacing.lg}}>
  {purpose==="highlight"?<GlassSurface navigation branded motionKey={branded?"export":uri?"studio":"capture"} style={{padding:12,borderRadius:24}}>
   <View style={{flexDirection:"row",alignItems:"center",gap:10}}><BrandLogo compact/><View style={{flex:1,minWidth:0}}><Text accessibilityRole="header" style={{...t.type.navigationTitle,color:t.foreground}}>{uri?"HoopCam Studio":"HoopCam"}</Text><Text style={{color:t.muted,fontSize:12}}>{branded?"Branded preview":ct("video")+" · "+ct("permissionIntro")}</Text></View><Ionicons name={branded?"checkmark-circle-outline":"videocam-outline"} size={24} color={t.accent}/></View>
  </GlassSurface>:<Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>{socialAccessText(language,"verification")}</Text>}
  <GlassCard>
   <Text style={{color:t.muted}}>{purpose==="highlight"?"Record and review a basketball clip. Only a successfully rendered branded highlight may be shared; your original stays private.":"Record only when you choose. Record professional basketball evidence only. This is not proof of identity or verification approval. Do not record documents or other sensitive information."}</Text>
   <Text style={{color:t.muted}}>Up to 60 seconds and 50 MB. Nothing is automatically uploaded or saved to your photo library. Discard the recording when finished.</Text>
   {uri?<><Text style={{color:t.muted}}>{branded?"Branded preview":"Original recording — private preview"}</Text>{purpose==="highlight"?<View style={{width:previewWidth,height:previewHeight,alignSelf:"center",backgroundColor:"#111",overflow:"hidden",borderRadius:12}}><FeedVideo key={(branded?.uri??uri)+":"+previewVersion} uri={branded?.uri??uri} enabled={!busy&&open===null} loop={false} onFailure={failure} height={previewHeight} editingOverlay={!branded}/>{!branded?<HoopCamPreviewLayers width={previewWidth} filter={filter} sticker={sticker} drawing={drawing} floatingText={floatingText} preset={preset} caption={caption}/>:null}</View>:<FeedVideo key={uri} uri={uri} enabled={!busy&&open===null} loop={false} onFailure={failure} height={220}/>}    {purpose==="highlight"?<GlassSurface navigation branded style={{borderRadius:22,padding:4}}>
     <View style={{flexDirection:"row",justifyContent:"space-evenly",gap:4}}>
      <Pressable accessibilityRole="button" accessibilityLabel="Retry preview" disabled={busy} onPress={()=>{setMessage("");setPreviewVersion(v=>v+1);}} style={{minHeight:48,flex:1,alignItems:"center",justifyContent:"center",opacity:busy?.45:1}}><Ionicons name="refresh-outline" size={22} color={t.foreground}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Record replacement" disabled={busy||open!==null} onPress={()=>void start()} style={{minHeight:48,flex:1,alignItems:"center",justifyContent:"center",opacity:busy?.45:1}}><Ionicons name="videocam-outline" size={24} color={t.foreground}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={ct("saveDraft")} disabled={busy||open!==null} onPress={()=>void draftAction("save")} style={{minHeight:48,flex:1,alignItems:"center",justifyContent:"center",opacity:busy?.45:1}}><Ionicons name="bookmark-outline" size={22} color={t.accent}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={ft("Discard recording")} disabled={busy} onPress={()=>Alert.alert(ft("Discard recording"),"Discard the current recording and edits?",[{text:ct("closeCamera"),style:"cancel"},{text:ft("Discard recording"),style:"destructive",onPress:clear}])} style={{minHeight:48,flex:1,alignItems:"center",justifyContent:"center",opacity:busy?.45:1}}><Ionicons name="trash-outline" size={22} color={t.foreground}/></Pressable>
     </View>
    </GlassSurface>:<Button secondary disabled={busy} onPress={clear}>{ft("Discard recording")}</Button>}
   {purpose==="highlight"&&highlightRendererAvailable()?<>
    {hoopCamEditorAvailable()&&!branded?<View style={{gap:12}}>
     <GlassSurface navigation branded motionKey={activeTool} style={{padding:5,borderRadius:24}}><ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:4}}>{visibleTools.map(item=><Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{selected:activeTool===item.id,disabled:busy}} disabled={busy} onPress={()=>setTool(item.id)} style={{minWidth:80,maxWidth:128,minHeight:62,paddingHorizontal:9,paddingVertical:8,borderRadius:18,backgroundColor:activeTool===item.id?t.accentSurface:"transparent",alignItems:"center",justifyContent:"center",gap:5}}><Ionicons name={item.icon} size={22} color={activeTool===item.id?t.accent:t.foreground}/><Text style={{color:activeTool===item.id?t.accent:t.foreground,fontSize:11,textAlign:"center",fontWeight:"700"}}>{item.label}</Text></Pressable>)}</ScrollView></GlassSurface>
     {activeTool==="spotlight"&&hoopCamSpotlightAvailable()?<HoopCamSpotlightEditor uri={uri} busy={busy} value={spotlight} onChange={setSpotlight}/>:null}
     {activeTool==="text"&&hoopCamTextAvailable()?<HoopCamTextEditor uri={uri} busy={busy} value={floatingText} onChange={setFloatingText}/>:null}
     {activeTool==="drawing"&&hoopCamDrawingAvailable()?<HoopCamDrawingEditor uri={uri} busy={busy} strokes={drawing} onChange={setDrawing}/>:null}
     {activeTool==="stickers"&&hoopCamStickersAvailable()?<View style={{gap:8}}>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ct("stickers")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
       <Pressable accessibilityRole="button" accessibilityState={{selected:!sticker,disabled:busy}} disabled={busy} onPress={()=>setSticker(undefined)} style={{padding:12,borderWidth:1,borderRadius:16,borderColor:!sticker?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct("none")}</Text></Pressable>
       {HOOPCAM_STICKERS.map(option=><Pressable key={option.id} accessibilityRole="button" accessibilityState={{selected:sticker?.id===option.id,disabled:busy}} disabled={busy} onPress={()=>setSticker(old=>({id:option.id,position:old?.position??"middle"}))} style={{padding:12,borderRadius:16,borderWidth:2,borderColor:sticker?.id===option.id?t.accent:t.border,backgroundColor:"#18202c"}}><Text style={{color:"#fff",fontWeight:"900"}}>{option.label}</Text></Pressable>)}
      </ScrollView>
      {sticker?<>
      <View style={{flexDirection:"row",gap:6,flexWrap:"wrap"}}>{HOOPCAM_STICKER_POSITIONS.map(position=><Pressable key={position} accessibilityRole="button" accessibilityLabel={ct(position)} accessibilityState={{selected:sticker.position===position,disabled:busy}} disabled={busy} onPress={()=>setSticker(old=>old?{...old,position}:old)} style={{padding:10,borderWidth:1,borderRadius:12,borderColor:sticker.position===position?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct(position)}</Text></Pressable>)}</View></>:null}
      <Text style={{color:t.muted}}>Choose one sticker and its position. Render the clip to preview the final placement.</Text>
     </View>:null}
     {activeTool==="timing"&&hoopCamSpeedAvailable()?<View style={{gap:8}}>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ft("Playback speed")}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
       {HOOPCAM_SPEEDS.map(option=><Pressable key={option} accessibilityRole="button" accessibilityLabel={ft("Playback speed")+" "+formatNativeNumber(language,option/100)+"×"} accessibilityState={{selected:speed===option,disabled:busy}} disabled={busy} onPress={()=>setSpeed(option)} style={{borderWidth:1,borderColor:speed===option?t.accent:t.border,borderRadius:22,paddingVertical:12,paddingHorizontal:16}}><Text style={{color:speed===option?t.accent:t.foreground,fontWeight:"700"}}>{formatNativeNumber(language,option/100)}×</Text></Pressable>)}
      </View>
      <Text style={{color:t.muted}}>Slow down a big play or speed up training clips. Trim longer recordings before slow motion; edited footage must stay within 60 seconds.</Text>
     </View>:null}
     {activeTool==="timing"&&hoopCamTrimAvailable()?<View style={{gap:8}}>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ft("Trim clip")}</Text>
      <Text style={{color:t.muted}}>Use the video preview to find the desired start and end. Enter seconds (e.g. 2.5 to 12). Leave both blank for the entire recording.</Text>
      <View style={{flexDirection:stackActions?"column":"row",gap:10}}>
       <View style={{flex:stackActions?undefined:1,minWidth:0,gap:4}}><Text style={{color:t.foreground}}>{ct("trimStart")}</Text><TextInput accessibilityLabel={ct("trimStart")} keyboardType="decimal-pad" maxLength={6} editable={!busy} value={trimStart} onChangeText={setTrimStart} placeholder="0" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:12}}/></View>
       <View style={{flex:stackActions?undefined:1,minWidth:0,gap:4}}><Text style={{color:t.foreground}}>{ct("trimEnd")}</Text><TextInput accessibilityLabel={ct("trimEnd")} keyboardType="decimal-pad" maxLength={6} editable={!busy} value={trimEnd} onChangeText={setTrimEnd} placeholder="12" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:12}}/></View>
      </View>
      <Button secondary disabled={busy} onPress={()=>{setTrimStart("");setTrimEnd("");}}>{ct("fullRecording")}</Button>
     </View>:null}
     {activeTool==="looks"&&hoopCamFiltersAvailable()?<>
      <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ct("looks")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10}}>
       {HOOPCAM_FILTERS.map(option=><Pressable key={option.id} accessibilityRole="button" accessibilityLabel={option.label+" color look"} accessibilityState={{selected:filter===option.id,disabled:busy}} disabled={busy} onPress={()=>setFilter(option.id)} style={{width:92,alignItems:"center",gap:6,padding:6,borderWidth:2,borderRadius:14,borderColor:filter===option.id?t.accent:t.border}}><View style={{width:64,height:48,borderRadius:8,backgroundColor:option.swatch}}/><Text style={{color:t.foreground,fontSize:12,textAlign:"center"}}>{option.label}</Text></Pressable>)}
      </ScrollView>
      <Text style={{color:t.muted}}>Selected look is baked into your highlight. Render to preview the result.</Text>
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

     </>:null}
    </View>:null}
    <GlassSurface navigation branded motionKey={branded?"ready":"edit"} style={{padding:12,borderRadius:24}}><View style={{gap:10}}>
    <Text style={{color:t.muted}}>Create a local HoopCheck™ highlight with a watermark and branded end card. Nothing is shared unless you choose a destination.</Text>
    <Button secondary disabled={busy||!!branded} onPress={()=>setConsent(value=>!value)}>{ct(consent?"exportYes":"exportAsk")}</Button>
    {branded?<><Button disabled={busy||!consent} onPress={()=>void highlightAction("share")}>{ct(busy?"checking":"shareHighlight")}</Button>{canWriteFeed&&publicationReceiptsEnabled?<Button disabled={busy||!consent} onPress={()=>setDestination("feed")}>{ft("Post to HoopFeed")}</Button>:null}{nativeReelSubmissionsEnabled&&canWriteFeed&&publicationReceiptsEnabled?<><Button disabled={busy||!consent||!canCreateReel} onPress={()=>setDestination("reels")}>{ct("continueReels")}</Button>{!canCreateReel?<Text style={{color:t.muted}}>Reels require a finished branded video of at most 60 seconds, including the end card. Edit or trim the highlight to continue.</Text>:null}</>:null}<Button secondary disabled={busy} onPress={()=>{discardBranded();setBranded(null);setMessage("");}}>{ct("editAgain")}</Button></>:<Button disabled={busy||!consent} onPress={()=>void highlightAction("render")}>{ct(busy?"rendering":"createHighlight")}</Button>}
    </View></GlassSurface>
   </>:null}
   {purpose==="verification"&&nativeVerificationSubmissionEnabled?<><Text style={{color:t.muted}}>If you choose to submit, HoopCheck will upload this recording to private storage for processing and authorized review. It will not be published or automatically approve verification.</Text><Button secondary disabled={busy||uploadAttempted} onPress={()=>setConsent(value=>!value)}>{consent?"Consent confirmed — tap to revoke":"I consent to private processing and review"}</Button><Button disabled={busy||!consent||uploadAttempted} onPress={()=>void submit()}>{busy?"Uploading privately…":"Submit private video"}</Button></>:null}
   </>:submitted?<Text style={{color:t.foreground}}>{feedback("uploadPrivate")}</Text>:<Button disabled={busy} onPress={()=>void start()}>{busy?"Checking access…":purpose==="highlight"?"Open HoopCam":"Open video camera"}</Button>}
   {purpose==="highlight"?<View style={{gap:8}}>
    {!uri?<Button secondary disabled={busy||open!==null} onPress={()=>void draftAction("restore")}>{ct("resumeDraft")}</Button>:null}
    <Button secondary disabled={busy||open!==null} onPress={confirmDeleteDraft}>{ct("deleteSavedDraft")}</Button>
    <Text style={{color:t.muted}}>{ct("draftLocalNotice")}</Text>
   </View>:null}
   {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
  </GlassCard>
  {purpose==="highlight"&&!photo&&open===null?<View style={{gap:8}}><Button secondary disabled={busy} onPress={()=>void fromGallery()}>{messagingCopy(language).photos}</Button><Button secondary disabled={busy} onPress={()=>void videoFromGallery()}>{ct("video")} · {messagingCopy(language).photos}</Button></View>:null}
  {cameraModal}
 </ScrollView>;
}
