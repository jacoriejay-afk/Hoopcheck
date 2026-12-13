import {useCallback,useEffect,useRef,useState} from "react";
import {AppState,ScrollView,Text,TextInput,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {FeedVideo} from "./FeedVideo";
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
import {sendWithPublicationReceipt,recoverNativePublication,publicationReceiptsEnabled} from "../src/native/publicationReceipt";
import {recoveryMessage} from "../src/native/publicationReceiptCore";
import {awaitAbortable} from "../src/native/awaitAbortable";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Authorization={video:Video;token:string};
/** Deliberately locked to the rendered receipt. No camera/library picker or raw URI path. */
export function HoopCamFeedPublisher({owner,receipt,authorize,onClose,onPublished}:{owner:string;receipt:HighlightRenderReceipt;authorize:()=>Promise<Authorization>;onClose:()=>void;onPublished:(postId?:string,tagAfter?:boolean)=>void}){
 const t=useEntryTheme(),[caption,setCaption]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(false),[progress,setProgress]=useState<number|null>(null);
 const [directoryTag,setDirectoryTag]=useState<FeedDirectoryTag|undefined>(undefined);
 const [tagAfter,setTagAfter]=useState(false);
 const working=useRef(false),controller=useRef<AbortController|null>(null),alive=useRef(true);
 const failure=useCallback(()=>setMessage("Preview unavailable. Return to HoopCam and check the clip."),[]);
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener("change",state=>{if(state!=="active")controller.current?.abort();});return()=>{alive.current=false;controller.current?.abort();sub.remove();};},[]);
 async function publish(){
  if(working.current||uncertain||!caption.trim()||!publicationReceiptsEnabled)return;
  working.current=true;setBusy(true);setMessage("");setProgress(null);
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),120000);
  const verified=()=>awaitAbortable(authorize,abort.signal,"Publication cancelled.");
  try{
   const auth=await verified();
   if(auth.video.uri!==receipt.uri||auth.video.uri===receipt.sourceUri)throw Error("Branded receipt changed.");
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
   });
   if(alive.current&&!abort.signal.aborted)onPublished(postId??undefined,tagAfter);
  }catch(error){if(alive.current){setUncertain(error instanceof PublicationUnconfirmed||abort.signal.aborted);setMessage(error instanceof Error?error.message:"Publication unavailable. Check the previous publication before retrying.");}}
  finally{clearTimeout(deadline);controller.current=null;working.current=false;if(alive.current){setBusy(false);setProgress(null);}}
 }
 async function recover(){
  if(working.current||!publicationReceiptsEnabled)return;
  working.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),15000);
  try{const auth=await awaitAbortable(authorize,abort.signal,"Recovery cancelled.");const state=await awaitAbortable(()=>recoverNativePublication(origin,owner,auth.token),abort.signal,"Recovery could not be confirmed.");
   if(alive.current&&!abort.signal.aborted){if(state==="published"){onPublished();return;}setUncertain(false);setMessage(state?recoveryMessage(state):"No pending publication.");}
  }catch(error){if(alive.current)setMessage(error instanceof Error?error.message:"Recovery unavailable.");}
  finally{clearTimeout(deadline);controller.current=null;working.current=false;if(alive.current)setBusy(false);}
 }
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:20,paddingBottom:100,gap:14}}>
  <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>Share to HoopFeed</Text>
  <Text style={{color:t.muted}}>Review your branded highlight and write a caption. Posting is public to the HoopFeed community after membership and safety checks. Your original recording is not uploaded.</Text>
  {!busy?<FeedVideo uri={receipt.uri} enabled loop={false} onFailure={failure} height={300}/>:null}
  <TextInput accessibilityLabel="HoopFeed caption" editable={!busy} multiline maxLength={2000} value={caption} onChangeText={setCaption} placeholder="Tell the community about this play…" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:14,minHeight:100,textAlignVertical:"top"}}/>
  <FeedDirectoryTagPicker value={directoryTag} disabled={busy||uncertain} onChange={setDirectoryTag}/>
  <FeedComposerTools draft={caption} onChange={setCaption} disabled={busy||uncertain} canMention={mentionLookupEnabled} canTag={identityTagsEnabled&&mentionLookupEnabled&&publicationReceiptsEnabled} tagAfter={tagAfter} onTagAfter={setTagAfter}/>
  {mentionLookupEnabled&&!busy?<MentionSuggestions owner={owner} origin={origin} draft={caption} blockedIds={[]} onSelect={(prefix,username)=>setCaption(current=>current===caption?insertMention(current,prefix,username):current)}/>:null}
  <Button disabled={busy||uncertain||!caption.trim()} onPress={()=>void publish()}>{busy?"Checking publication…":"Post branded highlight"}</Button>
  {busy?<View style={{gap:8}}><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{progress===null?"Checking access…":progress<1?"Uploading "+Math.floor(progress*100)+"%":"Waiting for safety checks…"}</Text><Button secondary onPress={()=>controller.current?.abort()}>Cancel operation</Button></View>:null}
  <Button secondary disabled={busy} onPress={()=>void recover()}>Check previous publication</Button>
  <Button secondary disabled={busy} onPress={onClose}>Back to HoopCam</Button>
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
 </ScrollView>;
}
