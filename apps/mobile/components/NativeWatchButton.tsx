import { profileActionText } from "../../../lib/mobile-copy/profile-actions-copy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {useRouter} from "expo-router";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNetwork} from "../src/native/network";
import {supabase} from "../src/lib/supabase";
import {readWithDeadline} from "../src/native/readDeadline";
import {awaitAbortable} from "../src/native/awaitAbortable";
import {requestProfileWatchlist,type WatchTargetType,type WatchEntry,type WatchAction} from "../src/native/watchlistClient";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
export function NativeWatchButton({targetType,targetId,prominent=false}:{targetType:WatchTargetType;targetId:string;prominent?:boolean}){
 const {account}=useNativeAccount();
 const active=useActiveScreen(),{offline}=useNetwork();
 if(!account||!active||offline)return null;
 return <FollowControl key={JSON.stringify([account.user.id,targetType,targetId])} owner={account.user.id} targetType={targetType} targetId={targetId} prominent={prominent}/>;
}
function FollowControl({owner,targetType,targetId,prominent}:{owner:string;targetType:WatchTargetType;targetId:string;prominent:boolean}){
 const t=useEntryTheme(),router=useRouter();
 const {language}=useNativeLanguage();
 const label=(key:Parameters<typeof profileActionText>[1])=>profileActionText(language,key);
 const [entry,setEntry]=useState<WatchEntry|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[unavailable,setUnavailable]=useState(false);
 const [followIntent,setFollowIntent]=useState<boolean|null>(null);
 const pending=useRef<AbortController|null>(null),generation=useRef(0);
 const [authRevision,setAuthRevision]=useState(0);
 async function run(action:WatchAction){
  if(pending.current)return;
  const epoch=generation.current,c=new AbortController();pending.current=c;
  const timer=setTimeout(()=>c.abort(),15000);
  const current=()=>generation.current===epoch&&!c.signal.aborted;
  const beforeEntry=entry;
  const write=action.kind==="follow-target"||action.kind==="update";
  setBusy(true);
  if(write)setFollowIntent(action.kind==="follow-target");
  const session=()=>awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getSession()),c.signal,"Watchlist session unavailable");
  try{
   const before=await session(),token=before.data.session?.access_token;
   if(!current()||before.error||before.data.session?.user.id!==owner||!token)throw Error("Session changed");
   const verify=async()=>{
    const after=await session();
    if(!current()||after.error||after.data.session?.user.id!==owner||after.data.session?.access_token!==token)throw Error("Session changed");
   };
   const result=await requestProfileWatchlist(origin,token,action,{targetType,targetId},beforeEntry,c.signal,verify,firstPartyJsonFetch);
   if(!current())return;
   setEntry(result[0]??null);setReady(true);setUnavailable(false);
  }catch{if(generation.current===epoch){setEntry(beforeEntry);setUnavailable(true);}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(generation.current===epoch){setFollowIntent(null);setBusy(false);}}}
 }
 const reload=()=>void run({kind:"read-target",targetType,targetId});
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED"||(event==="SIGNED_IN"&&session?.user.id!==owner)){
    generation.current++;pending.current?.abort();pending.current=null;setEntry(null);setReady(false);setFollowIntent(null);setUnavailable(false);setBusy(false);
    if(session?.user.id===owner)setAuthRevision(v=>v+1);
   }
  });
  return()=>{generation.current++;pending.current?.abort();pending.current=null;data.subscription.unsubscribe();};
 },[owner,targetType,targetId]);
 useEffect(()=>{reload();},[owner,targetType,targetId,authRevision]);
 const visibleFollow=followIntent??(entry?.follow===true);
 return <View style={{direction:nativeDirection(language),gap:6,maxWidth:"100%",minWidth:0,flexShrink:1}}>
  <Button secondary={!prominent} style={prominent ? { minHeight: 44, paddingVertical: 7, borderRadius: 7 } : undefined} disabled={busy} onPress={()=>{if(!ready||unavailable){reload();return;}if(entry?.follow){void run({kind:"update",id:entry.id,key:"follow",value:false});return;}void run({kind:"follow-target",targetType,targetId});}}>{label(busy&&followIntent===null?"checking":!ready?"load":visibleFollow?"following":"follow")}</Button>
  {followIntent!==null?<Text accessibilityLiveRegion="polite" style={{color:prominent?"#FFF":t.muted}}>{label("checking")}</Text>:null}
  {unavailable&&ready&&!busy?<Button secondary onPress={reload}>{label("load")}</Button>:null}
  {ready&&!busy&&!unavailable&&entry?.follow?<Button secondary onPress={()=>router.push("/account/watchlist")}>{label("manage")}</Button>:null}
  {unavailable?<Text accessibilityRole="alert" style={{color:prominent ? "#FFF" : t.muted}}>{label("unavailable")}</Text>:null}
 </View>;
}
