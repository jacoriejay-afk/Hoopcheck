import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { requireOnline } from "../src/native/network";
import { supabase } from "../src/lib/supabase";
import { createFeedCheckStore } from "../src/native/feedCheckStore";
import { readFeedChecks, readSharedFeedPost, toggleFeedCheck } from "../src/native/feedClient";
import { ScopedFeedCheck } from "./ScopedFeedCheck";

type Props={owner:string;postId:string;authorId:string;expiresAt:number;signal:AbortSignal;canWrite:boolean};
/** Mount only for the selected exact Reel under the current catalog grant. */
export function CuratedReelEngagement({owner,postId,authorId,expiresAt,signal,canWrite}:Props){
  const router=useRouter(),theme=useEntryTheme(),{language}=useNativeLanguage();
  const text=(value:string)=>nativeFeatureText(language,value);
  const [store]=useState(createFeedCheckStore);
  const [opening,setOpening]=useState(false);
  const [failed,setFailed]=useState(false);
  const [revision,setRevision]=useState(0);
  const [totalsUnavailable,setTotalsUnavailable]=useState(false);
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
    setTotalsUnavailable(false);
    void (async()=>{
      try{
        const post=await readSharedFeedPost(supabase,owner,postId,new Date(),controller.signal);
        if(!active(controller))return;
        if(post?.id!==postId||post.author_id!==authorId||post.expires_at!==null||post.post_kind==="story")throw Error("Discussion unavailable");
        const [total]=await readFeedChecks(supabase,[postId],owner,controller.signal);
        if(active(controller)&&total?.post_id===postId)store.seed(postId,{count:total.checks_count,mine:total.checked_by_me},version);
      }catch{if(active(controller))setTotalsUnavailable(true);}
    })();
  },[owner,postId,authorId,active,store,revision]);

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

  function submit(id:string){
    const controller=lease.current;
    if(id!==postId||!canWrite||!controller||!active(controller))return;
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
  }

  return <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
    <ScopedFeedCheck enabled={canWrite} store={store} id={postId} submit={submit}/>
    <Button secondary disabled={opening} onPress={()=>void openDiscussion()}>{text("Comments")}</Button>
    {totalsUnavailable?<Button secondary onPress={()=>setRevision(value=>value+1)}>{text("Retry Checks")}</Button>:null}
    {failed?<Text accessibilityRole="alert" style={{color:theme.muted}}>{text("Discussion unavailable")}</Text>:null}
  </View>;
}
