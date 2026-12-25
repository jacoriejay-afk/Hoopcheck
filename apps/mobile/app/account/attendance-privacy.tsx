import { guardNativeExternalAction } from "../../src/native/reviewRawEffects";
import { arenaApiEndpoint } from "../../src/native/arenaApiEndpoint";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
import {useEffect,useRef,useState} from "react";
import { ScrollView, Share, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {Stack,useRouter} from "expo-router";
import {Button} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {awaitAbortable} from "../../src/native/awaitAbortable";
import {parseArenaExport,parseArenaDeleted,arenaExportText,type ArenaPrivacyAction,type ArenaExportPage} from "../../src/native/arenaPrivacy";
const enabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true";
type State={owner:string;page:ArenaExportPage|null;confirm:boolean;selected:string|null;message:string};
const empty=(owner:string):State=>({owner,page:null,confirm:false,selected:null,message:""});
export default function AttendancePrivacy(){
 const t=useEntryTheme(),router=useRouter(),{account}=useNativeAccount(),active=useActiveScreen(),owner=account?.user.id??"";
 const allowed=enabled&&active&&!!owner;
 const [state,setState]=useState<State>(()=>empty(owner)),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null),generation=useRef(0);
 const value=state.owner===owner?state:empty(owner);
 useEffect(()=>{
  const reset=()=>{generation.current++;pending.current?.abort();pending.current=null;setState(empty(owner));setBusy(false);};
  reset();const {data}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION")reset();});
  return()=>{generation.current++;pending.current?.abort();pending.current=null;data.subscription.unsubscribe();};
 },[owner,allowed]);
 async function run(action:ArenaPrivacyAction|"share"){
  if(!allowed||pending.current)return;
  if(action!=="share"&&((action.action==="delete_one"&&(value.selected!==action.gameId||!value.page?.records.some(record=>record.gameId===action.gameId)))||(action.action==="delete_all"&&!value.confirm)))return;
  const controller=new AbortController(),signal=controller.signal,epoch=generation.current,timer=setTimeout(()=>controller.abort(),15000);
  pending.current=controller;setBusy(true);setState(old=>({...old,selected:null,confirm:false,message:""}));
  const current=()=>generation.current===epoch&&pending.current===controller;
  try{
   const initial=await awaitAbortable(()=>supabase.auth.getSession(),signal,"Unavailable"),token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||!current()||signal.aborted)throw Error("Session changed");
   const assertCurrent=async()=>{const next=await awaitAbortable(()=>supabase.auth.getSession(),signal,"Unavailable");if(next.error||next.data.session?.user.id!==owner||next.data.session?.access_token!==token||!current()||signal.aborted)throw Error("Session changed");};
   if(action==="share"){const page=value.page;if(!page)throw Error("No page");await assertCurrent();await guardNativeExternalAction(()=>Share.share({message:arenaExportText(page),title:"My private attendance export"}));return;}
   const endpoint=arenaApiEndpoint("arena-self-privacy");
   const response=await awaitAbortable(()=>firstPartyJsonFetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(action),signal,cache:"no-store",redirect:"error"}),signal,"Unavailable");
   if(!response.ok||response.redirected||response.url!==endpoint)throw Error("Unavailable");
   const result=await awaitAbortable(()=>response.json(),signal,"Unavailable");
   await assertCurrent();
   if(action.action==="export"){setState({...empty(owner),page:parseArenaExport(result,action.after),message:"Export page ready. Save or share every page to your chosen destination."});}
   else{const count=parseArenaDeleted(result,action.action==="delete_one");setState({...empty(owner),message:count+" self-reported attendance records removed. Verified attendance and public posts are unchanged."});}
  }catch{if(current())setState({...empty(owner),message:"Action could not be confirmed. Reload your export before retrying."});}
  finally{clearTimeout(timer);if(current()){pending.current=null;setBusy(false);}}
 }
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12}}>
  <Stack.Screen options={{title:"Attendance privacy"}}/>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:24,fontWeight:"800"}}>Attendance privacy</Text>
  <Text style={{color:t.muted}}>Export or remove your own self-reported attendance. No paid membership required. Verified records and existing HoopFeed posts are separate.</Text>
  {allowed?<><Button secondary disabled={busy} onPress={()=>void run({action:"export"})}>Load first export page</Button>
   {value.page&&<View style={{gap:8}}><Text style={{color:t.foreground}}>{value.page.records.length} records · {value.page.hasMore?"More pages available":"Last page"}</Text>
   <Text style={{color:t.muted}}>This contains private information. Choose a destination you trust.</Text>
   <Button secondary disabled={busy} onPress={()=>void run("share")}>Open share sheet for this JSON page</Button>
   <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Remove individual records</Text>
   <Text style={{color:t.muted}}>Choose a record by its game ID and recorded time. Published HoopFeed posts are separate.</Text>
   {value.page.records.length?value.page.records.map(record=><View key={record.gameId} style={{padding:12,borderWidth:1,borderColor:t.border,borderRadius:12,gap:6}}>
    <Text style={{color:t.foreground}}>{new Date(record.recordedAt).toLocaleString()} · Self-reported / unverified</Text><Text style={{color:t.muted}}>Game ID: {record.gameId}</Text>
    {value.selected===record.gameId?<><Text style={{color:t.foreground}}>Remove this one private attendance record?</Text><Button disabled={busy} onPress={()=>void run({action:"delete_one",gameId:record.gameId,confirm:true})}>Confirm removal</Button><Button secondary disabled={busy} onPress={()=>setState(old=>({...old,selected:null}))}>Cancel</Button></>:<Button secondary disabled={busy} onPress={()=>setState(old=>({...old,selected:record.gameId,confirm:false}))}>Select for removal</Button>}
   </View>):<Text style={{color:t.muted}}>No records on this page.</Text>}

   {value.page.nextCursor&&<Button secondary disabled={busy} onPress={()=>void run({action:"export",after:value.page!.nextCursor!})}>Next page</Button>}</View>}
   <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Remove all self-reported attendance</Text>
   <Text style={{color:t.muted}}>Public posts, verified attendance and short-lived abuse counters remain separate.</Text>
   <Button secondary disabled={busy} onPress={()=>setState(old=>({...old,confirm:!value.confirm,selected:null}))}>{value.confirm?"Removal confirmed — tap to revoke":"I understand and want to remove my history"}</Button>
   <Button disabled={busy||!value.confirm} onPress={()=>void run({action:"delete_all",confirm:true})}>Remove my history</Button></>:<Text style={{color:t.muted}}>Attendance privacy is unavailable.</Text>}
  {value.message&&<Text accessibilityRole="alert" style={{color:t.foreground}}>{value.message}</Text>}
  <Button secondary onPress={()=>router.push("/account/privacy-center")}>Other privacy requests</Button>
 </ScrollView>;
}
