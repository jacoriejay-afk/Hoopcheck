import {useCallback,useLayoutEffect,useState,useSyncExternalStore} from "react";
import {Platform} from "react-native";
import * as SecureStore from "../lib/scopedSecureStore";
import {emptyCommentDrafts,type CommentDrafts} from "./commentDraftMemory";
import {createNativeCommentDraftStore} from "./commentDraftStorage";

const nativeStore=createNativeCommentDraftStore({
 read:key=>SecureStore.getItemAsync(key,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),
 write:(key,value)=>SecureStore.setItemAsync(key,value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),
 remove:key=>SecureStore.deleteItemAsync(key,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),
});
const empty={drafts:emptyCommentDrafts(),status:"ready" as const};
const noop=()=>{};
export function useCommentDrafts(owner:string){
 const nativeOwner=Platform.OS==="web"?"":owner;
 const subscribe=useCallback((notify:()=>void)=>nativeOwner?nativeStore.subscribe(nativeOwner,notify):noop,[nativeOwner]);
 const get=useCallback(()=>nativeOwner?nativeStore.snapshot(nativeOwner):empty,[nativeOwner]);
 const native=useSyncExternalStore(subscribe,get,get);
 const [web,setWeb]=useState(emptyCommentDrafts);
 useLayoutEffect(()=>{if(Platform.OS==="web")setWeb(current=>current.owner===owner?current:emptyCommentDrafts(owner));},[owner]);
 const update=useCallback((change:(drafts:CommentDrafts)=>CommentDrafts)=>{
  if(nativeOwner)nativeStore.change(nativeOwner,change);
  else if(Platform.OS==="web")setWeb(change);
 },[nativeOwner]);
 const retry=useCallback(()=>{if(nativeOwner)nativeStore.retry(nativeOwner);},[nativeOwner]);
 return {drafts:Platform.OS==="web"?web:native.drafts,update,retry,status:native.status};
}
