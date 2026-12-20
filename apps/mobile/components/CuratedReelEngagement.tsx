import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ReelRailAction } from "./ReelRailAction";
import { firstPartyTextFormFetch } from "../src/native/firstPartyJsonFetch";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { requireOnline } from "../src/native/network";
import { supabase } from "../src/lib/supabase";
import { createFeedCheckStore } from "../src/native/feedCheckStore";
import { feedAction, readFeedSaved, readFeedChecks, readSharedFeedPost, toggleFeedCheck } from "../src/native/feedClient";


type Props={owner:string;origin:string;postId:string;authorId:string;expiresAt:number;signal:AbortSignal;canWrite:boolean;checkSequence:number;onShare:()=>void};
/** Mount only for the selected exact Reel under the current catalog grant. */
export function CuratedReelEngagement({owner,origin,postId,authorId,expiresAt,signal,canWrite,checkSequence,onShare}:Props){
  const router=useRouter(),{language}=useNativeLanguage();
  const text=(value:string)=>nativeFeatureText(language,value);
  const [store]=useState(createFeedCheckStore);
  const [opening,setOpening]=useState(false);
  const [failed,setFailed]=useState(false);
  const [revision,setRevision]=useState(0);
  const [saved,setSaved]=useState<boolean|undefined>();
  const [saving,setSaving]=useState(false);
  const [saveFailed,setSaveFailed]=useState(false);
  const saveLock=useRef(false);
  const acknowledgedCheck=useRef(0);
  const subscribe=useCallback((fn:()=>void)=>store.subscribe(postId,fn),[store,postId]);
  const snapshot=useCallback(()=>store.get(postId),[store,postId]);
  const check=useSyncExternalStore(subscribe,snapshot,snapshot);
  const lease=useRef<AbortController|null>(null);
  const openLock=useRef(false);
  const active=useCallback((controller:AbortController)=>!signal.aborted&&!controller.signal.aborted&&
    AppState.currentState==="active"&&Date.now()<expiresAt,[signal,expiresAt]);

  useEffect(()=>{
    const controller=new AbortController();
    lease.current=controller;
    const abort=()=>controller.abort();
    if(signal.aborted)abort();
    else signal.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,Math.max(0,expiresAt-Date.now()));
    return ()=>{abort();clearTimeout(timer);signal.removeEventListener("abort",abort);lease.current=null;};
  },[owner,postId,authorId,expiresAt,signal]);

  useEffect(()=>{
    const controller=lease.current;
    if(!controller||!active(controller))return;
    const version=store.revision();
    setSaved(undefined);
    void (async()=>{
      try{
        const post=await readSharedFeedPost(supabase,owner,postId,new Date(),controller.signal);
        if(!active(controller))return;
        if(post?.id!==postId||post.author_id!==authorId||post.expires_at!==null||post.post_kind==="story")throw Error("Discussion unavailable");
        const [totals,bookmarks]=await Promise.allSettled([readFeedChecks(supabase,[postId],owner,controller.signal),canWrite?readFeedSaved(supabase,owner,[postId]):Promise.resolve(undefined)]);
        if(!active(controller))return;
        if(totals.status==="fulfilled"&&totals.value[0]?.post_id===postId) {
          const total=totals.value[0];
          store.seed(postId,{count:total.checks_count,mine:total.checked_by_me},version);
        }
        if(bookmarks.status==="fulfilled"&&bookmarks.value)setSaved(bookmarks.value.includes(postId));
      }catch{if(active(controller))setFailed(true);}
    })();
  },[owner,postId,authorId,active,store,revision,canWrite]);

  async function openDiscussion(){
    const controller=lease.current;
    if(!controller||!active(controller)||openLock.current)return;
    openLock.current=true;setOpening(true);setFailed(false);
    try{
      const post=await readSharedFeedPost(supabase,owner,postId,new Date(),controller.signal);
      if(!active(controller))return;
      if(post?.id!==postId||post.author_id!==authorId||post.expires_at!==null||post.post_kind==="story")throw Error("Discussion unavailable");
      router.push({pathname:"/feed",params:{post:postId,focus:"1",comments:"1"}});
    }catch{if(active(controller))setFailed(true);}
    finally{openLock.current=false;if(!controller.signal.aborted)setOpening(false);}
  }

  const submit=useCallback((id:string,onlyAdd=false)=>{
    const controller=lease.current;
    if(id!==postId||!canWrite||!controller||!active(controller))return;
    const state=store.get(postId);
    if(!state?.verified||(onlyAdd&&state.mine))return;
    const attempt=store.start(postId,"toggle");
    if(!attempt)return;
    void (async()=>{
      try{
        await requireOnline();
        if(!active(controller))return;
        const post=await readSharedFeedPost(supabase,owner,postId,new Date(),controller.signal);
        if(!active(controller))return;
        if(post?.id!==postId||post.author_id!==authorId||post.expires_at!==null||post.post_kind==="story")throw Error("Discussion unavailable");
        const [row]=await toggleFeedCheck(supabase,owner,postId,attempt.previous.mine,controller.signal);
        if(!active(controller))return;
        if(row?.post_id!==postId)throw Error("Check unavailable");
        store.settle(attempt,{count:row.checks_count,mine:row.checked_by_me});
      }catch{
        if(!active(controller))return;
        store.settle(attempt,undefined,"Check couldn’t be confirmed. Refresh to verify.");
        // A lost acknowledgment might follow a committed write. Read, never compensate.
        setRevision(value=>value+1);
      }
    })();
  },[active,authorId,canWrite,owner,postId,store]);
  useEffect(()=>{
    if(!checkSequence||acknowledgedCheck.current===checkSequence)return;
    acknowledgedCheck.current=checkSequence;
    submit(postId,true);
  },[checkSequence,postId,submit]);

  async function toggleSaved(){
    const controller=lease.current;
    if(!canWrite||!controller||!active(controller)||saved===undefined||saveLock.current)return;
    saveLock.current=true;setSaving(true);setSaveFailed(false);
    try{
      await requireOnline();
      if(!active(controller))return;
      const post=await readSharedFeedPost(supabase,owner,postId,new Date(),controller.signal);
      if(!active(controller)||post?.id!==postId||post.author_id!==authorId||post.expires_at!==null||post.post_kind==="story")throw Error("Save unavailable");
      const session=await supabase.auth.getSession();
      if(!active(controller)||session.error||session.data.session?.user.id!==owner)throw Error("Save unavailable");
      await feedAction(origin,session.data.session.access_token,"bookmark",postId,!saved,
        (url,options)=>firstPartyTextFormFetch(url,{...options,signal:controller.signal}));
      if(active(controller))setSaved(!saved);
    }catch{
      if(active(controller)){setSaved(undefined);setSaveFailed(true);setRevision(v=>v+1);}
    }finally{saveLock.current=false;if(active(controller))setSaving(false);}
  }

  return <View style={{alignItems:"center",gap:8}}>
    <ReelRailAction label={check?.mine?"Remove Check":"Check Reel"} icon={check?.mine?"arrow-up-circle":"arrow-up-circle-outline"}
      selected={check?.mine} disabled={!canWrite||!check?.verified||check.pending} count={check?.verified?check.count:undefined} onPress={()=>submit(postId)}/>
    <ReelRailAction label={text("Comments")} icon="chatbubble-outline" disabled={opening} onPress={()=>void openDiscussion()}/>
    <ReelRailAction label="Share Reel" icon="arrow-redo-outline" onPress={onShare}/>
    <ReelRailAction label={saved?"Remove saved Reel":"Save Reel"} icon={saved?"bookmark":"bookmark-outline"} selected={saved}
      disabled={!canWrite||saving||saved===undefined} onPress={()=>void toggleSaved()}/>
    {failed||saveFailed||check?.notice?<Text accessibilityRole="alert" numberOfLines={2} style={{color:"#FFFFFF",fontSize:11,maxWidth:68,textAlign:"center",backgroundColor:"#151515"}}>{failed?text("Discussion unavailable"):saveFailed?"Save unavailable":"Check unconfirmed"}</Text>:null}
  </View>;
}
