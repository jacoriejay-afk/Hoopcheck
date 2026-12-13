import {useCallback,useEffect,useRef,useState} from "react";
import {AppState,ScrollView,Text,TextInput,View} from "react-native";
import {Button} from "../src/primitives";
import {GlassSurface} from "./GlassSurface";
import {BrandLogo} from "./BrandLogo";
import {useEntryTheme} from "../src/theme";
import {FeedVideo} from "./FeedVideo";
import {ReelCoverPicker} from "./ReelCoverPicker";
import {ReelAudioControls} from "./ReelAudioControls";
import {ReelCaptionTools} from "./ReelCaptionTools";
import {stageReelCover} from "../src/native/reelCoverHandoff";
import {stageReelTags} from "../src/native/reelTagHandoff";
import type {ReelPlayerTag} from "../src/native/reelDraftPolicy";
import {savePrivateReelDraft} from "../src/native/privateReelDraft";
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
import {publishMediaPost,PublicationUnconfirmed} from "../src/native/mediaClient";
import {expoPhotoBody,uploadVideoFile} from "../src/native/mediaSelection";
import {firstPartyMediaFetch} from "../src/native/firstPartyJsonFetch";
import {sendWithPublicationReceipt,recoverNativePublicationDetails,publicationReceiptsEnabled} from "../src/native/publicationReceipt";
import {recoveryMessage} from "../src/native/publicationReceiptCore";
import {awaitAbortable} from "../src/native/awaitAbortable";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Authorization={video:Video;token:string};
/** Deliberately locked to the rendered receipt. No camera/library picker or raw URI path. */
export function HoopCamFeedPublisher({owner,receipt,authorize,onClose,onPublished,caption,setCaption,pendingId,onReserved,destination="feed"}:{owner:string;receipt:HighlightRenderReceipt;destination?:"feed"|"reels";authorize:()=>Promise<Authorization>;onClose:()=>void;onPublished:(postId?:string,tagAfter?:boolean)=>void;caption:string;setCaption:(value:string|((current:string)=>string))=>void;pendingId:string|null;onReserved:(id:string|null)=>void}){
 const t=useEntryTheme(),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(Boolean(pendingId)),[progress,setProgress]=useState<number|null>(null);
 const [directoryTag,setDirectoryTag]=useState<FeedDirectoryTag|undefined>(undefined);
 const [tagAfter,setTagAfter]=useState(false);
 const [playerTags,setPlayerTags]=useState<ReelPlayerTag[]>([]);
 const [previewVolume,setPreviewVolume]=useState(1);
 const [coverMs,setCoverMs]=useState<number|undefined>(undefined);
 const [sourceConsent,setSourceConsent]=useState(false);
 const reel=destination==="reels";
 const reelAllowed=!reel||(nativeReelSubmissionsEnabled&&hoopCamReelSourceEligible(receipt));
 const working=useRef(false),controller=useRef<AbortController|null>(null),alive=useRef(true);
 const ownId=useRef(pendingId);
 function remember(id:string|null){ownId.current=id;onReserved(id);}
 function complete(postId:string){const id=reelSourceHint(postId);if(!id)throw Error("Published post could not be identified.");if(reel&&coverMs!==undefined)stageReelCover(owner,id,coverMs);if(reel&&identityTagsEnabled&&mentionLookupEnabled&&playerTags.length)stageReelTags(owner,id,playerTags);remember(null);onPublished(id,reel?false:tagAfter);}
 const failure=useCallback(()=>setMessage("Preview unavailable. Return to HoopCam and check the clip."),[]);
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener("change",state=>{if(state!=="active")controller.current?.abort();});return()=>{alive.current=false;controller.current?.abort();sub.remove();};},[]);
 async function publish(){
  if(working.current||uncertain||ownId.current||!caption.trim()||!publicationReceiptsEnabled||!reelAllowed||(reel&&!sourceConsent))return;
  working.current=true;setBusy(true);setMessage("");setProgress(null);
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),120000);
  const verified=()=>awaitAbortable(authorize,abort.signal,"Publication cancelled.");
  try{
   const auth=await verified();
   if(auth.video.uri!==receipt.uri||auth.video.uri===receipt.sourceUri||(reel&&(!Number.isSafeInteger(auth.video.durationMs)||auth.video.durationMs!>60000||auth.video.durationMs!<=0)))throw Error("Branded receipt changed.");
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
   if(alive.current){if(!abort.signal.aborted&&postId){complete(postId);}else{setUncertain(true);setMessage("Check publication status before continuing.");}}
  }catch(error){if(alive.current){setUncertain(Boolean(ownId.current)||error instanceof PublicationUnconfirmed||abort.signal.aborted);setMessage(error instanceof Error?error.message:"Publication unavailable. Check the previous publication before retrying.");}}
  finally{clearTimeout(deadline);controller.current=null;working.current=false;if(alive.current){setBusy(false);setProgress(null);}}
 }
 async function saveDraft(){
  if(!reel||!reelAllowed||working.current||uncertain)return;
  working.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;
  try{const auth=await awaitAbortable(authorize,abort.signal,"Draft save cancelled.");
   if(auth.video.uri!==receipt.uri||auth.video.uri===receipt.sourceUri)throw Error("Branded receipt changed.");
   await savePrivateReelDraft(owner,auth.video,caption,()=>alive.current&&!abort.signal.aborted&&AppState.currentState==="active",coverMs,playerTags);
   if(alive.current)setMessage("Private draft saved on this device. Open My Reel submissions to resume. Nothing was uploaded.");
  }catch(error){if(alive.current)setMessage(error instanceof Error?error.message:"Draft could not be saved.");}
  finally{working.current=false;controller.current=null;if(alive.current)setBusy(false);}
 }
 async function recover(cancelMissing=false){
  if(working.current||!publicationReceiptsEnabled)return;
  working.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),15000);
  try{const auth=await awaitAbortable(authorize,abort.signal,"Recovery cancelled.");const expected=ownId.current;
   const details=await awaitAbortable(()=>recoverNativePublicationDetails(origin,owner,auth.token,cancelMissing,expected??undefined),abort.signal,"Recovery could not be confirmed.");
   if(alive.current&&!abort.signal.aborted){
    if(expected&&details?.state==="published"&&details.postId){complete(details.postId);return;}
    if(expected&&(details?.state==="cancelled"||details?.state==="removed"))remember(null);
    setUncertain(Boolean(ownId.current)||details?.state==="missing");
    setMessage(details?recoveryMessage(details.state):"No pending publication.");
   }
  }catch(error){if(alive.current)setMessage(error instanceof Error?error.message:"Recovery unavailable.");}
  finally{clearTimeout(deadline);controller.current=null;working.current=false;if(alive.current)setBusy(false);}
 }
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:20,paddingBottom:100,gap:14}}>
  <GlassSurface navigation branded motionKey={destination} style={{padding:12,borderRadius:24}}><View style={{flexDirection:"row",alignItems:"center",gap:12}}><BrandLogo compact/><Text accessibilityRole="header" style={{...t.type.navigationTitle,color:t.foreground,flex:1}}>{reel?"HoopReels":"HoopFeed"}</Text></View></GlassSurface>
  <Text style={{color:t.muted}}>{reel?"Step 1 of 2 · Publish the branded highlight as a HoopFeed community video. Then review the eligible source and explicitly submit it for HoopReels moderation. This is not a private Reel draft or automatic Reel publication. Your original recording stays private.":"Review your branded highlight and write a caption. Posting is public to the HoopFeed community after membership and safety checks. Your original recording is not uploaded."}</Text>
  {!busy?<View style={{overflow:"hidden",borderRadius:24,backgroundColor:"#090909"}}><FeedVideo uri={receipt.uri} previewVolume={reel?previewVolume:1} enabled loop={false} onFailure={failure} height={300}/></View>:null}
  <TextInput accessibilityLabel="HoopFeed caption" editable={!busy&&!uncertain} multiline maxLength={2000} value={caption} onChangeText={setCaption} placeholder="Tell the community about this play…" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:14,minHeight:100,textAlignVertical:"top"}}/>
  {reel?<ReelAudioControls volume={previewVolume} onVolume={setPreviewVolume} disabled={busy||uncertain}/>:null}
  {reel&&reelAllowed?<ReelCoverPicker uri={receipt.uri} durationMs={Math.ceil(receipt.durationSeconds*1000)} value={coverMs} onChange={setCoverMs} disabled={busy||uncertain}/>:null}
  {reel?<ReelCaptionTools owner={owner} caption={caption} onCaption={setCaption} tags={playerTags} onTags={setPlayerTags} directoryTag={directoryTag} onDirectory={setDirectoryTag} disabled={busy||uncertain}/>:<><FeedDirectoryTagPicker value={directoryTag} disabled={busy||uncertain} onChange={setDirectoryTag}/>
  <FeedComposerTools draft={caption} onChange={setCaption} disabled={busy||uncertain} canMention={mentionLookupEnabled} canTag={!reel&&identityTagsEnabled&&mentionLookupEnabled&&publicationReceiptsEnabled} tagAfter={tagAfter} onTagAfter={setTagAfter}/>
  {mentionLookupEnabled&&!busy&&!uncertain?<MentionSuggestions owner={owner} origin={origin} draft={caption} blockedIds={[]} onSelect={(prefix,username)=>setCaption(current=>current===caption?insertMention(current,prefix,username):current)}/>:null}
  </>}
  {reel?<View style={{gap:8}}><Button secondary disabled={busy||uncertain||!reelAllowed} onPress={()=>setSourceConsent(value=>!value)}>{sourceConsent?"Community posting confirmed":"I agree to post this video to HoopFeed"}</Button><Text style={{color:t.muted}}>Reel processing and media-rights consent are requested separately on the next screen.</Text></View>:null}
  {reel?<Button secondary disabled={busy||uncertain||!reelAllowed} onPress={()=>void saveDraft()}>Save private Reel draft</Button>:null}
  <Button disabled={busy||uncertain||!caption.trim()||!reelAllowed||(reel&&!sourceConsent)} onPress={()=>void publish()}>{busy?"Checking publication…":reel?"Post source and continue to HoopReels":"Post branded highlight"}</Button>
  {busy?<View style={{gap:8}}><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{progress===null?"Checking access…":progress<1?"Uploading "+Math.floor(progress*100)+"%":"Waiting for safety checks…"}</Text><Button secondary onPress={()=>controller.current?.abort()}>Cancel operation</Button></View>:null}
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy} onPress={()=>void recover()}>Check status</Button><Button secondary disabled={busy} onPress={()=>void recover(true)}>Cancel pending</Button></View>
  <Button secondary disabled={busy||Boolean(ownId.current)} onPress={onClose}>Back to HoopCam</Button>
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
 </ScrollView>;
}
