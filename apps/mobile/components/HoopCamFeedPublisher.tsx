import {hoopCamTighteningText} from "../../../lib/mobile-copy/hoopcam-tightening-copy";
import {nativeFeatureText} from "../src/native/featureCopy";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import {useCallback,useEffect,useRef,useState} from "react";
import {AppState,Platform,ScrollView,Text,TextInput,View} from "react-native";
import {Button} from "../src/primitives";
import {GlassSurface} from "./GlassSurface";
import {BrandLogo} from "./BrandLogo";
import {useEntryTheme} from "../src/theme";
import {HoopCamVideoPreview} from "./HoopCamVideoPreview";
import {hoopCamPreviewLifetime} from "../src/native/hoopCamPreviewLifetime";
const ignorePreview=()=>{};
const permitAction=()=>true;
import {ReelCoverPicker} from "./ReelCoverPicker";
import {ReelAudioControls} from "./ReelAudioControls";
import {ReelCaptionTools} from "./ReelCaptionTools";
import {stageReelCover} from "../src/native/reelCoverHandoff";
import {stageReelTags} from "../src/native/reelTagHandoff";
import type {ReelPlayerTag} from "../src/native/reelDraftPolicy";
import {savePrivateReelDraft,updatePrivateReelDraft,deletePrivateReelDraft,type PrivateReelDraft} from "../src/native/privateReelDraft";
import {reelEditorText} from "../../../lib/mobile-copy/reel-editor-copy";
import {nativeReelSubmissionsEnabled} from "../src/native/reelSubmissions";
import {hoopCamReelSourceEligible,reelSourceHint} from "../src/native/reelSubmissionReceipts";
import {FeedComposerTools} from "./FeedComposerTools";
import {FeedDirectoryTagPicker} from "./FeedDirectoryTagPicker";
import type {FeedDirectoryTag} from "../src/native/feedDirectoryTag";
import {identityTagsEnabled} from "../src/native/identityTags";
import {mentionLookupEnabled,insertMention} from "../src/native/mentionSuggestions";
import {MentionSuggestions} from "./MentionSuggestions";
import type {HighlightRenderReceipt} from "../src/native/highlightExportPolicy";
import type {Video} from "../src/native/mediaTypes";
import {PublicationRecoveryRequired} from "../src/native/publicationReceiptCore";
import {publishMediaPost,PublicationUnconfirmed} from "../src/native/mediaClient";
import {expoPhotoBody,uploadVideoFile} from "../src/native/mediaSelection";
import {firstPartyMediaFetch} from "../src/native/firstPartyJsonFetch";
import {sendWithPublicationReceipt,recoverNativePublicationDetails,publicationReceiptsEnabled} from "../src/native/publicationReceipt";
import {awaitAbortable} from "../src/native/awaitAbortable";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Authorization={video:Video;token:string};
/** Deliberately locked to the rendered receipt. No camera/library picker or raw URI path. */
export function HoopCamFeedPublisher({owner,receipt,authorize,authorizeRecovery,onClose,onPublished,caption,setCaption,pendingId,onReserved,active=true,destination="feed",canFeed=true,canReel=false,canStory=false,onDestination,claimAction=permitAction,releaseAction=ignorePreview,actionBusy=false,actionMessage="",storyLocked=false,storyConfirmed=false,onStory,onSavePrivate,onShareOutside}:{owner:string;receipt:HighlightRenderReceipt;active?:boolean;destination?:"feed"|"reels"|"story"|null;canFeed?:boolean;canReel?:boolean;canStory?:boolean;onDestination?:(value:"feed"|"reels"|"story")=>void;claimAction?:()=>boolean;releaseAction?:()=>void;actionBusy?:boolean;actionMessage?:string;storyLocked?:boolean;storyConfirmed?:boolean;onStory?:()=>void;onSavePrivate?:()=>void;onShareOutside?:()=>void;authorize:()=>Promise<Authorization>;authorizeRecovery:()=>Promise<string>;onClose:()=>void;onPublished:(postId?:string,tagAfter?:boolean)=>void|boolean;caption:string;setCaption:(value:string|((current:string)=>string))=>void;pendingId:string|null;onReserved:(id:string|null)=>void}){
 const insets=useSafeAreaInsets();
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),[busy,setBusy]=useState(false),[message,setMessage]=useState<CameraEditorKey|"recoveryPublished"|"">(""),[uncertain,setUncertain]=useState(Boolean(pendingId)),[progress,setProgress]=useState<number|null>(null);
 const [directoryTag,setDirectoryTag]=useState<FeedDirectoryTag|undefined>(undefined);
 const [tagAfter,setTagAfter]=useState(false);
 const [playerTags,setPlayerTags]=useState<ReelPlayerTag[]>([]);
 const [previewVolume,setPreviewVolume]=useState(1);
 const [coverMs,setCoverMs]=useState<number|undefined>(undefined),[choosingCover,setChoosingCover]=useState(false);
 const [foreground,setForeground]=useState(()=>AppState.currentState==="active");
 const [sourceConsent,setSourceConsent]=useState(false);
 const reel=destination==="reels",story=destination==="story";
 const feedAllowed=canFeed&&(destination==="feed"||reel&&canReel);
 const reelAllowed=!reel||(nativeReelSubmissionsEnabled&&hoopCamReelSourceEligible(receipt));
 const working=useRef(false),controller=useRef<AbortController|null>(null),alive=useRef(true);
 const ownId=useRef(pendingId);
 const [confirmedPost,setConfirmedPost]=useState<{id:string;tagAfter:boolean}|null>(null);
 const confirmedRef=useRef(false),returnStarted=useRef(false);
 function remember(id:string|null){ownId.current=id;onReserved(id);}
 function complete(postId:string){
  const id=reelSourceHint(postId);if(!id)throw Error("Published post could not be identified.");
  if(confirmedRef.current)return;
  // Once the server confirms the exact publication, this mounted draft can
  // never post a second time, including during foreground/access rechecks.
  confirmedRef.current=true;
  if(reel&&coverMs!==undefined)stageReelCover(owner,id,coverMs);
  if(reel&&identityTagsEnabled&&mentionLookupEnabled&&playerTags.length)stageReelTags(owner,id,playerTags);
  remember(null);setConfirmedPost({id,tagAfter:reel?false:tagAfter});
 }
 const finishConfirmed=useCallback(()=>{
  if(!confirmedPost||!active||!foreground||busy||actionBusy||returnStarted.current||AppState.currentState!=="active")return;
  returnStarted.current=true;
  try{if(onPublished(confirmedPost.id,confirmedPost.tagAfter)===false)returnStarted.current=false;}
  catch{returnStarted.current=false;}
 },[confirmedPost,active,foreground,busy,actionBusy,onPublished]);
 useEffect(()=>{finishConfirmed();},[finishConfirmed]);
 const backup=useRef<PrivateReelDraft|null>(null);
 async function preserveDraft(auth:Authorization,signal:AbortSignal){
  const current=()=>alive.current&&!signal.aborted&&AppState.currentState==="active";
  if(auth.video.uri!==receipt.uri||auth.video.uri===receipt.sourceUri||!current())throw Error("Branded receipt changed.");
  const previous=backup.current;
  const saved=previous?await updatePrivateReelDraft(owner,previous.video,caption,current,coverMs,playerTags):await savePrivateReelDraft(owner,auth.video,caption,current,coverMs,playerTags);
  backup.current=saved;
  if(!current())throw Error("Draft save interrupted.");
  return saved;
 }
 const failure=useCallback(()=>setMessage("publisherPreviewFailed"),[]);
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener("change",state=>{setForeground(state==="active");if(state!=="active")controller.current?.abort();});return()=>{alive.current=false;controller.current?.abort();sub.remove();};},[]);
 useEffect(()=>{if(!active)controller.current?.abort();},[active]);
 async function publish(){
  if(!active||!feedAllowed||actionBusy||storyLocked||working.current||confirmedRef.current||uncertain||ownId.current||!caption.trim()||!publicationReceiptsEnabled||!reelAllowed||(reel&&!sourceConsent))return;
  if(!claimAction())return;
  const release=hoopCamPreviewLifetime.hold(receipt.uri);
  working.current=true;setBusy(true);setMessage("");setProgress(null);
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),120000);
  const verified=()=>awaitAbortable(authorize,abort.signal,"Publication cancelled.");
  try{
   const auth=await verified();
   if(auth.video.uri!==receipt.uri||auth.video.uri===receipt.sourceUri||(reel&&(!Number.isSafeInteger(auth.video.durationMs)||auth.video.durationMs!>60000||auth.video.durationMs!<=0)))throw Error("Branded receipt changed.");
   // Preserve a copy, but publish only the independently authorized original render.
   if(reel){try{await preserveDraft(auth,abort.signal);}catch{if(alive.current)setMessage("reelDraftFailed");return;}}
   const postId=await sendWithPublicationReceipt(owner,async publicationId=>{
    if(!publicationId)throw Error("Publication receipt unavailable.");
    const fresh=await verified();if(fresh.token!==auth.token||fresh.video.uri!==receipt.uri||fresh.video.size!==auth.video.size)throw Error("Session or clip changed.");
    return publishMediaPost(origin,process.env.EXPO_PUBLIC_SUPABASE_URL||"",owner,fresh.token,caption,[],fresh.video,abort.signal,{
     photoBody:expoPhotoBody,request:firstPartyMediaFetch,uploadVideo:async(url,headers,clip,signal)=>{
      const checked=await verified();
      if(checked.token!==fresh.token||checked.video.uri!==clip.uri||checked.video.size!==clip.size||signal.aborted)throw Error("Session or clip changed.");
      return uploadVideoFile(url,headers,checked.video,signal,fraction=>{if(alive.current&&!signal.aborted)setProgress(fraction);});
     }
    },"",publicationId,directoryTag);
   },remember);
   const id=reelSourceHint(postId);
   if(reel&&id&&backup.current){const saved=backup.current;try{await deletePrivateReelDraft(owner,()=>alive.current&&!abort.signal.aborted,saved.metadata.createdAt);backup.current=null;}catch{/* Keep an unconfirmed local cleanup; never replay a confirmed post. */}}
   if(alive.current){if(id){complete(id);}else{setUncertain(true);setMessage("recoveryMissing");}}
  }catch(error){
   // A lost response may follow a successful server commit. Reconcile the exact
   // reserved ID once without cancelling it or sending another upload.
   const expected=ownId.current;
   if(expected&&alive.current&&AppState.currentState==="active"){
    const check=new AbortController(),timeout=setTimeout(()=>check.abort(),15000);
    try{
     const token=await awaitAbortable(authorizeRecovery,check.signal,"Recovery cancelled.");
     const details=await awaitAbortable(()=>recoverNativePublicationDetails(origin,owner,token,false,expected),check.signal,"Recovery unavailable.");
     if(alive.current&&!check.signal.aborted&&AppState.currentState==="active"&&details?.publicationId===expected&&details.state==="published"&&details.postId){complete(details.postId);return;}
    }catch{/* Keep the existing pending journal for manual recovery. */}
    finally{clearTimeout(timeout);}
   }
   if(alive.current){setUncertain(Boolean(ownId.current)||error instanceof PublicationUnconfirmed||error instanceof PublicationRecoveryRequired||abort.signal.aborted);setMessage("publishFailed");}
  }
  finally{release();clearTimeout(deadline);controller.current=null;working.current=false;releaseAction();if(alive.current){setBusy(false);setProgress(null);}}
 }
 async function recover(cancelMissing=false){
  const expected=ownId.current;
  if(!active||!canFeed||actionBusy||storyLocked||story||working.current||confirmedRef.current||!publicationReceiptsEnabled||(cancelMissing&&!expected))return;
  if(!claimAction())return;
  working.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),15000);
  try{
   // Reconcile the journal with the currently verified owner, not the access
   // token or local bytes of the render that originally reserved it.
   const token=await awaitAbortable(authorizeRecovery,abort.signal,"Recovery cancelled.");
   const details=await awaitAbortable(()=>recoverNativePublicationDetails(origin,owner,token,cancelMissing&&Boolean(expected),expected??undefined),abort.signal,"Recovery could not be confirmed.");
   if(alive.current&&!abort.signal.aborted){
    if(expected&&details?.state==="published"&&details.postId){complete(details.postId);return;}
    if(expected&&(details?.state==="cancelled"||details?.state==="removed"))remember(null);
    setUncertain(Boolean(ownId.current)||details?.state==="missing");
    setMessage(details?.state==="published"?"recoveryPublished":details?.state==="removed"?"recoveryRemoved":details?.state==="cancelled"?"recoveryCancelled":details?.state==="missing"?"recoveryMissing":"recoveryNone");
   }
  }catch{if(alive.current)setMessage("recoveryFailed");}
  finally{clearTimeout(deadline);controller.current=null;working.current=false;releaseAction();if(alive.current)setBusy(false);}
 }
 if(!active)return null;
 if(confirmedPost)return <View testID="hoopcam-video-published" style={{flex:1,justifyContent:"center",padding:24,backgroundColor:t.background}}>
  <GlassSurface navigation branded style={{padding:24,gap:16,alignItems:"center"}}>
   <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{color:t.foreground,fontSize:18,fontWeight:"700",textAlign:"center"}}>{reelEditorText(language,"publishedSafety")}</Text>
   <Button onPress={finishConfirmed}>{nativeFeatureText(language,"Continue")}</Button>
  </GlassSurface>
 </View>;
 const blocked=busy||actionBusy||uncertain||Boolean(pendingId);
 return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:20,paddingTop:Math.max(20,insets.top+8),paddingBottom:Math.max(24,insets.bottom+12),gap:14}}>
  <GlassSurface navigation branded motionKey={destination??"private"} style={{padding:t.spacing.md,borderRadius:t.glass.navigationRadius}}><View style={{flexDirection:"row",alignItems:"center",gap:t.spacing.md}}><BrandLogo compact/><Text accessibilityRole="header" style={{...t.type.navigationTitle,color:t.foreground,flex:1}}>{nativeFeatureText(language,"Share")}</Text></View></GlassSurface>

  {feedAllowed?<><TextInput accessibilityLabel={ct("feedCaption")} editable={!blocked&&!storyLocked} multiline maxLength={2000} value={caption} onChangeText={setCaption} placeholder={nativeFeatureText(language,"What’s on your mind?")} placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:14,minHeight:100,textAlignVertical:"top"}}/><Text style={{color:t.muted}}>{ct(reel?"reelSourceNote":"feedSourceNote")}</Text></>:null}
  {foreground&&!choosingCover?<View style={{height:300,overflow:"hidden",borderRadius:24,backgroundColor:"#090909"}}><HoopCamVideoPreview uri={receipt.uri} editing={false} volume={reel?previewVolume:1} onFailure={failure} onPlayback={ignorePreview} onHandle={ignorePreview}/></View>:null}
  {onDestination&&(canFeed||canStory)?<View accessibilityRole="radiogroup" accessibilityLabel={hoopCamTighteningText(language,"audience")} style={{gap:6}}>
   {canFeed?<Button secondary accessibilityRole="radio" accessibilityState={{checked:destination==="feed"}} disabled={blocked||storyLocked} onPress={()=>onDestination("feed")}>{destination==="feed"?"✓ ":""}HoopFeed</Button>:null}
   {canReel?<Button secondary accessibilityRole="radio" accessibilityState={{checked:reel}} disabled={blocked||storyLocked} onPress={()=>onDestination("reels")}>{reel?"✓ ":""}{hoopCamTighteningText(language,"reelSourceDestination")}</Button>:null}
   {canStory?<Button secondary accessibilityRole="radio" accessibilityState={{checked:story}} disabled={blocked||storyLocked} onPress={()=>onDestination("story")}>{story?"✓ ":""}{hoopCamTighteningText(language,"storyReview")}</Button>:null}
  </View>:null}
  {feedAllowed?<>{reel?<ReelAudioControls volume={previewVolume} onVolume={setPreviewVolume} disabled={blocked||storyLocked}/>:null}
  {reel&&reelAllowed?<ReelCoverPicker uri={receipt.uri} durationMs={Math.ceil(receipt.durationSeconds*1000)} value={coverMs} onChange={setCoverMs} disabled={blocked||storyLocked} foreground={foreground} onExpandedChange={setChoosingCover}/>:null}
  {reel?<ReelCaptionTools owner={owner} caption={caption} onCaption={setCaption} tags={playerTags} onTags={setPlayerTags} directoryTag={directoryTag} onDirectory={setDirectoryTag} disabled={blocked||storyLocked}/>:<><FeedDirectoryTagPicker value={directoryTag} disabled={blocked||storyLocked} onChange={setDirectoryTag}/>
  <FeedComposerTools draft={caption} onChange={setCaption} disabled={blocked||storyLocked} canMention={mentionLookupEnabled} canTag={!reel&&identityTagsEnabled&&mentionLookupEnabled&&publicationReceiptsEnabled} tagAfter={tagAfter} onTagAfter={setTagAfter}/>
  {mentionLookupEnabled&&!blocked&&!storyLocked?<MentionSuggestions owner={owner} origin={origin} draft={caption} blockedIds={[]} onSelect={(prefix,username)=>setCaption(current=>current===caption?insertMention(current,prefix,username):current)}/>:null}
  </>}
  {reel?<View style={{gap:8}}><Button secondary disabled={blocked||storyLocked||!reelAllowed} onPress={()=>setSourceConsent(value=>!value)}>{ct(sourceConsent?"sourceYes":"sourceAsk")}</Button><Text style={{color:t.muted}}>{ct("separateConsent")}</Text></View>:null}
  {reel?<Text style={{color:t.muted}}>{reelEditorText(language,"backupBeforeUpload")}</Text>:null}
  <Button disabled={blocked||storyLocked||!caption.trim()||!reelAllowed||(reel&&!sourceConsent)} onPress={()=>void publish()}>{busy?ct("checkingPublication"):reel?ct("postSource"):nativeFeatureText(language,"Share")}</Button>
  </>:null}
  {story&&canStory&&onStory?<Button disabled={blocked} onPress={onStory}>{storyConfirmed?"Open HoopStories":actionBusy?ct("checkingPublication"):nativeFeatureText(language,"Share")}</Button>:null}
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
    <Button secondary disabled={blocked||storyLocked} onPress={onClose}>{hoopCamTighteningText(language,"edit")}</Button>
    {onSavePrivate?<Button secondary disabled={blocked} onPress={onSavePrivate}>{ct("saveDraft")}</Button>:null}
    {onShareOutside?<Button secondary disabled={blocked||storyLocked} onPress={onShareOutside}>{hoopCamTighteningText(language,"externalShare")}</Button>:null}
  </View>
  {busy?<View style={{gap:8}}><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{progress===null?ct("checking"):progress<1?ct("uploading").replace("{progress}",formatNativeNumber(language,Math.floor(progress*100)/100,{style:"percent"})):ct("waitingSafety")}</Text><Button secondary onPress={()=>controller.current?.abort()}>{ct("cancelOperation")}</Button></View>:null}
  {canFeed&&!story?<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||actionBusy} onPress={()=>void recover()}>{ct("checkPrevious")}</Button>{pendingId?<Button secondary disabled={busy} onPress={()=>void recover(true)}>Cancel pending</Button>:null}</View>:null}
  {actionMessage&&!uncertain&&!pendingId&&!message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{actionMessage}</Text>:null}
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message==="recoveryPublished"?reelEditorText(language,message):ct(message)}</Text>:null}
 </ScrollView>;
}
