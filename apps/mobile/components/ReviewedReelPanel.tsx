import {useEffect,useRef,useState} from "react";
import {Text,View,Switch} from "react-native";
import {Button} from "../src/primitives";
import {supabase} from "../src/lib/supabase";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useEntryTheme} from "../src/theme";
import {requestReviewedReels,allowedReelReview,type ReviewedReelRow,type ReelReviewAction,type ReviewMarks} from "../src/native/reviewedReels";
const enabled=process.env.EXPO_PUBLIC_HOOPCHECK_REEL_REVIEW_ENABLED==="true";
export function ReviewedReelPanel({uid}:{uid:string}){
 const active=useActiveScreen(),{account}=useNativeAccount();
 return enabled&&active&&account?.user.id===uid?<Panel key={uid} uid={uid}/>:null;
}
function Panel({uid}:{uid:string}){
 const t=useEntryTheme(),[rows,setRows]=useState<ReviewedReelRow[]|null>(null),[marks,setMarks]=useState<Record<string,ReviewMarks>>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const alive=useRef(false),pending=useRef<AbortController|null>(null);
 useEffect(()=>{
  alive.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   pending.current?.abort();pending.current=null;setRows(null);setMarks({});setBusy(false);setMessage("Session changed. Refresh review access.");
  });
  return()=>{alive.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 },[]);
 async function run(action:ReelReviewAction,row?:ReviewedReelRow){
  const checks=row?marks[row.post_id]:undefined;
  if(!alive.current||pending.current||!allowedReelReview(action,row,checks))return;
  const controller=new AbortController();pending.current=controller;setBusy(true);setRows(null);setMessage("");setMarks({});
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const result=await requestReviewedReels(supabase,uid,action,controller.signal,enabled,row,checks);
   if(!alive.current||pending.current!==controller||controller.signal.aborted)return;
   setRows(result);setMessage(action==="queue"?"":"Decision confirmed. Publication and playback remain separately gated.");
  }catch{if(alive.current&&pending.current===controller)setMessage("Review not confirmed. Refresh before retrying.");}
  finally{clearTimeout(timer);if(alive.current&&pending.current===controller){pending.current=null;setBusy(false);}}
 }
 return <View style={{gap:12,borderTopWidth:1,borderColor:t.border,paddingVertical:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700",fontSize:19}}>HoopReels human review</Text>
  <Text style={{color:t.muted}}>In the independently authorized Mux dashboard, inspect the exact asset, complete video and audio, and media rights. Automated moderation alone is not approval. Revocation stops new catalog access; previously issued tokens may last until expiry.</Text>
  <Button secondary disabled={busy} onPress={()=>void run("queue")}>{busy?"Checking…":"Refresh review queue"}</Button>
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
  {rows?.length===0?<Text style={{color:t.muted}}>No matching review records.</Text>:null}
  {rows?.map(row=><View key={row.post_id} style={{gap:8,paddingVertical:12,borderBottomWidth:1,borderColor:t.border}}>
   <Text selectable style={{color:t.foreground}}>Post: {row.post_id}</Text><Text selectable style={{color:t.foreground}}>Asset: {row.asset_id}</Text><Text selectable style={{color:t.muted}}>Source digest: {row.source_sha256}</Text><Text style={{color:t.foreground}}>{row.revoked?"revoked":row.decision}</Text>
   {row.decision==="pending"?<>
    {(["visual","audio","rights"] as const).map(field=>{const label=field==="visual"?"Complete visual review passed":field==="audio"?"Complete audio review passed, or no audio":"Rights and exact source match confirmed";return <View key={field} style={{flexDirection:"row",alignItems:"center",gap:8,minHeight:48}}><Text style={{color:t.foreground,flex:1}}>{label}</Text><Switch accessibilityLabel={label} disabled={busy} value={marks[row.post_id]?.[field]===true} onValueChange={value=>setMarks(s=>({...s,[row.post_id]:{...s[row.post_id],[field]:value}}))}/></View>;})}
    <Button disabled={busy||!allowedReelReview("approve",row,marks[row.post_id])} onPress={()=>void run("approve",row)}>Approve for held publication</Button>
    <Button secondary disabled={busy} onPress={()=>void run("reject",row)}>Reject</Button>
   </>:row.decision==="approved"&&!row.revoked?<Button secondary disabled={busy} onPress={()=>void run("revoke",row)}>Revoke approval</Button>:null}
  </View>)}
 </View>;
}
