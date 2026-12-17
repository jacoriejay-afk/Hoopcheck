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
export function HoopCamFeedPublisher({owner,receipt,authorize,authorizeRecovery,onClose,onPublished,caption,setCaption,pendingId,onReserved,active=true,destination="feed"}:{owner:string;receipt:HighlightRenderReceipt;active?:boolean;destination?:"feed"|"reels";authorize:()=>Promise<Authorization>;authorizeRecovery:()=>Promise<string>;onClose:()=>void;onPublished:(postId?:string,tagAfter?:boolean)=>void;caption:string;setCaption:(value:string|((current:string)=>string))=>void;pendingId:string|null;onReserved:(id:string|null)=>void}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),[busy,setBusy]=useState(false),[message,setMessage]=useState<CameraEditorKey|"recoveryPublished"|"">(""),[uncertain,setUncertain]=useState(Boolean(pendingId)),[progress,setProgress]=useState<number|null>(null);
 const [directoryTag,setDirectoryTag]=useState<FeedDirectoryTag|undefined>(undefined);
 const [tagAfter,setTagAfter]=useState(false);
 const [playerTags,setPlayerTags]=useState<ReelPlayerTag[]>([]);
 const [previewVolume,setPreviewVolume]=useState(1);
 const [coverMs,setCoverMs]=useState<number|undefined>(undefined),[choosingCover,setChoosingCover]=useState(false);
 const [foreground,setForeground]=useState(()=>AppState.currentState==="active");
 const [sourceConsent,setSourceConsent]=useState(false);
 const reel=destination==="reels";
 const reelAllowed=!reel||(nativeReelSubmissionsEnabled&&hoopCamReelSourceEligible(receipt));
 const working=useRef(false),controller=useRef<AbortController|null>(null),alive=useRef(true);
 const ownId=useRef(pendingId);
 function remember(id:string|null){ownId.current=id;onReserved(id);}
 function complete(postId:string){const id=reelSourceHint(postId);if(!id)throw Error("Published post could not be identified.");if(reel&&coverMs!==undefined)stageReelCover(owner,id,coverMs);if(reel&&identityTagsEnabled&&mentionLookupEnabled&&playerTags.length)stageReelTags(owner,id,playerTags);remember(null);onPublished(id,reel?false:tagAfter);}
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
  if(!active||working.current||uncertain||ownId.current||!caption.trim()||!publicationReceiptsEnabled||!reelAllowed||(reel&&!sourceConsent))return;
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
   if(alive.current){if(!abort.signal.aborted&&id){complete(id);}else{setUncertain(true);setMessage("recoveryMissing");}}
  }catch(error){if(alive.current){setUncertain(Boolean(ownId.current)||error instanceof PublicationUnconfirmed||error instanceof PublicationRecoveryRequired||abort.signal.aborted);setMessage("publishFailed");}}
  finally{release();clearTimeout(deadline);controller.current=null;working.current=false;if(alive.current){setBusy(false);setProgress(null);}}
 }
 async function saveDraft(){
  if(!active||!reel||!reelAllowed||working.current||uncertain)return;
  const release=hoopCamPreviewLifetime.hold(receipt.uri);
  working.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;
  try{const auth=await awaitAbortable(authorize,abort.signal,"Draft save cancelled.");
   if(auth.video.uri!==receipt.uri||auth.video.uri===receipt.sourceUri)throw Error("Branded receipt changed.");
   await preserveDraft(auth,abort.signal);
   if(alive.current)setMessage("reelDraftSaved");
  }catch{if(alive.current)setMessage("reelDraftFailed");}
  finally{release();working.current=false;controller.current=null;if(alive.current)setBusy(false);}
 }
 async function recover(cancelMissing=false){
  const expected=ownId.current;
  if(!active||working.current||!publicationReceiptsEnabled||(cancelMissing&&!expected))return;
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
  finally{clearTimeout(deadline);controller.current=null;working.current=false;if(alive.current)setBusy(false);}
 }
 if(!active)return null;
 return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:20,paddingBottom:100,gap:14}}>
  <GlassSurface navigation branded motionKey={destination} style={{padding:12,borderRadius:24}}><View style={{flexDirection:"row",alignItems:"center",gap:12}}><BrandLogo compact/><Text accessibilityRole="header" style={{...t.type.navigationTitle,color:t.foreground,flex:1}}>{reel?"HoopReels":"HoopFeed"}</Text></View></GlassSurface>
  <Text style={{color:t.muted}}>{ct(reel?"reelSourceNote":"feedSourceNote")}</Text>
  {!busy&&foreground&&!choosingCover?<View style={{height:300,overflow:"hidden",borderRadius:24,backgroundColor:"#090909"}}><HoopCamVideoPreview uri={receipt.uri} editing={false} volume={reel?previewVolume:1} onFailure={failure} onPlayback={ignorePreview} onHandle={ignorePreview}/></View>:null}
  <TextInput accessibilityLabel={ct("feedCaption")} editable={!busy&&!uncertain} multiline maxLength={2000} value={caption} onChangeText={setCaption} placeholder={ct("captionPrompt")} placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:14,minHeight:100,textAlignVertical:"top"}}/>
  {reel?<ReelAudioControls volume={previewVolume} onVolume={setPreviewVolume} disabled={busy||uncertain}/>:null}
  {reel&&reelAllowed?<ReelCoverPicker uri={receipt.uri} durationMs={Math.ceil(receipt.durationSeconds*1000)} value={coverMs} onChange={setCoverMs} disabled={busy||uncertain} foreground={foreground} onExpandedChange={setChoosingCover}/>:null}
  {reel?<ReelCaptionTools owner={owner} caption={caption} onCaption={setCaption} tags={playerTags} onTags={setPlayerTags} directoryTag={directoryTag} onDirectory={setDirectoryTag} disabled={busy||uncertain}/>:<><FeedDirectoryTagPicker value={directoryTag} disabled={busy||uncertain} onChange={setDirectoryTag}/>
  <FeedComposerTools draft={caption} onChange={setCaption} disabled={busy||uncertain} canMention={mentionLookupEnabled} canTag={!reel&&identityTagsEnabled&&mentionLookupEnabled&&publicationReceiptsEnabled} tagAfter={tagAfter} onTagAfter={setTagAfter}/>
  {mentionLookupEnabled&&!busy&&!uncertain?<MentionSuggestions owner={owner} origin={origin} draft={caption} blockedIds={[]} onSelect={(prefix,username)=>setCaption(current=>current===caption?insertMention(current,prefix,username):current)}/>:null}
  </>}
  {reel?<View style={{gap:8}}><Button secondary disabled={busy||uncertain||!reelAllowed} onPress={()=>setSourceConsent(value=>!value)}>{ct(sourceConsent?"sourceYes":"sourceAsk")}</Button><Text style={{color:t.muted}}>{ct("separateConsent")}</Text></View>:null}
  {reel?<Text style={{color:t.muted}}>{reelEditorText(language,"backupBeforeUpload")}</Text>:null}
  {reel?<Button secondary disabled={busy||uncertain||!reelAllowed} onPress={()=>void saveDraft()}>{ct("reelSaveDraft")}</Button>:null}
  <Button disabled={busy||uncertain||!caption.trim()||!reelAllowed||(reel&&!sourceConsent)} onPress={()=>void publish()}>{busy?ct("checkingPublication"):ct(reel?"postSource":"postHighlight")}</Button>
  {busy?<View style={{gap:8}}><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{progress===null?ct("checking"):progress<1?ct("uploading").replace("{progress}",formatNativeNumber(language,Math.floor(progress*100)/100,{style:"percent"})):ct("waitingSafety")}</Text><Button secondary onPress={()=>controller.current?.abort()}>{ct("cancelOperation")}</Button></View>:null}
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy} onPress={()=>void recover()}>{ct("checkPrevious")}</Button>{pendingId?<Button secondary disabled={busy} onPress={()=>void recover(true)}>Cancel pending</Button>:null}</View>
  <Button secondary disabled={busy||Boolean(pendingId)} onPress={onClose}>{ct("backCam")}</Button>
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message==="recoveryPublished"?reelEditorText(language,message):ct(message)}</Text>:null}
 </ScrollView>;
}
