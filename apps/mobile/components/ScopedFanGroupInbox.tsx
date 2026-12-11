import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {scopedMembershipAuthTransition,type GroupMembership} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedInbox,type InboxEvent,type InboxOperation} from "../../../lib/team-hq/scoped-group-inbox.mjs";
const enabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_INBOX_ACCEPTED==="true";
const labels={approved_for_publication:"Submission approved for publication",rejected:"Submission not approved",publication_recorded:"Publication recorded",removed:"Content removed",reply:"New reply to your post"};
export default function ScopedFanGroupInbox({membership}:{membership:GroupMembership}){
 const theme=useEntryTheme();const [events,setEvents]=useState<InboxEvent[]|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),owner=useRef(membership.userId);
 useEffect(()=>{if(!enabled)return;let mounted=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!mounted)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){pending.current?.abort();pending.current=null;setEvents(null);setBusy(false);setMessage("");}});return()=>{mounted=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};},[]);
 async function run(operation:InboxOperation){if(!enabled||owner.current!==membership.userId||pending.current)return;const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
 const input={enabled,membership,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name:"fan_group_scoped_inbox"|"fan_group_scoped_mark_inbox_read",args:Record<string,string|number>,token:string,signal:AbortSignal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)};
 try{if(operation.action==="list"){const value=await requestScopedInbox({...input,operation});if(pending.current===c&&!c.signal.aborted)setEvents(value.events);}else{const value=await requestScopedInbox({...input,operation});if(pending.current===c&&!c.signal.aborted)setEvents(old=>old?.map(e=>e.submissionId.toLowerCase()===value.submissionId.toLowerCase()&&e.kind===value.kind?{...e,read:true}:e)??null);}}
 catch{if(pending.current===c&&!c.signal.aborted){setEvents(null);setMessage("Inbox access could not be confirmed. Refresh to retry.");}}finally{if(pending.current===c){pending.current=null;setBusy(false);}}}
 if(!enabled||!membership.member)return null;

 return <GlassCard><View style={{gap:theme.spacing.sm}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Group notifications</Text><Button secondary disabled={busy} onPress={()=>void run({action:"list"})}>Refresh notifications</Button><Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{busy?"Checking…":message||(events?.length===0?"No group notifications.":"")}</Text>{events?.map(e=><View key={e.submissionId+":"+e.kind} style={{gap:theme.spacing.sm}}><Text style={{color:theme.foreground}}>{labels[e.kind]} — {e.read?"Read":"Unread"}</Text><Text style={{color:theme.muted}}>{new Date(e.createdAt).toLocaleString()}</Text>{!e.read&&<Button secondary disabled={busy} onPress={()=>void run({action:"mark",submissionId:e.submissionId,kind:e.kind})}>Mark as read</Button>}</View>)}</View></GlassCard>;
}
