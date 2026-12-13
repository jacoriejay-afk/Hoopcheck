import {useState,useRef,useEffect} from "react";
import {View,Text,AppState} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {identityTagsEnabled,identityTagRequest} from "../src/native/identityTags";
import {mentionLookupEnabled,insertMention} from "../src/native/mentionSuggestions";
import {FeedComposerTools} from "./FeedComposerTools";
import {FeedDraftTagPicker} from "./FeedDraftTagPicker";
import {MentionSuggestions} from "./MentionSuggestions";
import {FeedDirectoryTagPicker} from "./FeedDirectoryTagPicker";
import type {FeedDirectoryTag} from "../src/native/feedDirectoryTag";
import type {ReelPlayerTag} from "../src/native/reelDraftPolicy";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
export function ReelCaptionTools({owner,caption,onCaption,tags,onTags,directoryTag,onDirectory,disabled}:{owner:string;caption:string;onCaption:(s:string)=>void;tags:ReelPlayerTag[];onTags:(tags:ReelPlayerTag[])=>void;directoryTag?:FeedDirectoryTag;onDirectory?:(tag?:FeedDirectoryTag)=>void;disabled:boolean}){
 const [expanded,setExpanded]=useState(tags.length>0);
 const canTag=identityTagsEnabled&&mentionLookupEnabled;
 return <View style={{gap:8}}>
  {onDirectory?<FeedDirectoryTagPicker value={directoryTag} onChange={onDirectory} disabled={disabled}/>:null}
  <FeedComposerTools draft={caption} onChange={onCaption} disabled={disabled} canMention={mentionLookupEnabled} canTag={canTag} tagAfter={expanded} onTagAfter={value=>{setExpanded(value);if(!value)onTags([]);}}/>
  {mentionLookupEnabled&&!disabled?<MentionSuggestions owner={owner} origin={origin} draft={caption} blockedIds={[]} onSelect={(prefix,username)=>onCaption(insertMention(caption,prefix,username))}/>:null}
  {canTag&&expanded?<FeedDraftTagPicker owner={owner} origin={origin} disabled={disabled} blockedIds={[]} items={tags} onChange={onTags}/>:null}
 </View>;
}
export function ReelTagReview({owner,postId,tags,onClose,enabled}:{owner:string;postId:string;tags:ReelPlayerTag[];onClose:()=>void;enabled:boolean}){
 const t=useEntryTheme(),[remaining,setRemaining]=useState(tags),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),alive=useRef(false);
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener("change",s=>{if(s!=="active")pending.current?.abort();});return()=>{alive.current=false;pending.current?.abort();sub.remove();};},[]);
 async function send(tag:ReelPlayerTag){
  if(!enabled||!identityTagsEnabled||pending.current||!remaining.some(row=>row.id===tag.id))return;
  const abort=new AbortController();pending.current=abort;setBusy(true);setMessage("");
  const deadline=setTimeout(()=>abort.abort(),12000);
  try{const result=await identityTagRequest(supabase,origin,owner,abort.signal,undefined,{action:"create",post_id:postId,tagged_id:tag.id,kind:"video",media_index:0},firstPartyJsonFetch);
   if(alive.current&&!abort.signal.aborted){setRemaining(old=>old.filter(row=>row.id!==tag.id));setMessage(result.status==="duplicate"?"Request already recorded.":"Tag request sent; recipient acceptance is required.");}
  }catch{if(alive.current)setMessage("Request not confirmed. Review tags in HoopFeed before retrying.");}
  finally{clearTimeout(deadline);pending.current=null;if(alive.current)setBusy(false);}
 }
 return <View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Review video tags</Text><Text style={{color:t.muted}}>The source was confirmed. Send individual requests; access and eligibility are checked again by the server. No tag is accepted automatically.</Text>
  {remaining.map(tag=><View key={tag.id} style={{gap:5}}><Text style={{color:t.foreground}}>@{tag.username}</Text><Button secondary disabled={busy||!enabled} onPress={()=>void send(tag)}>Send tag request</Button><Button secondary disabled={busy} onPress={()=>setRemaining(old=>old.filter(row=>row.id!==tag.id))}>Skip</Button></View>)}
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
  <Button disabled={busy} onPress={onClose}>{remaining.length?"Continue without remaining tags":"Continue to Reel review"}</Button>
 </View>;
}
