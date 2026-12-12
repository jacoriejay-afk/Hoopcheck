import {useEffect,useRef,useState} from "react";
import ScopedFanGroupVideoComposer from "./ScopedFanGroupVideoComposer";
import ScopedFanGroupPhotoComposer from "./ScopedFanGroupPhotoComposer";
import {Text,TextInput,View} from "react-native";
import * as Crypto from "expo-crypto";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import type {GroupMembership} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedSubmission,validSubmissionText} from "../../../lib/team-hq/scoped-group-submission.mjs";
const submissionEnabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_SUBMISSION_ACCEPTED==="true";
const makeRequestId=()=>Crypto.randomUUID();
export default function ScopedFanGroupComposer({membership,postId}:{membership:GroupMembership;postId?:string}){
 const theme=useEntryTheme();const [body,setBody]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[retryLocked,setRetryLocked]=useState(false);
 const pending=useRef<AbortController|null>(null),attempt=useRef<{id:string;body:string}|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function submit(){
  if(!submissionEnabled||!membership.member||pending.current||!validSubmissionText(body))return;
  let item=attempt.current;
  if(!item){try{item={id:makeRequestId(),body};attempt.current=item;setRetryLocked(true);}catch{setMessage("Secure request creation unavailable.");return;}}
  if(item.body!==body)return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  try{
   await requestScopedSubmission({enabled:submissionEnabled,membership,kind:postId?"comment":"post",parentPostId:postId??null,requestId:item.id,body:item.body,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
   if(pending.current===c&&!c.signal.aborted){attempt.current=null;setRetryLocked(false);setBody("");setMessage("Submitted for review. Not published.");}
  }catch{if(pending.current===c&&!c.signal.aborted)setMessage("Submission not confirmed. Retry the same draft; do not submit it again separately.");}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!submissionEnabled||!membership.member)return null;

 return <View style={{gap:theme.spacing.sm}}><Text style={{color:theme.foreground}}>{postId?"Write a comment":"Create a post"}</Text><TextInput accessibilityLabel={postId?"Comment text":"Post text"} maxLength={2000} value={body} editable={!busy&&!retryLocked} onChangeText={setBody} style={{color:theme.foreground}}/><Button secondary disabled={busy||!validSubmissionText(body)} onPress={()=>void submit()}>{busy?"Submitting…":retryLocked?"Retry submission":"Submit for review"}</Button><Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{message}</Text>{!postId&&<ScopedFanGroupPhotoComposer key={membership.userId+":"+membership.groupId} membership={membership}/>}{!postId && <ScopedFanGroupVideoComposer key={membership.userId + ":" + membership.groupId} membership={membership} />}</View>;
}
