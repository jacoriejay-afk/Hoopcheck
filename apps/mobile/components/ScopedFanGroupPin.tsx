import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import type {GroupMembership} from "../../../lib/team-hq/scoped-group-membership.mjs";
import type {GroupHistoryRow} from "../../../lib/team-hq/scoped-group-history.mjs";
import {requestScopedPin} from "../../../lib/team-hq/scoped-group-pin.mjs";
const enabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_PIN_ACCEPTED==="true";
export default function ScopedFanGroupPin({membership,onComments}:{membership:GroupMembership;onComments:(id:string)=>void}){
 const theme=useEntryTheme();const [post,setPost]=useState<GroupHistoryRow|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null);useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function load(){if(!enabled||!membership.member||pending.current)return;const c=new AbortController();pending.current=c;setPost(null);setBusy(true);setMessage("");
 try{const row=await requestScopedPin({enabled,scope:{directory:membership.directory,clubId:membership.clubId},userId:membership.userId,membership,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});if(pending.current===c&&!c.signal.aborted){setPost(row);setMessage(row?"":"No visible pinned post.");}}
 catch{if(pending.current===c&&!c.signal.aborted)setMessage("Pinned post could not be confirmed.");}finally{if(pending.current===c){pending.current=null;setBusy(false);}}}
 if(!enabled||!membership.member)return null;
 return <View style={{gap:theme.spacing.sm}}><Button secondary disabled={busy} onPress={()=>void load()}>Load pinned post</Button><Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{busy?"Checking…":message}</Text>{post&&<View style={{gap:theme.spacing.sm}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Pinned post</Text><Text style={{color:theme.foreground}}>{post.body}</Text><Button secondary onPress={()=>onComments(post.id)}>View pinned post comments</Button></View>}</View>;
}
