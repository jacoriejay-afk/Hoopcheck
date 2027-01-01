import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {reelEditorText,type ReelEditorKey} from "../../../lib/mobile-copy/reel-editor-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import {nativeFeatureText} from "../src/native/featureCopy";
import { firstPartyMediaFetch } from "../src/native/firstPartyJsonFetch";
import { PublicationRecoveryRequired } from "../src/native/publicationReceiptCore";
import { publicationReceiptsEnabled,recoverNativePublicationDetails,sendWithPublicationReceipt,useNativePublicationJournal } from "../src/native/publicationReceipt";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View, useWindowDimensions, StyleSheet } from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {HoopCamPhotoCanvas} from "./HoopCamPhotoCanvas";
import { GlassSurface } from "./GlassSurface";
import {hoopCamTighteningText} from "../../../lib/mobile-copy/hoopcam-tightening-copy";
import { nativeDirection } from "../src/native/languageCopy";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { capturePhoto, captureVideo, choosePhoto, chooseVideo, MediaPermissionError, expoPhotoBody, preparePhoto, movePhoto, uploadVideoFile, type CameraFacing, type Photo, type PhotoCrop, type Video } from "../src/native/mediaSelection";
import { communityPhotoStoriesEnabled,photoStoriesEnabled,publishPhotoStory,type StoryAudience } from "../src/native/photoStories";
import { PublicationUnconfirmed, publishMediaPost } from "../src/native/mediaClient";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { FeedVideo } from "./FeedVideo";
import {HoopCamVideoPreview} from "./HoopCamVideoPreview";
import { CommunityWordmark } from "./BrandLockup";
import { HoopCheckCamera } from "./HoopCheckCamera";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import {reelSegmentRendererAvailable} from "../src/native/reelSegmentExport";
import {ReelSegmentEditor} from "./ReelSegmentEditor";
import {ReelCoverPicker} from "./ReelCoverPicker";
import {ReelAudioControls} from "./ReelAudioControls";
import {muteLocalReel,reelMuteAvailable} from "../src/native/reelSegmentExport";
import {discardCameraFile} from "../src/native/cameraCapture";

import {readFeedDisclosure} from "../../../lib/hoopfeed/content-origin";
import type {FeedDirectoryTag} from "../src/native/feedDirectoryTag";
type Props = { localReelDraftOnly?:boolean; reelCaptionControl?:ReactNode; cameraPhotoSaveDraft?:(photo:Photo)=>Promise<void>;cameraPhoto?:Photo;cameraPhotoCaptionControl?:ReactNode;cameraPhotoCanPublish?:boolean;cameraPhotoSuspended?:boolean;cameraPhotoPreferStory?:boolean;cameraPhotoShare?:(photo:Photo)=>Promise<void>;draftVideo?:Video;draftCoverMs?:number;onSaveDraft?:(video:Video,coverMs?:number)=>Promise<Video>;directoryTag?:FeedDirectoryTag;onBusyChange?:(busy:boolean)=>void;onSelectionChange?:(selected:boolean)=>void;reelSourceOnly?: boolean; libraryOnly?: boolean; preferredSource?: "camera" | "library"; location?: string; userId: string; enabled: boolean; caption: string; token: () => Promise<string>; onPublished: (postId?: string | null, coverMs?:number, backedUp?:boolean) => void | boolean | Promise<void | boolean>; onRefresh: () => void | Promise<void> };
const ignorePreviewPlayback=()=>{};
const ignorePreviewHandle=()=>{};
export function MediaPostComposer({ userId, enabled, caption, token, onPublished, onRefresh, preferredSource = "library", location = "", libraryOnly = false, reelSourceOnly = false,localReelDraftOnly=false,cameraPhotoSaveDraft,cameraPhoto,cameraPhotoCaptionControl,cameraPhotoCanPublish=true,cameraPhotoSuspended=false,cameraPhotoPreferStory=false,cameraPhotoShare,onBusyChange,onSelectionChange,directoryTag,draftVideo,draftCoverMs,onSaveDraft,reelCaptionControl }: Props) {
  const {height:windowHeight}=useWindowDimensions();
  const insets=useSafeAreaInsets();
  const [previousCameraPhoto,setPreviousCameraPhoto]=useState<Photo|null>(null);
  const [editorSource,setEditorSource]=useState<Photo|null>(null);
  const [cameraPhotoReview,setCameraPhotoReview]=useState(false),[cameraEditingBusy,setCameraEditingBusy]=useState(false);
  const [cameraDestination,setCameraDestination]=useState<"feed"|"story">(cameraPhotoPreferStory&&photoStoriesEnabled?"story":"feed");
  const [cameraPosting,setCameraPosting]=useState<"feed"|"story"|null>(null);
  const canPublish=!cameraPhoto||cameraPhotoCanPublish;
  const journalState=useNativePublicationJournal(userId,enabled&&canPublish);
  const publicationBlocked=journalState!=="ready";
  const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key),rt=(key:ReelEditorKey)=>reelEditorText(language,key);
  const theme = useEntryTheme(); const [photos, setPhotos] = useState<Photo[]>(()=>cameraPhoto&&!reelSourceOnly?[cameraPhoto]:[]); const [video, setVideo] = useState<Video | null>(draftVideo??null);
  const [previewVolume,setPreviewVolume]=useState(1),[audioOriginal,setAudioOriginal]=useState<Video|null>(null);
  const [coverMs,setCoverMs]=useState<number|undefined>(draftCoverMs);
  const [coverOpenUri,setCoverOpenUri]=useState<string|null>(null);
  const choosingCover=Boolean(video&&coverOpenUri===video.uri);
  useEffect(()=>{setCoverOpenUri(null);},[video?.uri]);
  const [storyUnconfirmed,setStoryUnconfirmed]=useState(false);
  const [storyAudience,setStoryAudience]=useState<StoryAudience>("followers");
  const [storyPublished,setStoryPublished]=useState<{owner:string;audience:StoryAudience}|null>(null);
  const [cameraFeedPublished,setCameraFeedPublished]=useState<{owner:string;postId:string|null}|null>(null);
  const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false); const [message, setMessage] = useState(""); const [permissionDenied, setPermissionDenied] = useState(false); const [unconfirmed, setUnconfirmed] = useState(false);
  useEffect(()=>{onBusyChange?.(busy||cameraEditingBusy);return()=>onBusyChange?.(false);},[busy,cameraEditingBusy,onBusyChange]);
  useEffect(()=>{onSelectionChange?.(Boolean(video||photos.length));return()=>onSelectionChange?.(false);},[video,photos.length,onSelectionChange]);
  const [transfer, setTransfer] = useState<number | null>(null);
  const [facing, setFacing] = useState<CameraFacing>("back");
  const [segmentsOpen,setSegmentsOpen]=useState(false);
  const [cameraOpen, setCameraOpen] = useState(() => enabled && !libraryOnly && !reelSourceOnly && preferredSource === "camera" && nativeCameraEnabled && Platform.OS !== "web");
  useEffect(() => { if (!enabled || libraryOnly) setCameraOpen(false); if(!enabled)setSegmentsOpen(false); }, [enabled, libraryOnly]);
  const previewFailure = useCallback(() => setMessage("This video could not be previewed. Choose another clip if it does not play."), [setMessage]);
  // The caller owns the handed-off original. Track only edited copies that
  // this one-photo studio produces; library selections elsewhere are unchanged.
  const cameraEdits = useRef(new Set<string>());
  useEffect(()=>{
    const temporary=cameraEdits.current;
    return ()=>{for(const uri of temporary)discardCameraFile(uri);temporary.clear();};
  },[]);
  useEffect(()=>{
    if(!cameraPhoto)return;
    const current=new Set(photos.map(photo=>photo.uri));
    if(previousCameraPhoto)current.add(previousCameraPhoto.uri);
    if(editorSource)current.add(editorSource.uri);
    for(const uri of cameraEdits.current){
      if(!current.has(uri)){discardCameraFile(uri);cameraEdits.current.delete(uri);}
    }
  },[cameraPhoto,photos,previousCameraPhoto,editorSource]);
  const captureScope = useRef({ enabled, userId, revision: 0 });
  useLayoutEffect(() => {
    const previous = captureScope.current;
    captureScope.current = { enabled, userId, revision: previous.revision + (previous.enabled !== enabled || previous.userId !== userId ? 1 : 0) };
  }, [enabled, userId]);
  const pendingMedia = useRef<{owner:string;id:string;coverMs?:number;backedUp:boolean}|null>(null);
  const generation = useRef(0); const controller = useRef<AbortController | null>(null); const working = useRef(false);
  useEffect(() => { const current = ++generation.current; return () => { generation.current = current + 1; controller.current?.abort(); }; }, [userId]);
  useEffect(() => { if (!enabled) controller.current?.abort(); }, [enabled]);
  useEffect(()=>{const sub=AppState.addEventListener("change",state=>{if(state!=="active")controller.current?.abort();});return()=>sub.remove();},[]);
  async function choose(kind: "photo" | "video", rotate?: number, camera = false, retake?: number) {
    if (working.current || !enabled || unconfirmed || draftVideo || segmentsOpen || (libraryOnly && camera) || (reelSourceOnly && kind !== "video") || (cameraPhoto&&(kind!=="photo"||rotate===undefined))) return;
    const current = generation.current; const scope = captureScope.current.revision;
    const canAccept = () => current === generation.current && captureScope.current.enabled && captureScope.current.revision === scope;
    working.current = true; setBusy(true); setMessage(""); setPermissionDenied(false);
    try {
      if (kind === "video") { const selected = await (camera ? captureVideo(facing) : reelSourceOnly ? chooseVideo() : chooseVideo()); if (canAccept() && selected) { setVideo(selected); setAudioOriginal(null); setPreviewVolume(1); setCoverMs(undefined); setPhotos([]); setUnconfirmed(false); } }
      else {
        const selected = rotate === undefined ? await (camera ? capturePhoto(facing) : choosePhoto()) : {...await preparePhoto(photos[rotate], false, true),originHint:photos[rotate].originHint};
        if(cameraPhoto&&selected&&rotate!==undefined&&selected.uri!==cameraPhoto.uri){if(!canAccept()){discardCameraFile(selected.uri);return;}cameraEdits.current.add(selected.uri);}
        if (canAccept() && selected) { if(cameraPhoto&&rotate!==undefined){setPreviousCameraPhoto(photos[rotate]);setEditorSource(null);}setPhotos(previous => rotate === undefined && retake === undefined ? [...previous, selected].slice(0, 4) : previous.map((photo, index) => index === (rotate ?? retake) ? selected : photo)); setVideo(null); setAudioOriginal(null);setPreviewVolume(1);setCoverMs(undefined); setUnconfirmed(false); }
      }
    } catch (error) { if (current === generation.current) { setMessage(error instanceof Error ? error.message : "Media selection failed. Try again."); setPermissionDenied(error instanceof MediaPermissionError); } }
    finally { if (current === generation.current) { working.current = false; setBusy(false); } }
  }
  async function cropPhoto(index: number, preset: PhotoCrop) {
    const photo = photos[index];
    if (!photo || working.current || !enabled || unconfirmed) return;
    const current = generation.current; const scope = captureScope.current.revision;
    const canAccept = () => current === generation.current && captureScope.current.enabled && captureScope.current.revision === scope;
    working.current = true; setBusy(true); setMessage("");
    try {
      const selected = {...await preparePhoto(photo, false, false, preset),originHint:photo.originHint};
      if(cameraPhoto&&selected.uri!==cameraPhoto.uri){if(!canAccept()){discardCameraFile(selected.uri);return;}cameraEdits.current.add(selected.uri);}
      if (canAccept()) {if(cameraPhoto){setPreviousCameraPhoto(photo);setEditorSource(null);}setPhotos(previous => previous.map((item, i) => i === index && item.uri === photo.uri ? selected : item));}
    } catch (error) {
      if (canAccept()) setMessage(error instanceof Error ? error.message : "Crop failed. Your photo is unchanged.");
    } finally {
      if (current === generation.current) { working.current = false; setBusy(false); }
    }
  }
  async function shareCameraPhoto(){
    const activePhoto=photos[0];
    if(!cameraPhoto||!cameraPhotoShare||!activePhoto||working.current||!enabled)return;
    const epoch=generation.current;
    working.current=true;setBusy(true);setMessage("");
    try{await cameraPhotoShare(activePhoto);}
    catch(error){if(epoch===generation.current)setMessage(error instanceof Error?error.message:ct("captureRetry"));}
    finally{if(epoch===generation.current){working.current=false;setBusy(false);}}
  }
  const originReviewRequired=photos.some(photo=>Boolean(photo.originHint))&&!readFeedDisclosure(caption);
  async function publishCameraStory(){
    const photo=photos[0];
    if(!photoStoriesEnabled||!cameraPhoto||!canPublish||!enabled||!photo||photos.length!==1||working.current||unconfirmed||storyUnconfirmed||storyPublished||publicationBlocked||cameraFeedPublished||originReviewRequired)return;
    const epoch=generation.current,revision=captureScope.current.revision;
    const audience:StoryAudience=communityPhotoStoriesEnabled?storyAudience:"followers";
    const sameOwner=()=>epoch===generation.current&&captureScope.current.userId===userId;
    const current=()=>sameOwner()&&captureScope.current.enabled&&captureScope.current.revision===revision;
    working.current=true;setBusy(true);setUploading(true);setCameraPosting("story");setMessage("");
    const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),30000);
    try{
      const authorization=await awaitAbortable(token,abort.signal,"Story cancelled.");
      if(!current()||abort.signal.aborted)return;
      await publishPhotoStory(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online",userId,authorization,caption,photo,abort.signal,expoPhotoBody,firstPartyMediaFetch,audience,communityPhotoStoriesEnabled);
      // Keep the receipt or retry lock if this same owner temporarily loses foreground access.
      if(sameOwner()){setPhotos([]);setPreviousCameraPhoto(null);setStoryPublished({owner:userId,audience});}
    }catch(error){if(sameOwner()){
      const uncertain=error instanceof PublicationUnconfirmed;
      setStoryUnconfirmed(uncertain);
      setMessage(uncertain?"Story publication could not be confirmed. Check HoopStories before posting again.":error instanceof Error?error.message:"Story could not be published.");
    }}
    finally{clearTimeout(deadline);if(epoch===generation.current){controller.current=null;working.current=false;setBusy(false);setUploading(false);setCameraPosting(null);}}
  }
  async function publish() {
    if(localReelDraftOnly)return;
    if (!canPublish || working.current || !enabled || publicationBlocked || unconfirmed || storyUnconfirmed || storyPublished || cameraFeedPublished || segmentsOpen) return;
    if(originReviewRequired){setMessage("Review the AI-source metadata hint and add a disclosure before posting.");return;}
    if(reelSourceOnly&&(!publicationReceiptsEnabled||!video||photos.length||typeof video.durationMs!=="number"||!Number.isFinite(video.durationMs)||video.durationMs<=0||video.durationMs>60000)){setMessage("Choose a video of up to 60 seconds with a confirmed duration.");return;}
    const current = generation.current; working.current = true; setBusy(true); setUploading(true); if(cameraPhoto)setCameraPosting("feed"); setTransfer(null); setMessage("");
    const abort = new AbortController(); controller.current = abort; const deadline = setTimeout(() => abort.abort(), 120000);
    try {
      const authorization = await awaitAbortable(token, abort.signal, "Media upload was cancelled. Your draft is unchanged.");
      if (current !== generation.current || abort.signal.aborted || !captureScope.current.enabled) return;
      // Save an account-scoped local copy before any native Reel source transfer.
      // A failed save (including an occupied draft slot) prevents publication.
      let uploadClip=video,backedUp=false;
      if(reelSourceOnly&&video&&onSaveDraft){
        uploadClip=await onSaveDraft(video,coverMs);
        if(current!==generation.current||abort.signal.aborted||!captureScope.current.enabled)return;
        setVideo(uploadClip);setAudioOriginal(null);backedUp=true;
      }
      const postId=await sendWithPublicationReceipt(userId,publicationId=>publishMediaPost(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online", process.env.EXPO_PUBLIC_SUPABASE_URL || "", userId, authorization, caption, photos, uploadClip, abort.signal, { photoBody: expoPhotoBody, request: firstPartyMediaFetch, uploadVideo: (url, headers, clip, signal) => uploadVideoFile(url, headers, clip, signal, fraction => {
        if (current === generation.current && captureScope.current.enabled && !signal.aborted) setTransfer(fraction);
      }) }, location,publicationId,directoryTag),id=>{pendingMedia.current={owner:userId,id,coverMs,backedUp};});
      if(current===generation.current&&captureScope.current.userId===userId&&cameraPhoto){
        // A confirmed camera publication consumes this precise draft even if
        // a foreground recheck temporarily disables navigation.
        pendingMedia.current=null;setPhotos([]);setPreviousCameraPhoto(null);setVideo(null);
        setCameraFeedPublished({owner:userId,postId});
      }else if (current === generation.current && captureScope.current.enabled) { pendingMedia.current=null; setPhotos([]); setVideo(null); setMessage(rt("publishedSafety")); try{await onPublished(postId,reelSourceOnly?coverMs:undefined,backedUp);}catch{if(current===generation.current)setMessage(rt("recoveryPublished"));} }
    } catch (error) { if (current === generation.current) { const pending=error instanceof PublicationUnconfirmed||error instanceof PublicationRecoveryRequired||abort.signal.aborted;setMessage(pending?ct("publishFailed"):error instanceof Error?error.message:ct("captureRetry"));setUnconfirmed(pending); } }
    finally { clearTimeout(deadline); if (current === generation.current) { controller.current = null; working.current = false; setBusy(false); setUploading(false); setCameraPosting(null); setTransfer(null); } }
  }
  async function muteAudio(){
    if(!reelSourceOnly||draftVideo||!video||audioOriginal||working.current||!enabled||unconfirmed||segmentsOpen||typeof video.durationMs!=="number")return;
    const original=video,epoch=generation.current,scope=captureScope.current.revision;
    const current=()=>epoch===generation.current&&captureScope.current.enabled&&scope===captureScope.current.revision;
    working.current=true;setBusy(true);setMessage("Exporting a silent copy locally…");
    try{const edited=await muteLocalReel({uri:original.uri,size:original.size,durationMs:video.durationMs},current);if(!current()){discardCameraFile(edited.uri);return;}setAudioOriginal(original);setVideo(edited);setCoverMs(undefined);setPreviewVolume(1);setMessage("Audio removed from the new video. Your original is unchanged.");}
    catch(error){if(current())setMessage(error instanceof Error?error.message:"Audio export failed. Your original is unchanged.");}
    finally{if(epoch===generation.current){working.current=false;setBusy(false);}}
  }
  async function saveDraft(){
    if(!onSaveDraft||!reelSourceOnly||!video||working.current||!enabled||unconfirmed||segmentsOpen)return;
    const current=generation.current;working.current=true;setBusy(true);setMessage("");
    try{const saved=await onSaveDraft(video,coverMs);if(current===generation.current&&captureScope.current.enabled){setVideo(saved);setAudioOriginal(null);setMessage(ct("draftSaved"));}}
    catch(error){if(current===generation.current)setMessage(error instanceof Error?error.message:"Draft could not be saved.");}
    finally{if(current===generation.current){working.current=false;setBusy(false);}}
  }
  async function recover(cancelMissing=false){
    if(!canPublish||working.current||!enabled)return;
    working.current=true;setBusy(true);
    const current=generation.current;
    try{
      const reserved=pendingMedia.current?.owner===userId?pendingMedia.current:null;
      const details=await recoverNativePublicationDetails(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online",userId,await token(),cancelMissing,reserved?.id);
      if(current!==generation.current||!captureScope.current.enabled)return;
      const state=details?.state??null;
      setUnconfirmed(state==="missing");setMessage(state==="published"?rt("recoveryPublished"):ct(state==="removed"?"recoveryRemoved":state==="cancelled"?"recoveryCancelled":state==="missing"?"recoveryMissing":"recoveryNone"));
      if(reserved&&state&&state!=="missing")pendingMedia.current=null;
      if(reserved&&(state==="published"||state==="removed")){
        // The receipt is for this exact draft, not another composer's request.
        // Never leave an already-published/removed draft ready to replay.
        setPhotos([]);setVideo(null);
        if(state==="published"&&details?.postId){
          if(cameraPhoto)setCameraFeedPublished({owner:userId,postId:details.postId});
          else try{await onPublished(details.postId,reelSourceOnly?reserved.coverMs:undefined,reserved.backedUp);}catch{if(current===generation.current)setMessage(rt("recoveryPublished"));}
        }
        else await onRefresh();
      }else if(state==="published")await onRefresh();
    }catch{if(current===generation.current)setMessage(ct("recoveryFailed"));}
    finally{if(current===generation.current){working.current=false;setBusy(false);}}
  }
  const storyReturnStarted=useRef<string|null>(null);
  const finishStory=useCallback(()=>{
    if((storyPublished?.owner!==userId&&cameraFeedPublished?.owner!==userId)||!enabled||cameraPhotoSuspended||busy||storyReturnStarted.current===userId)return;
    const scope=captureScope.current.revision;
    const active=()=>captureScope.current.enabled&&captureScope.current.userId===userId&&captureScope.current.revision===scope&&AppState.currentState==="active";
    if(!active())return;
    storyReturnStarted.current=userId;
    // The server has confirmed publication. Navigation is local, idempotent,
    // and must not wait on a separate feed refresh or upload.
    const retry=()=>{if(storyReturnStarted.current===userId)storyReturnStarted.current=null;};
    try {
      const result=cameraFeedPublished?.owner===userId?onPublished(cameraFeedPublished.postId):onPublished();
      void Promise.resolve(result).then(accepted=>{if(accepted===false)retry();},retry);
    } catch { retry(); }
  },[storyPublished,cameraFeedPublished,userId,enabled,cameraPhotoSuspended,busy,onPublished]);
  useEffect(()=>{finishStory();},[finishStory]);
  const primaryAction=canPublish&&!localReelDraftOnly?<Button disabled={busy || !enabled || publicationBlocked || unconfirmed || storyUnconfirmed || segmentsOpen || originReviewRequired || (!photos.length && !video) || (Boolean(video) && !caption.trim())} onPress={() => void publish()}>{cameraPosting==="feed"?nativeFeatureText(language,"Posting…"):busy?ct("checkingPublication"):reelSourceOnly?ct("postSource"):nativeFeatureText(language,"Post to HoopFeed")}</Button>:null;
  const publishFeedback=<>
    {uploading ? <View style={{ gap: 6 }}>
      <View style={{flexDirection:"row",alignItems:"center",gap:8}}>{transfer===null?<ActivityIndicator size="small" color={theme.accent}/>:null}<Text accessibilityLiveRegion="polite" style={{flex:1,color:theme.foreground}}>{transfer===null?(cameraPosting?ct("checkingPublication"):rt("uploadPrepare")):transfer<1?ct("uploading").replace("{progress}",formatNativeNumber(language,Math.floor(transfer*100)/100,{style:"percent"})):ct("waitingSafety")}</Text></View>
      {transfer !== null ? <View accessible accessibilityRole="progressbar" accessibilityLabel={rt("uploadProgress")} accessibilityValue={{ min: 0, max: 100, now: Math.floor(transfer * 100) }} style={{ height: 6, borderRadius: 3, backgroundColor: theme.border, overflow: "hidden" }}><View style={{ height: 6, width: `${transfer * 100}%`, backgroundColor: theme.accent }} /></View> : null}
      <Button secondary onPress={() => controller.current?.abort()}>{rt("uploadCancel")}</Button>
    </View> : null}
    {permissionDenied && !photos.length && !video ? <Button secondary onPress={() => { void Linking.openSettings().catch(() => setMessage("Open your device Settings, allow the required media access for HoopCheck, and return to try again.")); }}>{ct("deviceSettings")}</Button> : null}
    {canPublish&&publicationReceiptsEnabled&&(publicationBlocked||unconfirmed) ? <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||!enabled} onPress={()=>void recover()}>{ct("checkPrevious")}</Button>{journalState==="pending"?<Button secondary disabled={busy||!enabled} onPress={()=>void recover(true)}>Cancel pending</Button>:null}</View> : unconfirmed ? <Button secondary onPress={() => { void onRefresh(); }}>Refresh and review feed</Button> : null}
    {message ? <Text selectable accessibilityRole="alert" style={{ color: theme.foreground }}>{message}</Text> : null}
  </>;
  // A confirmed Story consumes the draft. Its receipt must not depend on the cleared photo.
  if(cameraPhoto&&(storyPublished?.owner===userId||cameraFeedPublished?.owner===userId))return cameraPhotoSuspended||!enabled?null:
    <View testID="hoopcam-story-published" style={{flex:1,justifyContent:"center",paddingHorizontal:24,paddingBottom:Math.max(8,insets.bottom)}}>
      <GlassSurface navigation branded style={{padding:24,gap:16,alignItems:"center"}}>
        <Ionicons accessible={false} name="checkmark-circle" size={52} color={theme.accent}/>
        <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={{color:theme.foreground,fontSize:18,fontWeight:"700",textAlign:"center"}}>{cameraFeedPublished?.owner===userId?rt("publishedSafety"):storyPublished?.audience==="community"?"Story published to eligible HoopCheck community members for 24 hours.":"Story published to followers for 24 hours."}</Text>
        <Button onPress={finishStory}>Continue to HoopFeed</Button>
      </GlassSurface>
    </View>;
  const editPhoto=editorSource??photos[0];
  const showCameraEditor=!cameraPhotoReview&&!cameraPhotoSuspended;
  const nativeCameraEditor=cameraPhoto&&editPhoto&&Platform.OS!=="web"?<View testID="hoopcam-photo-canvas" accessibilityElementsHidden={!showCameraEditor} importantForAccessibility={showCameraEditor?"auto":"no-hide-descendants"} pointerEvents={showCameraEditor?"auto":"none"} style={{flex:1,display:showCameraEditor?"flex":"none"}}>
    <HoopCamPhotoCanvas key={editPhoto.uri} photo={editPhoto} disabled={!showCameraEditor||busy||!enabled||unconfirmed||storyUnconfirmed} onBusy={setCameraEditingBusy} onRotate={()=>void choose("photo",0)} onCrop={crop=>void cropPhoto(0,crop)} onCommit={async (edited)=>{
      if(!captureScope.current.enabled||captureScope.current.userId!==userId||working.current||unconfirmed||storyUnconfirmed)return false;
      const scope=captureScope.current.revision,epoch=generation.current;
      // Next advances a local preview. Remote authorization belongs to draft
      // persistence, sharing and publishing, where the current owner is checked.
      if(epoch!==generation.current||AppState.currentState!=="active"||!captureScope.current.enabled||captureScope.current.revision!==scope)return false;
      if(edited.uri!==editPhoto.uri)cameraEdits.current.add(edited.uri);
      setEditorSource(editPhoto);
      setPhotos([edited]);
      setCameraPhotoReview(true);return true;
    }}/>
    {message?<Text accessibilityRole="alert" style={{color:theme.foreground,padding:8}}>{message}</Text>:null}
  </View>:null;
  if(cameraPhoto&&photos[0])return <>{nativeCameraEditor}
    {!cameraPhotoSuspended&&(cameraPhotoReview||Platform.OS==="web")?<KeyboardAvoidingView testID="hoopcam-photo-review" behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,backgroundColor:"#090909",overflow:"hidden"}}>
    <View style={StyleSheet.absoluteFill}>
      <Image accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" source={{uri:photos[0].uri}} resizeMode="cover" blurRadius={20}
        style={[StyleSheet.absoluteFill,{width:"100%",height:"100%"}]}/>
      <Image accessibilityLabel={ct("photo")} source={{uri:photos[0].uri}} resizeMode="contain"
        style={[StyleSheet.absoluteFill,{width:"100%",height:"100%"}]}/>
      {Platform.OS==="web"?<GlassSurface navigation darkChrome style={{position:"absolute",alignSelf:"center",bottom:8,borderRadius:25,padding:4}}>
        <View style={{flexDirection:"row",direction:nativeDirection(language),alignItems:"center",flexWrap:"wrap",justifyContent:"center"}}>
          <Pressable accessibilityRole="button" accessibilityLabel={ct("rotateRight")} disabled={busy||!enabled||unconfirmed}
            onPress={()=>void choose("photo",0)} style={{width:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
            <Ionicons name="refresh-outline" size={21} color="#fff"/>
          </Pressable>
          {(["square","portrait","landscape"] as const).map((preset,index)=><Pressable key={preset} accessibilityRole="button"
            accessibilityLabel={ct("photo")+" "+["1:1","4:5","4:3"][index]} disabled={busy||!enabled||unconfirmed}
            onPress={()=>void cropPhoto(0,preset)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",paddingHorizontal:5}}>
            <Text style={{...theme.type.ui,color:"#fff"}}>{["1:1","4:5","4:3"][index]}</Text>
          </Pressable>)}
          <Pressable accessibilityRole="button" accessibilityLabel={ct("undoDrawing")} accessibilityState={{disabled:!previousCameraPhoto||busy||!enabled||unconfirmed}}
            disabled={!previousCameraPhoto||busy||!enabled||unconfirmed} onPress={()=>{
              if(!working.current&&previousCameraPhoto){setPhotos([previousCameraPhoto]);setPreviousCameraPhoto(null);}
            }} style={{width:44,minHeight:44,alignItems:"center",justifyContent:"center",opacity:previousCameraPhoto?1:.45}}>
            <Ionicons name="arrow-undo-outline" size={21} color="#fff"/>
          </Pressable>
        </View>
      </GlassSurface>:null}
    </View>
    <View pointerEvents="box-none" style={{marginTop:"auto"}}><GlassSurface navigation branded style={{paddingHorizontal:12,paddingTop:8,paddingBottom:Math.max(8,insets.bottom),gap:8}}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} style={{maxHeight:Math.max(160,windowHeight*.59)}} contentContainerStyle={{gap:8}}>
        {cameraPhotoCaptionControl}
        {originReviewRequired?<Text accessibilityRole="alert" style={{color:theme.foreground}}>An original photo contains an unverified AI-source metadata hint. Review the source and add an AI disclosure in the caption.</Text>:null}
        {canPublish?<View accessibilityRole="radiogroup" accessibilityLabel={hoopCamTighteningText(language,"audience")} style={{gap:6}}>
          {photoStoriesEnabled?<Button secondary accessibilityRole="radio" accessibilityState={{checked:cameraDestination==="story"&&storyAudience==="followers"}} disabled={busy||!enabled||publicationBlocked||unconfirmed||storyUnconfirmed} onPress={()=>{setStoryAudience("followers");setCameraDestination("story");}}>{cameraDestination==="story"&&storyAudience==="followers"?"✓ ":""}{hoopCamTighteningText(language,"followersStory")}</Button>:null}
          {photoStoriesEnabled&&communityPhotoStoriesEnabled?<Button secondary accessibilityRole="radio" accessibilityState={{checked:cameraDestination==="story"&&storyAudience==="community"}} disabled={busy||!enabled||publicationBlocked||unconfirmed||storyUnconfirmed} onPress={()=>{setStoryAudience("community");setCameraDestination("story");}}>{cameraDestination==="story"&&storyAudience==="community"?"✓ ":""}{hoopCamTighteningText(language,"communityStory")}</Button>:null}
          {!cameraPhotoPreferStory?<Button secondary accessibilityRole="radio" accessibilityState={{checked:cameraDestination==="feed"}} disabled={busy||!enabled||publicationBlocked||unconfirmed||storyUnconfirmed} onPress={()=>setCameraDestination("feed")}>{cameraDestination==="feed"?"✓ ":""}HoopFeed</Button>:null}
        </View>:null}
        {canPublish&&(cameraDestination==="story"?photoStoriesEnabled:!cameraPhotoPreferStory)?<Button disabled={busy||!enabled||publicationBlocked||unconfirmed||storyUnconfirmed||originReviewRequired} onPress={()=>{if(cameraDestination==="story")void publishCameraStory();else void publish();}}>{busy?ct("checkingPublication"):nativeFeatureText(language,"Share")}</Button>:null}
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
          {Platform.OS!=="web"?<Button secondary disabled={busy||!enabled||unconfirmed||storyUnconfirmed} onPress={()=>{if(editorSource)setPhotos([editorSource]);setCameraPhotoReview(false);}}>{hoopCamTighteningText(language,"edit")}</Button>:null}
          {cameraPhotoSaveDraft?<Button secondary disabled={busy||!enabled||unconfirmed||storyUnconfirmed} onPress={()=>{if(working.current||!photos[0])return;const scope=captureScope.current.revision,current=generation.current;working.current=true;setBusy(true);setMessage("");void token().then(()=>{if(current!==generation.current||captureScope.current.revision!==scope||!captureScope.current.enabled)throw Error("Account changed.");return cameraPhotoSaveDraft(photos[0]);}).then(()=>{if(current===generation.current)setMessage(ct("draftSaved"));}).catch(e=>{if(current===generation.current)setMessage(e instanceof Error?e.message:"Photo draft unavailable.");}).finally(()=>{if(current===generation.current){working.current=false;setBusy(false);}});}}>{ct("saveDraft")}</Button>:null}
          {cameraPhotoShare?<Button secondary disabled={busy||!enabled||photos.length!==1||unconfirmed||storyUnconfirmed} onPress={()=>void shareCameraPhoto()}>{hoopCamTighteningText(language,"externalShare")}</Button>:null}
        </View>
        {publishFeedback}
      </ScrollView>
    </GlassSurface></View>
  </KeyboardAvoidingView>:null}</>;
  return <View style={{ gap: 12 }}>
    {reelSourceOnly&&!draftVideo&&reelSegmentRendererAvailable()&&!segmentsOpen?<Button secondary disabled={busy||!enabled||unconfirmed||Boolean(video)} onPress={()=>setSegmentsOpen(true)}>Create from multiple clips</Button>:null}
    {reelSourceOnly&&segmentsOpen&&enabled?<ReelSegmentEditor enabled={enabled} onClose={()=>setSegmentsOpen(false)} onComplete={clip=>{if(!captureScope.current.enabled||captureScope.current.userId!==userId||working.current)return false;setVideo(clip);setAudioOriginal(null);setPreviewVolume(1);setCoverMs(undefined);setPhotos([]);setSegmentsOpen(false);setMessage("Combined video ready. Preview and add a caption before posting.");return true;}}/>:null}
    {!draftVideo && !libraryOnly && cameraOpen && enabled && nativeCameraEnabled && Platform.OS !== "web" ? <HoopCheckCamera key={userId} hintOwner={userId} videoOnly={reelSourceOnly} onClose={() => setCameraOpen(false)} onCapture={capture => {
      if (!captureScope.current.enabled || captureScope.current.userId !== userId || working.current || unconfirmed) return false;
      if (reelSourceOnly && capture.kind !== "video") return false;
      if (capture.kind === "photo") { setPhotos([capture.photo]); setVideo(null); }
      else { setVideo(capture.video); setCoverMs(undefined); setPhotos([]); }
      setAudioOriginal(null);setPreviewVolume(1);
      setUnconfirmed(false); setMessage("Review your capture and add a caption before posting."); setCameraOpen(false); return true;
    }} /> : null}
    {!cameraPhoto?<Text style={{ color: theme.muted }}>{reelSourceOnly?"Record or choose a video of up to 60 seconds and 50 MB. Trim using the device’s library editor where supported. This posts the source to HoopFeed, not HoopReels.":"Add up to four photos or one video up to 50 MB. Photos preserve their framing unless you crop them. Video quality depends on your device and file size."}</Text>:null}
    {!draftVideo&&!libraryOnly && Platform.OS !== "web" ? <View style={{ gap: 10, padding: 12, borderWidth: 1, borderColor: preferredSource === "camera" ? theme.accent : theme.border, borderRadius: 16 }}>
      <CommunityWordmark size={20} />
      <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 17, fontWeight: "800" }}>HoopCheck™ Camera</Text>
      <Text style={{ color: theme.muted }}>{reelSourceOnly?"Record a video up to 60 seconds. Review the clip before posting it to HoopFeed.":"Capture a photo or a video up to 60 seconds. Review it before posting to HoopFeed. Existing system capture remains available."}</Text>
      {nativeCameraEnabled ? <Button secondary disabled={busy || !enabled || unconfirmed || Boolean(photos.length || video)} onPress={() => setCameraOpen(true)}>Open HoopCheck Camera</Button> : null}
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
        {(["back", "front"] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: facing === value, disabled: busy || !enabled }} disabled={busy || !enabled} onPress={() => setFacing(value)} style={{ flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 12, borderWidth: 1, borderColor: facing === value ? theme.accent : theme.border }}>
          <Text style={{ color: facing === value ? theme.accent : theme.foreground, fontWeight: "700" }}>{value === "back" ? "Rear camera" : "Front camera"}</Text>
        </Pressable>)}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {!reelSourceOnly?<Button secondary disabled={busy || !enabled || unconfirmed || photos.length >= 4 || Boolean(video)} onPress={() => void choose("photo", undefined, true)}>Take photo</Button>:null}
        <Button secondary disabled={busy || !enabled || unconfirmed || photos.length > 0} onPress={() => void choose("video", undefined, true)}>{video ? "Retake video" : "Record video"}</Button>
      </View>
    </View> : null}
    {!cameraPhoto?<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{!reelSourceOnly?<Button secondary disabled={busy || !enabled || unconfirmed || photos.length >= 4 || Boolean(video)} onPress={() => void choose("photo")}>Add photo</Button>:null}<Button secondary disabled={busy || !enabled || unconfirmed || Boolean(draftVideo) || photos.length > 0} onPress={() => void choose("video")}>{video ? "Replace video" : "Choose video"}</Button></View>:null}

    {!cameraPhoto&&photos.map((photo, index) => <View key={`${photo.uri}:${index}`} style={{ gap: 8 }}><Text accessibilityRole="header" style={{ color: theme.foreground, fontWeight: "700" }}>Photo {index + 1} of {photos.length}</Text><Image alt={`Selected photo ${index + 1}`} accessibilityLabel={`Selected photo ${index + 1}`} source={{ uri: photo.uri }} style={{ height: 180, width: "100%", borderRadius: 12 }} resizeMode="contain" /><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Button secondary disabled={busy || !enabled} onPress={() => void choose("photo", index)}>Rotate photo {index + 1}</Button>{!libraryOnly && Platform.OS !== "web" ? <Button secondary disabled={busy || !enabled} onPress={() => void choose("photo", undefined, true, index)}>Retake photo {index + 1}</Button> : null}{!cameraPhoto?<Button secondary disabled={busy||unconfirmed} onPress={() => { setPhotos(previous => previous.filter((_, i) => i !== index)); setUnconfirmed(false); }}>Remove photo {index + 1}</Button>:null}</View><Text style={{ color: theme.muted }}>Center crop (applies to the current photo)</Text><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{([{id:"square",label:"1:1"},{id:"portrait",label:"4:5"},{id:"landscape",label:"4:3"}] as const).map(preset => <Button key={preset.id} secondary accessibilityLabel={`Crop photo ${index + 1} to ${preset.label}`} disabled={busy || !enabled || unconfirmed} onPress={() => void cropPhoto(index, preset.id)}>{preset.label}</Button>)}</View>{photos.length > 1 ? <View style={{ flexDirection:"row", flexWrap:"wrap", gap:8 }}><Button secondary accessibilityLabel={`Move photo ${index + 1} earlier`} disabled={busy || !enabled || unconfirmed || index === 0} onPress={() => { if (!working.current) setPhotos(previous => movePhoto(previous, index, -1)); }}>Move earlier</Button><Button secondary accessibilityLabel={`Move photo ${index + 1} later`} disabled={busy || !enabled || unconfirmed || index === photos.length - 1} onPress={() => { if (!working.current) setPhotos(previous => movePhoto(previous, index, 1)); }}>Move later</Button></View> : null}</View>)}
    {video ? <View style={{ gap: 8 }}>{enabled && !busy && !choosingCover ? Platform.OS==="web"?<FeedVideo key={video.uri} uri={video.uri} enabled={false} loop={false} previewVolume={reelSourceOnly?previewVolume:1} height={220} onFailure={previewFailure}/>:<View style={{height:220,overflow:"hidden",borderRadius:12}}><HoopCamVideoPreview key={video.uri} uri={video.uri} editing={false} volume={reelSourceOnly?previewVolume:1} onFailure={previewFailure} onPlayback={ignorePreviewPlayback} onHandle={ignorePreviewHandle}/></View> : null}<Text style={{ color: theme.foreground }}>Selected video · {(video.size / 1024 / 1024).toFixed(1)} MB. Use the system editor when choosing a video to trim it.</Text>{!draftVideo?<Button secondary disabled={busy||unconfirmed} onPress={() => { setVideo(null); setAudioOriginal(null);setPreviewVolume(1);setCoverMs(undefined); setUnconfirmed(false); }}>Remove video</Button>:null}</View> : null}
    {originReviewRequired?<Text accessibilityRole="alert" style={{color:theme.foreground}}>An original photo contains an unverified AI-source metadata hint. Review the source and add an AI disclosure in the caption.</Text>:null}
    {reelSourceOnly&&video?<ReelAudioControls volume={previewVolume} onVolume={setPreviewVolume} disabled={busy||!enabled||unconfirmed} onMute={!draftVideo&&!audioOriginal&&reelMuteAvailable()&&typeof video.durationMs==="number"&&/\.(mp4|mov)$/i.test(video.uri)?()=>void muteAudio():undefined} onRestore={audioOriginal&&!draftVideo&&!unconfirmed?()=>{discardCameraFile(video.uri);setVideo(audioOriginal);setAudioOriginal(null);setCoverMs(undefined);setPreviewVolume(1);}:undefined}/>:null}
    {reelSourceOnly&&video&&typeof video.durationMs==="number"?<ReelCoverPicker key={video.uri} uri={video.uri} durationMs={video.durationMs} value={coverMs} onChange={setCoverMs} disabled={busy||!enabled||unconfirmed} onExpandedChange={open=>setCoverOpenUri(open?video.uri:null)}/>:null}
    {reelSourceOnly?reelCaptionControl:null}
    {reelSourceOnly&&!localReelDraftOnly&&video&&!caption.trim()?<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>Add a caption to post this video to HoopFeed. You can then submit it for Reel review.</Text>:null}
    {reelSourceOnly&&onSaveDraft&&video?<Text style={{color:theme.muted}}>{rt("backupBeforeUpload")}</Text>:null}
    {reelSourceOnly&&onSaveDraft&&video?<Button secondary disabled={busy||!enabled||unconfirmed||segmentsOpen} onPress={()=>void saveDraft()}>{draftVideo?"Save draft changes":"Save private Reel draft"}</Button>:null}
    {primaryAction}
    {publishFeedback}
  </View>;
}
