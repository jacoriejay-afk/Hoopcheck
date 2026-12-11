import {Text,View} from "react-native";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useEffect,useRef,useState} from "react";
import {scopedMembershipAuthTransition,type GroupScope} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedReportReview,type ReportQueue,type ReportOperation,type ReportRow} from "../../../lib/team-hq/scoped-group-report-review.mjs";
const enabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_REVIEW_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_REPORT_REVIEW_ACCEPTED==="true";
const removalEnabled=enabled&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_REMOVAL_ACCEPTED==="true";
export default function ScopedFanGroupReportReview(scope:GroupScope & {userId:string}){
 return <ReportPanel key={scope.directory+":"+scope.clubId+":"+scope.userId} {...scope}/>;
}
function ReportPanel({directory,clubId,userId}:GroupScope & {userId:string}){
 const theme=useEntryTheme();const [queue,setQueue]=useState<ReportQueue|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[confirm,setConfirm]=useState<ReportRow|null>(null);
 const pending=useRef<AbortController|null>(null),owner=useRef(userId),active=useRef(true);
 useEffect(()=>{if(!enabled)return;active.current=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!active.current)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){pending.current?.abort();pending.current=null;setQueue(null);setConfirm(null);setBusy(false);setMessage("");}});return()=>{active.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};},[]);
 async function run(operation:ReportOperation){
  if(!enabled||!active.current||owner.current!==userId||pending.current||(operation.action==="remove"&&!removalEnabled))return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");setConfirm(null);
  const input={enabled,scope:{directory,clubId},userId,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name:"fan_group_scoped_report_queue_for_club"|"fan_group_scoped_report_decide"|"fan_group_scoped_remove_reported",args:Record<string,string|number>,token:string,signal:AbortSignal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)};
  try{if(operation.action==="queue"){const result=await requestScopedReportReview({...input,operation});if(pending.current===c&&!c.signal.aborted)setQueue(result);}
   else{await requestScopedReportReview({...input,operation});if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage(operation.action==="remove"?"Removal recorded. Refresh group history to confirm.":operation.decision==="dismissed"?"Report dismissed.":"Escalated for removal. Content has not been removed.");}}
  }catch{if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage("Action could not be confirmed. Reload the queue.");}}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!enabled)return null;
 return <GlassCard><View style={{gap:theme.spacing.sm}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Reported content</Text><Button secondary disabled={busy} onPress={()=>void run({action:"queue",mode:"pending"})}>Load pending reports</Button><Button secondary disabled={busy} onPress={()=>void run({action:"queue",mode:"escalated"})}>Load escalated reports</Button><Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{busy?"Checking…":message||(queue?.reports.length===0?"No reports in this queue.":"")}</Text>{queue?.reports.map(row=><View key={row.kind+":"+row.reportId} style={{gap:theme.spacing.sm}}><Text style={{color:theme.muted}}>{row.kind} · {row.reason}</Text><Text style={{color:theme.foreground}}>{row.body}</Text>{queue.mode==="pending"?<><Button secondary disabled={busy} onPress={()=>void run({action:"decide",groupId:queue.groupId,row,decision:"dismissed"})}>Dismiss report</Button><Button secondary disabled={busy} onPress={()=>void run({action:"decide",groupId:queue.groupId,row,decision:"escalated_for_removal"})}>Escalate for removal</Button></>:removalEnabled&&(confirm===row?<><Text style={{color:theme.foreground}}>Hide this content from group history?</Text><Button secondary disabled={busy} onPress={()=>void run({action:"remove",groupId:queue.groupId,row})}>Confirm removal</Button><Button secondary disabled={busy} onPress={()=>setConfirm(null)}>Cancel</Button></>:<Button secondary disabled={busy} onPress={()=>setConfirm(row)}>Remove content</Button>)}</View>)}</View></GlassCard>;
}
