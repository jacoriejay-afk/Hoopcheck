import {useCallback,useEffect,useRef,useState} from "react";
import {useFocusEffect} from "expo-router";
import {useNativeAccount} from "./useNativeAccount";
import {useActiveScreen} from "./useActiveScreen";
import {supabase} from "../lib/supabase";
import {readReviewHomeTextFeed,type ReviewHomeTextFeed} from "./reviewHomeTextFeed";
import {sameAuthSessionToken} from "../../../../lib/auth/mfa-core";

type Value={owner:string;data:ReviewHomeTextFeed|null;error:boolean};
export function useReviewHomeTextFeed(refreshVersion=0,onFinished?:()=>void){
 const {account,loading,error}=useNativeAccount();
 const owner=account?.user.id;
 const active=useActiveScreen();
 const [value,setValue]=useState<Value|null>(null);
 const [revision,setRevision]=useState(0);
 const observed=useRef<string|null>(null);
 const finished=useRef(onFinished);
 useEffect(()=>{finished.current=onFinished;},[onFinished]);
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   const next=session?.access_token??null,previous=observed.current;
   observed.current=next;
   if(event==="SIGNED_OUT"||event==="USER_UPDATED"||((event==="SIGNED_IN"||event==="TOKEN_REFRESHED")&&previous&&next&&!sameAuthSessionToken(previous,next))){
    setValue(null);setRevision(v=>v+1);
   }
  });
  return ()=>data.subscription.unsubscribe();
 },[]);
 useFocusEffect(useCallback(()=>{
  setValue(null);
  if(!owner||!active){finished.current?.();return;}
  const controller=new AbortController();
  let live=true;
  void readReviewHomeTextFeed(supabase,controller.signal,owner).then(data=>{
   if(live&&!controller.signal.aborted)setValue({owner,data,error:false});
  }).catch(()=>{
   if(live&&!controller.signal.aborted)setValue({owner,data:null,error:true});
  }).finally(()=>{if(live)finished.current?.();});
  return ()=>{live=false;controller.abort();setValue(null);};
 },[owner,active,refreshVersion,revision]));
 const current=active&&owner&&value?.owner===owner?value:null;
 return {data:current?.data??null,loading:active&&(loading||!!owner&&!current),error:!!current?.error||!!error||!loading&&!owner,refresh:()=>setRevision(v=>v+1)};
}
