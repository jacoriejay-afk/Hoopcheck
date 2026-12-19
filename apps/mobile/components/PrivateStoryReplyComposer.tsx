import { useEffect,useLayoutEffect,useRef,useState } from "react";
import { KeyboardAvoidingView,Platform,Text,TextInput,View } from "react-native";
import { randomUUID } from "expo-crypto";
import { nativePrivateStoryRepliesEnabled,privateStoryReplyClient,type AcceptedStoryReply } from "../../../lib/hoopfeed/private-story-reply";
import { confirmStoryReply,editStoryReply,startStoryReply,sameReplyScope,type StoryReplyDraft,type StoryReplyDraftCache,type StoryReplyScope } from "../src/native/storyReplyDraft";
import { supabase } from "../src/lib/supabase";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

// Explicit source hold while production cannot execute the RPC. An env-only change cannot expose it.
const signedNativeStoryRepliesAccepted: boolean = false;
export const nativeStoryReplyReviewEnabled = signedNativeStoryRepliesAccepted && nativePrivateStoryRepliesEnabled;
const client=privateStoryReplyClient(supabase,"native");

export function PrivateStoryReplyComposer({scope,cache,active}:{scope:StoryReplyScope;cache:StoryReplyDraftCache;active:boolean}){
 const theme=useEntryTheme(),{owner,author,story,expiresAt}=scope;
 const [pair,setPair]=useState<AcceptedStoryReply|null>(null),[draft,setDraft]=useState(()=>cache.read(scope));
 const [busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const requests=useRef<{find:AbortController|null;write:AbortController|null;invalid:boolean}>({find:null,write:null,invalid:false});
 const currentScope=useRef(scope),draftRef=useRef(draft),activeRef=useRef(active);
 useLayoutEffect(()=>{activeRef.current=active;currentScope.current=scope;},[active,scope]);
 function save(next:StoryReplyDraft){
  if(!cache.save(scope,next)){setStatus("Private draft unavailable.");return false;}
  draftRef.current=next;setDraft(next);return true;
 }
 useEffect(()=>{
  const state=requests.current;
  const subscription=supabase.auth.onAuthStateChange((event,session)=>{
   if(event!=="SIGNED_OUT"&&session?.user.id===owner)return;
   state.invalid=true;state.find?.abort();state.write?.abort();cache.dropOwner(owner);
   setPair(null);setBusy(false);setStatus("");const empty=cache.read({owner,author,story,expiresAt});draftRef.current=empty;setDraft(empty);
  });
  return ()=>subscription.data.subscription.unsubscribe();
 },[owner,author,story,expiresAt,cache]);
 useEffect(()=>{
  setPair(null);setBusy(false);
  const state=requests.current;
  if(!nativeStoryReplyReviewEnabled||!active||state.invalid||Date.parse(expiresAt)<=Date.now())return;
  const ctrl=new AbortController();state.find=ctrl;
  const projection={owner,author,story,expiresAt};
  void client.accepted(projection,ctrl.signal).then(row=>{
   if(!ctrl.signal.aborted&&!state.invalid&&activeRef.current&&row&&sameReplyScope(row,currentScope.current))setPair(row);
  }).catch(()=>{/* Without a verified exact accepted pair, no composer is shown. */});
  return ()=>{ctrl.abort();if(state.find===ctrl)state.find=null;state.write?.abort();state.write=null;};
 },[active,owner,author,story,expiresAt]);
 async function send(){
  const state=requests.current;
  if(!nativeStoryReplyReviewEnabled||!pair||!activeRef.current||state.invalid||state.write||!sameReplyScope(pair,currentScope.current)||Date.parse(expiresAt)<=Date.now())return;
  const next=startStoryReply(draftRef.current,randomUUID);
  const attempt=next.attempt;
  if(!attempt||!save(next))return;
  const ctrl=new AbortController();state.write=ctrl;setBusy(true);setStatus("");
  try{
   const receipt=await client.send(pair,attempt,ctrl.signal);
   if(ctrl.signal.aborted||state.invalid||!activeRef.current||!sameReplyScope(pair,currentScope.current)||Date.parse(expiresAt)<=Date.now())return;
   const confirmed=confirmStoryReply(draftRef.current,receipt);
   if(confirmed!==draftRef.current&&save(confirmed))setStatus("Private reply sent.");
  }catch{
   if(!ctrl.signal.aborted&&!state.invalid&&activeRef.current&&sameReplyScope(pair,currentScope.current))setStatus("Reply not confirmed. Retry the same draft.");
  }finally{
   if(state.write===ctrl){state.write=null;setBusy(false);}
  }
 }
 if(!nativeStoryReplyReviewEnabled||!active||!pair||!sameReplyScope(pair,scope))return null;
 return <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined}>
  <View style={{padding:10,gap:8,borderRadius:16,backgroundColor:theme.background}}>
   <Text style={{color:theme.foreground,fontWeight:"700"}}>Reply privately in HoopChat</Text>
   <Text style={{color:theme.muted}}>Only the Story author receives your reply.</Text>
   <TextInput accessibilityLabel="Private Story reply" accessibilityHint="Only the Story author can read this message"
    placeholder="Write a private reply" placeholderTextColor={theme.muted} value={draft.text} multiline maxLength={2000}
    editable={!busy&&!draft.attempt} onChangeText={text=>save(editStoryReply(draftRef.current,text))}
    style={{minHeight:48,maxHeight:92,padding:10,borderWidth:1,borderColor:theme.border,borderRadius:12,color:theme.foreground}}/>
   <Button accessibilityLabel={draft.attempt?"Retry private Story reply":"Send private Story reply"} accessibilityState={{busy}}
    disabled={busy||(!draft.text.trim()&&!draft.attempt)} onPress={()=>void send()}>
    {busy?"Sending…":draft.attempt?"Retry private reply":"Send private reply"}
   </Button>
   {status?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{status}</Text>:null}
  </View>
 </KeyboardAvoidingView>;
}
