import { countLabel } from "../src/native/countCopy.ts";
import {useCallback,useEffect,useRef,useState} from "react";
import {Share,View} from "react-native";
import {AppText as Text} from "./AppText";
import {awaitAbortable} from "../src/native/awaitAbortable";
import {useEntryTheme} from "../src/theme";
import {Button,GlassCard} from "../src/primitives";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {canEnterNativeReels,readNativeReelCatalog} from "../src/native/nativeReelCatalog";
import {readFeedChecks} from "../src/native/feedClient";
import {studioPublishedReels,type StudioPublishedReel} from "../src/native/studioPublishedReels";
import {reelSharePath} from "../../../lib/hoopreels/share-link";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Shelf={owner:string;configured:boolean;rows:StudioPublishedReel[]};

/** Owner shelf for currently playable catalog entries, not an approval queue. */
export function CreatorPublishedReels({owner,active,offline,canRead}:{owner:string;active:boolean;offline:boolean;canRead:boolean}){
 const t=useEntryTheme();
 const [shelf,setShelf]=useState<Shelf|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null);
 const allowed=active&&!offline&&canEnterNativeReels(canRead);
 useEffect(()=>{
  setShelf(null);setNotice("");setBusy(false);
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   pending.current?.abort();pending.current=null;setShelf(null);setNotice("");setBusy(false);
  });
  return ()=>{subscription.unsubscribe();pending.current?.abort();pending.current=null;};
 },[owner,allowed]);
 const action=useCallback(async(postId?:string)=>{
  if(!allowed||pending.current)return;
  const controller=new AbortController();
  pending.current=controller;setBusy(true);setNotice("");
  const current=()=>pending.current===controller&&!controller.signal.aborted;
  const deadline=setTimeout(()=>controller.abort(),15000);
  try{
   const boundSession=()=>awaitAbortable(()=>supabase.auth.getSession(),controller.signal,"Published Reels unavailable.");
   const initial=await boundSession();
   const token=initial.data.session?.access_token;
   if(initial.error||!current()||initial.data.session?.user.id!==owner||!token)throw Error("Session changed");
   const catalog=await readNativeReelCatalog(supabase,origin,owner,controller.signal,current,firstPartyJsonFetch,undefined,postId??null);
   const own=studioPublishedReels(catalog,owner);
   if(postId){
    const path=own.length===1&&own[0].id===postId?reelSharePath(postId):null;
    if(!path)throw Error("Not available");
    const latest=await boundSession();
    if(!current()||latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token)return;
    await Share.share({message:"https://hoopcheck.online"+path});
    return;
   }
   const checks=own.length?await readFeedChecks(supabase,own.map(row=>row.id),owner,controller.signal).catch(()=>[]):[];
   const latest=await boundSession();
   if(latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token)throw Error("Session changed");
   if(!current())return;
   setShelf({owner,configured:catalog.configured,rows:studioPublishedReels(catalog,owner,checks)});
  }catch{if(pending.current===controller){
   setShelf(null);setNotice(postId?"This Reel is not available to share right now.":"Could not confirm your published Reels. Try again.");
  }}finally{
   clearTimeout(deadline);
   if(pending.current===controller){pending.current=null;setBusy(false);}
  }
 },[owner,allowed]);
 if(!allowed)return null;
 const visible=shelf?.owner===owner?shelf:null;
 return <GlassCard style={{gap:t.spacing.sm}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Published Reels</Text>
  <Text style={{color:t.muted}}>Your available Reels in the current catalog, newest first.</Text>
  <Button secondary disabled={busy} onPress={()=>void action()}>{busy?"Checking…":visible?"Refresh published Reels":"Load published Reels"}</Button>
  {notice?<Text accessibilityRole="alert" style={{color:t.foreground}}>{notice}</Text>:null}
  {visible&&!visible.configured?<Text style={{color:t.muted}}>The Reel catalog is not available for this account right now.</Text>:null}
  {visible?.configured&&!visible.rows.length?<Text style={{color:t.muted}}>No published Reels are available in the current catalog.</Text>:null}
  {visible?.rows.map(row=><View key={row.id} style={{gap:t.spacing.xs}}>
   <Text style={{color:t.foreground}}>{row.caption?.trim()||"Reel"}</Text>
   {row.checks!==null?<Text style={{color:t.muted}}>{row.checks} {countLabel(row.checks,"Check","Checks")}</Text>:null}
   <Button secondary disabled={busy} onPress={()=>void action(row.id)}>Share Reel</Button>
  </View>)}
 </GlassCard>;
}

