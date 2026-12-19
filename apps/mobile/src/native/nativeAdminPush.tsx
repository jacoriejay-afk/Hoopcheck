import {useEffect} from "react";
import {AppState} from "react-native";
import {useRouter} from "expo-router";
import {adminPushSupported,adminPushStatus,refreshAdminPush} from "./adminPushDevice";
import {createAdminPushTapHandler} from "../../../../lib/admin-ops/push-tap";
import {useNetwork} from "./network";
export function NativeAdminPush({owner}:{owner:string|null}){
 const router=useRouter(),{offline}=useNetwork();
 useEffect(()=>{
  if(!adminPushSupported||!owner||offline)return;
  const scope=new AbortController(),uid=owner;
  let dispose=()=>{},refreshing=false;
  const bounded=async<T,>(task:(signal:AbortSignal)=>Promise<T>)=>{
   const c=new AbortController(),abort=()=>c.abort(),timer=setTimeout(abort,12000);
   if(scope.signal.aborted)abort();scope.signal.addEventListener("abort",abort,{once:true});
   try{return await task(c.signal);}finally{clearTimeout(timer);scope.signal.removeEventListener("abort",abort);}
  };
  const sync=async()=>{
   if(refreshing||scope.signal.aborted||AppState.currentState!=="active")return;
   refreshing=true;try{await bounded(s=>refreshAdminPush(uid,s));}catch{}finally{refreshing=false;}
  };
  const tap=createAdminPushTapHandler();
  void import("expo-notifications").then(n=>{
   if(scope.signal.aborted)return;
   const response=async(reply:import("expo-notifications").NotificationResponse)=>{
    if(reply.actionIdentifier!==n.DEFAULT_ACTION_IDENTIFIER||scope.signal.aborted)return;
    const request=reply.notification.request;
    const opened=await tap(request.identifier,request.content.data,scope.signal,()=>bounded(s=>adminPushStatus(uid,s)),()=>router.push("/settings"));
    if(opened&&!scope.signal.aborted){
     const latest=n.getLastNotificationResponse?.();
     if(latest?.notification.request.identifier===request.identifier&&latest.actionIdentifier===n.DEFAULT_ACTION_IDENTIFIER)await n.clearLastNotificationResponseAsync();
    }
   };
   const responses=n.addNotificationResponseReceivedListener(reply=>{void response(reply).catch(()=>{});});
   const tokens=n.addPushTokenListener(()=>{void sync();});
   const state=AppState.addEventListener("change",value=>{if(value==="active")void sync();});
   dispose=()=>{responses.remove();tokens.remove();state.remove();};
   const last=n.getLastNotificationResponse?.();if(last)void response(last).catch(()=>{});
   void sync();
  }).catch(()=>{});
  return()=>{scope.abort();dispose();};
 },[owner,offline,router]);
 return null;
}
