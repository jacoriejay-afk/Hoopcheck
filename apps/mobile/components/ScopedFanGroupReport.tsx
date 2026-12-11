import {Text,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useEffect,useRef,useState} from "react";
import type {GroupMembership} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {scopedMembershipAuthTransition} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedReport,reportReasons,type ReportReason} from "../../../lib/team-hq/scoped-group-report.mjs";
const reportEnabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_REPORT_ACCEPTED==="true";
const labels:Record<ReportReason,string>={spam:"Spam",harassment:"Harassment",unsafe_content:"Unsafe content",other:"Other"};
export default function ScopedFanGroupReport({membership,postId,commentId,authorId}:{membership:GroupMembership;postId:string;commentId?:string;authorId:string}){
 const theme=useEntryTheme();const [open,setOpen]=useState(false),[reason,setReason]=useState<ReportReason|null>(null),[attempted,setAttempted]=useState(false),[busy,setBusy]=useState(false),[recorded,setRecorded]=useState(false),[error,setError]=useState(false);
 const pending=useRef<AbortController|null>(null),owner=useRef(membership.userId),active=useRef(true);
 useEffect(()=>{if(!reportEnabled)return;active.current=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!active.current)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){pending.current?.abort();pending.current=null;setOpen(false);setReason(null);setAttempted(false);setBusy(false);setRecorded(false);setError(false);}});return()=>{active.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};},[]);
 async function submit(){
  if(!reportEnabled||!active.current||!membership.member||owner.current!==membership.userId||authorId.toLowerCase()===membership.userId.toLowerCase()||!reason||pending.current||recorded)return;
  const c=new AbortController();pending.current=c;setBusy(true);setAttempted(true);setError(false);
  try{await requestScopedReport({enabled:reportEnabled,membership,postId,commentId,reason,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
   if(pending.current===c&&!c.signal.aborted){setRecorded(true);setOpen(false);}
  }catch{if(pending.current===c&&!c.signal.aborted)setError(true);}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!reportEnabled||!membership.member||authorId.toLowerCase()===membership.userId.toLowerCase())return null;
 return <View style={{gap:theme.spacing.sm}}>{recorded?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Report recorded for review.</Text>:!open?<Button secondary onPress={()=>setOpen(true)}>Report {commentId?"comment":"post"}</Button>:<View style={{gap:theme.spacing.sm}}><Text style={{color:theme.foreground}}>Choose a reason</Text>{reportReasons.map(value=><Button key={value} secondary disabled={busy||attempted} onPress={()=>setReason(value)}>{reason===value?"Selected: ":""}{labels[value]}</Button>)}<Button disabled={busy||!reason} onPress={()=>void submit()}>{busy?"Sending…":attempted?"Retry report":"Submit report"}</Button>{!attempted&&<Button secondary onPress={()=>{setOpen(false);setReason(null);}}>Cancel</Button>}{error&&<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Report could not be confirmed. Retry the same reason.</Text>}</View>}</View>;
}
