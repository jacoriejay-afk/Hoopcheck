import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {scopedMembershipAuthTransition,type GroupScope} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedReview,type ReviewQueue,type ReviewDecision} from "../../../lib/team-hq/scoped-group-review.mjs";
const reviewEnabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_REVIEW_ACCEPTED==="true";
export default function ScopedFanGroupReview({directory,clubId,userId}:GroupScope & {userId:string}){
 const theme=useEntryTheme();const [queue,setQueue]=useState<ReviewQueue|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),owner=useRef(userId);
 useEffect(()=>{if(!reviewEnabled)return;let mounted=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!mounted)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){pending.current?.abort();pending.current=null;setQueue(null);setBusy(false);setMessage("");}});return()=>{mounted=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};},[]);
 async function run(action:{action:"queue"}|{action:"decide";groupId:string;submissionId:string;decision:ReviewDecision}){
  if(!reviewEnabled||owner.current!==userId||pending.current)return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  const input={enabled:reviewEnabled,scope:{directory,clubId},userId,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name:"fan_group_scoped_review_queue_for_club"|"fan_group_scoped_review_decide",args:Record<string,string|number>,token:string,signal:AbortSignal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)};
  try{
   if(action.action==="queue"){const value=await requestScopedReview({...input,operation:action});if(pending.current===c&&!c.signal.aborted)setQueue(value);}
   else{await requestScopedReview({...input,operation:action});if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage(action.decision==="rejected"?"Rejected.":"Approved for publication review. Not published.");}}
  }catch{if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage("Review access or decision could not be confirmed. Reload the queue.");}}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!reviewEnabled)return null;

 return <GlassCard><View style={{gap:theme.spacing.sm}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Moderation review</Text><Button secondary disabled={busy} onPress={()=>void run({action:"queue"})}>Verify access and load review queue</Button><Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{busy?"Checking…":message||(queue?.submissions.length===0?"No pending submissions.":"")}</Text>{queue?.submissions.map(row=><View key={row.id} style={{gap:theme.spacing.sm}}><Text style={{color:theme.muted}}>{row.kind==="post"?"Pending post":"Pending comment"}</Text><Text style={{color:theme.foreground}}>{row.body}</Text><Button secondary disabled={busy} onPress={()=>void run({action:"decide",groupId:queue.groupId,submissionId:row.id,decision:"approved_for_publication"})}>Approve for publication review</Button><Button secondary disabled={busy} onPress={()=>void run({action:"decide",groupId:queue.groupId,submissionId:row.id,decision:"rejected"})}>Reject</Button></View>)}</View></GlassCard>;
}
