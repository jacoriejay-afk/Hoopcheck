"use client";
import {supabase} from "../lib/supabase";
import {useEffect,useRef,useState} from "react";
import {scopedMembershipAuthTransition,type GroupScope} from "../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedReportReview,type ReportQueue,type ReportOperation,type ReportRow} from "../lib/team-hq/scoped-group-report-review.mjs";
const enabled=process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_REVIEW_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_REPORT_REVIEW_ACCEPTED==="true";
const removalEnabled=enabled&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_REMOVAL_ACCEPTED==="true";
export default function ScopedFanGroupReportReview(scope:GroupScope & {userId:string}){
 return <ReportPanel key={scope.directory+":"+scope.clubId+":"+scope.userId} {...scope}/>;
}
function ReportPanel({directory,clubId,userId}:GroupScope & {userId:string}){
 const [queue,setQueue]=useState<ReportQueue|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[confirm,setConfirm]=useState<ReportRow|null>(null);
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
 return <section aria-label="Reported content"><h3>Reported content</h3><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"queue",mode:"pending"})}>Load pending reports</button><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"queue",mode:"escalated"})}>Load escalated reports</button><p role="status">{busy?"Checking…":message||(queue?.reports.length===0?"No reports in this queue.":"")}</p>{queue?.reports.map(row=><article key={row.kind+":"+row.reportId}><p>{row.kind} · {row.reason}</p><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.body}</p>{queue.mode==="pending"?<><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"decide",groupId:queue.groupId,row,decision:"dismissed"})}>Dismiss report</button><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"decide",groupId:queue.groupId,row,decision:"escalated_for_removal"})}>Escalate for removal</button></>:removalEnabled&&(confirm===row?<><p>Hide this content from group history?</p><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"remove",groupId:queue.groupId,row})}>Confirm removal</button><button type="button" className="btn" disabled={busy} onClick={()=>setConfirm(null)}>Cancel</button></>:<button type="button" className="btn" disabled={busy} onClick={()=>setConfirm(row)}>Remove content</button>)}</article>)}</section>;
}
