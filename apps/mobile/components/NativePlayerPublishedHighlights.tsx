import {useEffect,useState} from "react";
import {useRouter} from "expo-router";
import {supabase} from "../src/lib/supabase";
import {Button,GlassCard} from "../src/primitives";
import {AppText as Text} from "./AppText";
import {useEntryTheme} from "../src/theme";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {nativeCuratedReelsEnabled} from "../src/native/nativeReelCatalog";
import {readPlayerHighlights,type PlayerHighlight} from "../../../lib/hoopreels/player-highlights";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";

export function NativePlayerPublishedHighlights({owner,playerId}:{owner:string;playerId:string}){
 const [rows,setRows]=useState<PlayerHighlight[]>([]),router=useRouter(),theme=useEntryTheme();
 const [status,setStatus]=useState<"loading"|"ready"|"unavailable">("loading");
 useEffect(()=>{
  if(!nativeCuratedReelsEnabled)return;
  const c=new AbortController(),timer=setTimeout(()=>{c.abort();setStatus("unavailable");},15000);
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event!=="INITIAL_SESSION"){clearTimeout(timer);c.abort();setRows([]);setStatus("unavailable");}
  });
  void readPlayerHighlights({client:supabase,origin,owner,player:playerId,signal:c.signal,fetcher:firstPartyJsonFetch}).then(
    data=>{if(!c.signal.aborted){setRows(data);setStatus("ready");}},()=>{if(!c.signal.aborted)setStatus("unavailable");}).finally(()=>clearTimeout(timer));
  return ()=>{clearTimeout(timer);c.abort();subscription.unsubscribe();};
 },[owner,playerId]);
 if(!nativeCuratedReelsEnabled)return null;
 return <GlassCard>
  <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Published Reels</Text>
  {rows.length===0?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{status==="loading"?"Checking published Reels…":status==="ready"?"No published Reels are available to your account.":"Could not check published Reels. Pull to refresh."}</Text>:null}
  {rows.map((row,index)=><Button secondary key={row.id} onPress={()=>{if(status==="ready")router.push({pathname:"/reels",params:{post:row.id}});}}>{row.caption||"Watch highlight "+(index+1)}</Button>)}
 </GlassCard>;
}
