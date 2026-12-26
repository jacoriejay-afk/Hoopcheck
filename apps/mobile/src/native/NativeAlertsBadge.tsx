import {nativeFollowPrivacyEnabled,readFollowAccountMode} from "./followPrivacyClient";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState, DeviceEventEmitter, Platform } from "react-native";
import { FOREGROUND_RETURN_EVENT, shouldRefreshOnForeground, type ForegroundReturn } from "./foregroundReturn";
import { supabase } from "../lib/supabase";
import { subscribeChatPushRefresh } from "./nativeChatPush";
import { readUnreadNotificationCount, verifiedAlertSession, withAlertDeadline } from "./notifications";
import { useNetwork } from "./network";

const Badge=createContext(0);
const followListeners=new Set<(owner:string,count:number)=>void>();
export function publishFollowRequestBadge(owner:string,count:number){for(const listener of followListeners)listener(owner,count);}
const listeners=new Set<(owner:string,count?:number)=>void>();
export function publishAlertsBadge(owner:string,count?:number){for(const listener of listeners)listener(owner,count);}

/** Never guess from the first notifications page or share another account's count. */
export function NativeAlertsBadgeProvider({owner,visible,children}:{owner:string|null;visible:boolean;children:ReactNode}){
  const {offline}=useNetwork();
  const [follow,setFollow]=useState<{owner:string;count:number}|null>(null);
  const [result,setResult]=useState<{owner:string;count:number}|null>(null);
  useEffect(()=>{
    if(!owner||offline)return;
    let active=true,loading=false,retry=false,revision=0;
    async function refresh(){
      if(!active||!visible||(AppState.currentState!=="active"&&AppState.currentState!==null))return;
      if(loading){retry=true;return;}
      loading=true;
      const check=revision;
      try {
        const count=await withAlertDeadline(async signal=>{
          const scope=await verifiedAlertSession(supabase,signal,owner??undefined);
          const next=await readUnreadNotificationCount(supabase,scope);
          const after=await supabase.auth.getSession();
          if(signal.aborted||after.error||after.data.session?.user.id!==owner||"Bearer "+after.data.session.access_token!==scope.bearer)throw Error("Account changed.");
          return next;
        },7000);
        if(active&&check===revision&&owner)setResult({owner,count});
      } catch {
        if(active&&check===revision)setResult(null);
      } finally {
        loading=false;
        if(retry&&active){retry=false;void refresh();}
      }
    }
    const apply=(id:string,count?:number)=>{
      if(!active||id!==owner)return;
      revision++;
      if(typeof count==="number"&&Number.isSafeInteger(count)&&count>=0)setResult({owner,count});
      else void refresh();
    };
    const {data}=supabase.auth.onAuthStateChange((_event,session)=>{
      if(session?.user.id!==owner){revision++;setResult(null);}
    });
    const push=subscribeChatPushRefresh(id=>apply(id));
    listeners.add(apply);
    let activeSince = 0;
    const onActive=AppState.addEventListener("change",state=>{
      if(state!=="active")return;
      activeSince=Date.now();
      if(Platform.OS==="web")void refresh();
    });
    const foreground=DeviceEventEmitter.addListener(FOREGROUND_RETURN_EVENT,(event:ForegroundReturn)=>{
      if(shouldRefreshOnForeground(event,owner))void refresh();
    });
    // Fetch on return from Alerts, including when a read receipt outlives that screen.
    // The bounded foreground poll also covers new alerts with device push turned off.
    void refresh();
    const periodic=visible?setInterval(()=>{if(Date.now()-activeSince>=30_000)void refresh();},30_000):null;
    return ()=>{active=false;if(periodic!==null)clearInterval(periodic);onActive.remove();foreground.remove();data.subscription.unsubscribe();push();listeners.delete(apply);};
  },[owner,offline,visible]);
  useEffect(()=>{
    if(!nativeFollowPrivacyEnabled||!owner||offline||!visible)return;
    let alive=true,loading=false,revision=0;const controller=new AbortController();
    const apply=(id:string,count:number)=>{if(alive&&id===owner&&Number.isSafeInteger(count)&&count>=0){revision++;setFollow({owner,count});}};
    const refresh=async()=>{if(!alive||loading||AppState.currentState!=="active")return;loading=true;const rev=revision;try{const value=await readFollowAccountMode(owner,controller.signal);if(alive&&rev===revision)setFollow(value.status==="ok"&&value.pending_count!==null?{owner,count:value.pending_count}:null);}finally{loading=false;}};
    followListeners.add(apply);const auth=supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==owner){revision++;setFollow(null);}});
    const foreground=AppState.addEventListener("change",state=>{if(state==="active")void refresh();});
    void refresh();const poll=setInterval(()=>void refresh(),30000);return()=>{alive=false;controller.abort();clearInterval(poll);foreground.remove();auth.data.subscription.unsubscribe();followListeners.delete(apply);setFollow(null);};
  },[owner,offline,visible]);
  return <Badge.Provider value={(result?.owner===owner&&!offline?result.count:0)+(nativeFollowPrivacyEnabled&&follow?.owner===owner&&!offline?follow.count:0)}>{children}</Badge.Provider>;
}
export function useNativeAlertsBadge(){return useContext(Badge);}
