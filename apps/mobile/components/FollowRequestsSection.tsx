import {useCallback,useRef,useState} from "react";
import {Alert,AppState,View} from "react-native";
import {useFocusEffect} from "expo-router";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {useNetwork} from "../src/native/network";
import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy";
import {readFollowRequests,changeFollowRelationship,type FollowRequestPage,type FollowAction} from "../src/native/followPrivacyClient";
import {publishFollowRequestBadge} from "../src/native/NativeAlertsBadge";
export function FollowRequestsSection({owner,refresh}:{owner:string;refresh:number}){
 const theme=useEntryTheme(),{language}=useNativeLanguage(),{offline}=useNetwork();
 const t=(key:Parameters<typeof followPrivacyText>[1])=>followPrivacyText(language,key);
 const [page,setPage]=useState<FollowRequestPage|null>(null),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const currentPage=useRef<FollowRequestPage|null>(null),active=useRef(0),lock=useRef(false);
 const replace=useCallback((value:FollowRequestPage)=>{
  currentPage.current=value;setPage(value);
  if(value.status==="ok"&&value.pending_count!==null)publishFollowRequestBadge(owner,value.pending_count);
 },[owner]);
 useFocusEffect(useCallback(()=>{
  // A manual pull or retry starts a new bounded first page.
  void refresh;void reload;
  const generation=++active.current,controller=new AbortController();
  currentPage.current=null;setPage(null);
  let reading=false;
  async function load(){
   if(offline||reading||lock.current||AppState.currentState!=="active")return;
   reading=true;
   try{const result=await readFollowRequests(owner,20,null,controller.signal);if(active.current===generation&&!lock.current)replace(result);}
   finally{reading=false;}
  }
  void load();const poll=setInterval(()=>{if(!currentPage.current?.has_more)void load();},30000);
  const sub=AppState.addEventListener("change",state=>{if(state==="active")void load();});
  return()=>{active.current++;controller.abort();clearInterval(poll);sub.remove();};
 },[owner,offline,refresh,reload,replace]));
 async function more(){
  const base=currentPage.current,last=base?.rows.at(-1),generation=active.current;
  if(offline||lock.current||!base?.has_more||!last)return;
  lock.current=true;setBusy(true);
  try{
   const next=await readFollowRequests(owner,20,last);
   if(generation!==active.current)return;
   if(next.status!=="ok"||next.pending_count!==base.pending_count||next.rows.some(r=>base.rows.some(b=>b.requester_id===r.requester_id))){const refreshed=await readFollowRequests(owner);if(generation===active.current)replace(refreshed);return;}
   replace({...next,rows:[...base.rows,...next.rows]});
  }finally{lock.current=false;setBusy(false);}
 }
 async function act(target:string|null,action:FollowAction,generation:number){
  if(lock.current||offline||generation!==active.current)return;
  lock.current=true;setBusy(true);
  try{
   const receipt=await changeFollowRelationship(owner,target,action);
   if(generation!==active.current)return;
   if(receipt.status==="ok"&&receipt.pending_count!==null)publishFollowRequestBadge(owner,receipt.pending_count);
   const result=await readFollowRequests(owner);
   if(generation===active.current)replace(result);
  }finally{lock.current=false;setBusy(false);}
 }
 if(page?.status==="held")return null;
 const count=page?.status==="ok"?page.pending_count:null;
 return <View style={{gap:9,padding:10,borderWidth:1,borderColor:theme.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:theme.foreground,fontWeight:"800",fontSize:17}}>{t("followRequests")}{count===null?"":` · ${count.toLocaleString(language)}`}</Text>
  {page?.status!=="ok"?<><Text style={{color:theme.muted}}>{offline||page?t("unavailable"):t("loading")}</Text>{!offline&&page?<Button secondary onPress={()=>setReload(n=>n+1)}>{t("retry")}</Button>:null}</>:<>
   {!page.rows.length?<Text style={{color:theme.muted}}>{t("none")}</Text>:null}
   {count!==null&&count>0?<Button secondary disabled={busy||offline} onPress={()=>{const generation=active.current;Alert.alert(t("approveAll"),t("approveAllWarning"),[{text:t("cancel"),style:"cancel"},{text:t("confirm"),onPress:()=>void act(null,"approve_all",generation)}]);}}>{t("approveAll")}</Button>:null}
   {page.rows.map(row=><View key={row.requester_id} style={{gap:6,padding:8,backgroundColor:theme.surface,borderRadius:10}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{row.display_name||t("member")}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button disabled={busy||offline} onPress={()=>void act(row.requester_id,"approve",active.current)}>{t("approve")}</Button><Button secondary disabled={busy||offline} onPress={()=>void act(row.requester_id,"decline",active.current)}>{t("decline")}</Button></View></View>)}
   {page.has_more?<Button secondary disabled={busy||offline} onPress={()=>void more()}>{t("loadMore")}</Button>:null}
  </>}
 </View>;
}
