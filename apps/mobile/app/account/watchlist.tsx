import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
import {useEffect,useRef,useState} from "react";
import { Alert, Pressable, ScrollView, Switch, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {useRouter} from "expo-router";
import {Button,GlassCard} from "../../src/primitives";
import {Ionicons} from "@expo/vector-icons";
import {CourtWorkspaceIntro} from "../../components/CourtWorkspaceIntro";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {readWithDeadline} from "../../src/native/readDeadline";
import {awaitAbortable} from "../../src/native/awaitAbortable";
import {requestWatchlist,confirmWatchlistReadback,alertKeys,type AlertKey,type WatchEntry} from "../../src/native/watchlistClient";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
const labels:Record<AlertKey,string>={alert_reviews:"Reviews",alert_ratings:"Ratings",alert_updates:"Updates",alert_trust_score:"Trust score",alert_roster_spots:"Roster openings",alert_pay_warning:"Payment warnings"};
export default function WatchlistScreen(){
 const t=useEntryTheme(),{account,loading,retry}=useNativeAccount();
 if(!account)return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text style={{...t.type.ui,...t.type.body,color:t.foreground}}>{loading?"Checking your account…":"Verify access first."}</Text><Button secondary onPress={retry}>Retry account access</Button></View>;
 return <WatchlistContent key={account.user.id} owner={account.user.id}/>;
}
function WatchlistContent({owner}:{owner:string}){
 const t=useEntryTheme(),router=useRouter(),active=useActiveScreen();
 const {language}=useNativeLanguage();
 const direction=nativeDirection(language);
 const [expanded,setExpanded]=useState<string|null>(null);
 const [entries,setEntries]=useState<WatchEntry[]|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const epoch=useRef(0),pending=useRef<AbortController|null>(null),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 // Invalidate visible private rows and abort any mutation when the verified session changes.
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED"||(event==="SIGNED_IN"&&session?.user.id!==owner)){
    epoch.current++;pending.current?.abort();pending.current=null;
    setEntries(null);setExpanded(null);setMessage("");setBusy(false);
    if(session?.user.id===owner)setRevision(v=>v+1);
   }
  });
  return()=>data.subscription.unsubscribe();
 },[owner]);
 async function run(action:Extract<Parameters<typeof requestWatchlist>[2],{kind:"read"|"update"|"remove"}>){
  const entry=action.kind==="read"?null:entries?.find(row=>row.id===action.id);
  if(!active||pending.current||action.kind!=="read"&&!entry)return;
  const generation=epoch.current,controller=new AbortController();pending.current=controller;
  const deadline=setTimeout(()=>controller.abort(),15000);
  setBusy(true);setMessage("");
  const current=()=>mounted.current&&epoch.current===generation&&!controller.signal.aborted;
  const session=()=>awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getSession()),controller.signal,"Watchlist session unavailable");
  try{
   const before=await session();
   const token=before.data.session?.access_token;
   if(!current()||before.error||before.data.session?.user.id!==owner||!token)throw Error("Session changed");
   const result=await requestWatchlist(origin,token,action,controller.signal,firstPartyJsonFetch);
   const after=await session();
   if(!current()||after.error||after.data.session?.user.id!==owner||after.data.session?.access_token!==token)throw Error("Session changed");
   if(action.kind==="read")setEntries(result);
   else{
    if(!entry)throw Error("Missing target");
    const readback=await requestWatchlist(origin,token,{kind:"read-target",targetType:entry.targetType,targetId:entry.targetId},controller.signal,firstPartyJsonFetch);
    const final=await session();
    if(!current()||final.error||final.data.session?.user.id!==owner||final.data.session?.access_token!==token||!confirmWatchlistReadback(action,entry,result,readback))throw Error("Change not confirmed");
    if(action.kind==="remove")setEntries(old=>old?.filter(e=>e.id!==action.id)??null);
    else setEntries(old=>old?.map(e=>e.id===action.id?readback[0]:e)??null);
   }
  }catch{
   if(mounted.current&&epoch.current===generation){setEntries(null);setMessage(action.kind==="read"?"Unable to load your watchlist.":"Change not confirmed. Reload before retrying.");}
  }finally{
   clearTimeout(deadline);
   if(pending.current===controller){pending.current=null;if(mounted.current){setBusy(false);if(epoch.current!==generation)setRevision(v=>v+1);}}
  }
 }
 useEffect(()=>{
  epoch.current++;setEntries(null);setMessage("");
  if(active&&!pending.current)void run({kind:"read"});
  return()=>{epoch.current++;pending.current?.abort();};
 },[active,owner,revision]);
 function open(entry:WatchEntry){
  if(entry.targetType==="team")router.push({pathname:entry.targetSide==="womens"?"/womens/[id]":"/teams/[id]",params:{id:entry.targetId}});
  else if(entry.targetType==="coach")router.push({pathname:"/coaches/[id]",params:{id:entry.targetId}});
  else router.push({pathname:"/leagues/[id]",params:{id:entry.targetId}});
 }
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{width:"100%",maxWidth:720,alignSelf:"center",direction,padding:t.spacing.lg,paddingBottom:120,gap:t.spacing.md}}>
  <CourtWorkspaceIntro icon="bookmark-outline" title="Following & alerts" description="Your saved teams, coaches and leagues. Notification delivery depends on feature availability." />
  <Button secondary disabled={busy||!active} onPress={()=>{setRevision(v=>v+1);}}>{busy?"Working…":"Refresh watchlist"}</Button>
  {message?<Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{message}</Text>:null}
  {active&&entries?.length===0?<Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Your watchlist is empty. Follow teams, coaches or leagues to see them here.</Text>:null}
  {active&&entries?.map(entry=><GlassCard key={entry.id} style={{gap:t.spacing.md}}>
   <View style={{flexDirection:"row",alignItems:"center",gap:9}}><Ionicons name={entry.targetType==="team"?"basketball-outline":entry.targetType==="coach"?"person-outline":"trophy-outline"} accessible={false} size={22} color={t.accentText}/><View style={{flex:1,minWidth:0,gap:3}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{entry.targetName||"Directory entry"}</Text><Text style={{...t.type.metadata,color:t.muted}}>{entry.targetType==="team"?"Team":entry.targetType==="coach"?"Coach":"League"}</Text></View></View>
   {entry.targetName&&(entry.targetType!=="team"||entry.targetSide)?<Button secondary onPress={()=>open(entry)}>Open profile</Button>:null}
   <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:t.spacing.md,minHeight:t.touch.standard}}><Text style={{...t.type.ui,...t.type.body,flex:1,minWidth:0,color:t.foreground}}>Follow</Text><Switch accessibilityLabel="Follow" disabled={busy} value={entry.follow} onValueChange={value=>void run({kind:"update",id:entry.id,key:"follow",value})}/></View>
   <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:t.spacing.md,minHeight:t.touch.standard}}><Text style={{...t.type.ui,...t.type.body,flex:1,minWidth:0,color:t.foreground}}>Notifications</Text><Switch accessibilityLabel="Notifications" disabled={busy} value={entry.notify} onValueChange={value=>void run({kind:"update",id:entry.id,key:"notify",value})}/></View>
   <Pressable accessibilityRole="button" aria-expanded={expanded===entry.id} accessibilityState={{expanded:expanded===entry.id}} onPress={()=>setExpanded(current=>current===entry.id?null:entry.id)} style={{minHeight:44,flexDirection:"row",gap:9,alignItems:"center",borderTopWidth:1,borderTopColor:t.border}}><Text style={{flex:1,minWidth:0,color:t.accentText,fontWeight:"700"}}>Alert preferences</Text><Ionicons accessible={false} name={expanded===entry.id?"chevron-up":"chevron-down"} size={17} color={t.accentText}/></Pressable>
   {expanded===entry.id?<View style={{gap:t.spacing.sm}}>
   {alertKeys.filter(key=>(entry.supportedAlerts??["alert_reviews","alert_ratings","alert_updates"]).includes(key)).map(key=><View key={key} style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:t.spacing.md,minHeight:t.touch.standard}}><Text style={{...t.type.ui,...t.type.body,flex:1,minWidth:0,color:t.foreground}}>{labels[key]}</Text><Switch accessibilityLabel={labels[key]} disabled={busy||!entry.follow} value={entry.alerts[key]} onValueChange={value=>void run({kind:"update",id:entry.id,key,value})}/></View>)}
   {entry.targetType==="team"&&entry.supportedAlerts?.includes("alert_roster_spots")&&typeof entry.muted==="boolean"?<View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:t.spacing.md,minHeight:t.touch.standard}}><Text style={{...t.type.ui,...t.type.body,flex:1,minWidth:0,color:t.foreground}}>Pause advanced alerts</Text><Switch accessibilityLabel="Pause advanced alerts" disabled={busy||!entry.follow} value={entry.muted} onValueChange={value=>void run({kind:"update",id:entry.id,key:"muted",value})}/></View>:null}
   {!entry.supportedAlerts?.includes("alert_roster_spots")?<Text style={{color:t.muted,...t.type.metadata}}>Advanced alerts are unavailable. Existing preferences are preserved.</Text>:null}
   </View>:null}
   <Button secondary disabled={busy} onPress={()=>Alert.alert("Remove from watchlist?","This removes the saved entry and its alert preferences.",[{text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:()=>void run({kind:"remove",id:entry.id})}])}>Remove</Button>
  </GlassCard>)}
 </ScrollView>;
}
