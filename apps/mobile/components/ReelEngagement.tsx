import {useEffect,useRef,useState} from "react";
import {AppState,Pressable,Text,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {supabase} from "../src/lib/supabase";
import {readFeedChecks,readFeedSaved,readSharedFeedPost,toggleFeedCheck,feedAction} from "../src/native/feedClient";
import {firstPartyTextFormFetch} from "../src/native/firstPartyJsonFetch";
import type {CuratedNativeReel} from "../src/native/nativeReelCatalog";
type Status={count:number;mine:boolean;saved:boolean};
export function ReelEngagement({owner,origin,reel,canWrite,enabled,onComments,onShare,onProfile}:{owner:string;origin:string;reel:CuratedNativeReel;canWrite:boolean;enabled:boolean;onComments:()=>void;onShare:()=>void;onProfile?:()=>void}){
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[revision,setRevision]=useState(0);
 const live=useRef(false),lock=useRef(false),access=useRef(enabled),write=useRef(canWrite);
 useEffect(()=>{access.current=enabled;write.current=canWrite;},[enabled,canWrite]);
 const current=()=>live.current&&access.current&&AppState.currentState==="active";
 async function verify(){
  if(!current())throw Error("Reel access changed.");
  const first=await supabase.auth.getSession();
  if(first.error||first.data.session?.user.id!==owner||!first.data.session.access_token||!current())throw Error("Verify your account.");
  const post=await readSharedFeedPost(supabase,owner,reel.id);
  if(!current()||!post||post.id!==reel.id||post.author_id!==reel.authorId||post.status!=="approved"||post.expires_at!==null||post.shared_post_id!==null||post.post_kind==="story"||!post.video_url)throw Error("Reel source unavailable.");
  const after=await supabase.auth.getSession();
  if(after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==first.data.session.access_token||!current())throw Error("Reel access changed.");
  return after.data.session.access_token;
 }
 async function read(){
  await verify();
  const [checks,saved]=await Promise.all([readFeedChecks(supabase,[reel.id],owner),readFeedSaved(supabase,owner,[reel.id])]);
  await verify();
  const check=checks.find(row=>row.post_id===reel.id);
  if(!check)throw Error("Engagement unavailable.");
  return {count:check.checks_count,mine:check.checked_by_me,saved:saved.includes(reel.id)};
 }
 useEffect(()=>{
  live.current=true;let valid=true;setStatus(null);setMessage("");
  if(enabled){void read().then(value=>{if(valid&&current())setStatus(value);}).catch(()=>{if(valid&&current())setMessage("Engagement unavailable. Tap retry.");});}
  const sub=AppState.addEventListener("change",state=>{if(state!=="active"){live.current=false;setStatus(null);}});
  const auth=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION"){live.current=false;setStatus(null);}});
  return()=>{valid=false;live.current=false;sub.remove();auth.data.subscription.unsubscribe();};
  // Scope is keyed by the parent to the active catalog source.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner,reel.id,reel.source.expiresAt,enabled,revision]);
 async function change(kind:"check"|"save"){
  if(!status||!write.current||!current()||lock.current)return;
  lock.current=true;setBusy(true);setMessage("");
  try{
   const bearer=await verify();if(!write.current||!current())throw Error("Access changed.");
   if(kind==="check")await toggleFeedCheck(supabase,owner,reel.id,status.mine);
   else await feedAction(origin,bearer,"bookmark",reel.id,!status.saved,firstPartyTextFormFetch);
   const actual=await read();if(current())setStatus(actual);
  }catch{if(current()){setStatus(null);setMessage("Action not confirmed. Retry to check the current state.");}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 async function open(action:()=>void){if(!current()||lock.current)return;lock.current=true;try{await verify();if(current())action();}catch{if(current())setMessage("Reel source unavailable.");}finally{lock.current=false;}}
 const creator=reel.creator;
 const touch={minHeight:44,minWidth:44,alignItems:"center" as const,justifyContent:"center" as const,gap:2};
 return <View style={{gap:6}}>
 {creator?<Pressable accessibilityRole="button" disabled={!enabled||!onProfile} onPress={()=>void open(()=>onProfile?.())} style={{minHeight:44,justifyContent:"center"}}><Text numberOfLines={1} style={{color:"#fff",fontWeight:"800"}}>{creator.name}{creator.username?" · @"+creator.username:""}</Text></Pressable>:null}
 <View style={{flexDirection:"row",justifyContent:"space-between",gap:4}}>
 <Pressable accessibilityRole="button" accessibilityLabel={status?.mine?"Remove Check":"Check Reel"} accessibilityState={{selected:status?.mine===true,disabled:!canWrite||!status||busy||!enabled}} disabled={!canWrite||!status||busy||!enabled} onPress={()=>void change("check")} style={touch}><Ionicons name={status?.mine?"arrow-up-circle":"arrow-up-outline"} size={24} color={status?.mine?"#FF863F":"#fff"}/><Text style={{color:"#fff",fontSize:12}}>{status?status.count:"—"}</Text></Pressable>
 <Pressable accessibilityRole="button" accessibilityLabel="Reel comments" disabled={!enabled} onPress={()=>void open(onComments)} style={touch}><Ionicons name="chatbubble-outline" size={24} color="#fff"/><Text style={{color:"#fff",fontSize:12}}>Comments</Text></Pressable>
 <Pressable accessibilityRole="button" accessibilityLabel="Share Reel source post" disabled={!enabled} onPress={()=>void open(onShare)} style={touch}><Ionicons name="share-outline" size={24} color="#fff"/><Text style={{color:"#fff",fontSize:12}}>Share</Text></Pressable>
 <Pressable accessibilityRole="button" accessibilityLabel={status?.saved?"Remove saved Reel source":"Save Reel source"} accessibilityState={{selected:status?.saved===true,disabled:!canWrite||!status||busy||!enabled}} disabled={!canWrite||!status||busy||!enabled} onPress={()=>void change("save")} style={touch}><Ionicons name={status?.saved?"bookmark":"bookmark-outline"} size={24} color="#fff"/><Text style={{color:"#fff",fontSize:12}}>{status?.saved?"Saved":"Save"}</Text></Pressable>
 </View>
 {message?<Pressable accessibilityRole="button" disabled={!enabled||busy} onPress={()=>setRevision(v=>v+1)} style={{minHeight:44,justifyContent:"center"}}><Text accessibilityLiveRegion="polite" style={{color:"#fff",fontSize:12}}>{message} Retry</Text></Pressable>:null}
 </View>;
}
