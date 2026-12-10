"use client";
import {useEffect,useRef,useState} from "react";
import ScopedFanGroupReview from "./ScopedFanGroupReview";
import ScopedFanGroupHistory from "./ScopedFanGroupHistory";
import ScopedFanGroupInbox from "./ScopedFanGroupInbox";
import {supabase} from "../lib/supabase";
import {requestScopedMembership,scopedMembershipAuthTransition,type GroupScope,type GroupMembership,type MembershipOperation} from "../lib/team-hq/scoped-group-membership.mjs";
export default function ScopedFanGroupMembership(scope:GroupScope){
 return <MembershipPanel key={scope.directory+":"+scope.clubId} {...scope}/>;
}
function MembershipPanel({directory,clubId}:GroupScope){
 const [user,setUser]=useState("");const [snapshot,setSnapshot]=useState<GroupMembership|null>(null);const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null);const owner=useRef("");
 useEffect(()=>{let alive=true;let changed=false;function reset(id:string){pending.current?.abort();pending.current=null;owner.current=id;setUser(id);setSnapshot(null);setBusy(false);setMessage("");}
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{changed=true;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);if(alive&&next.reset)reset(next.owner);});
 void supabase.auth.getSession().then(({data,error})=>{if(alive&&!changed)reset(!error?data.session?.user.id??"":"");}).catch(()=>{if(alive&&!changed)reset("");});
 return()=>{alive=false;pending.current?.abort();pending.current=null;owner.current="";subscription.unsubscribe();};},[directory,clubId]);
 async function run(operation:MembershipOperation){if(!user||owner.current!==user||pending.current)return;const c=new AbortController();pending.current=c;setBusy(true);setMessage("");try{const result=await requestScopedMembership({enabled:process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true",scope:{directory,clubId},userId:user,operation,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});if(!c.signal.aborted&&owner.current===user)setSnapshot(result);}catch{if(!c.signal.aborted&&owner.current===user){setSnapshot(null);setMessage("Group access could not be confirmed. Refresh to retry.");}}finally{if(pending.current===c){pending.current=null;setBusy(false);}}}
 return <section className="hc-team-fan-group-entry"><div><p className="eyebrow">FAN HQ</p><h2>Club fan group</h2><p>{directory==="women"?"Women’s":"Men’s"} club community</p></div>{user?<div className="hc-fan-group-actions"><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"summary"})}>Verify membership</button>{snapshot&&<button type="button" className="btn" disabled={busy} onClick={()=>{if(!snapshot.member||window.confirm("Leave this group?"))void run({action:snapshot.member?"leave":"join",groupId:snapshot.groupId});}}>{snapshot.member?"Leave group":"Join group"}</button>}</div>:<p>Sign in as a fan to manage membership.</p>}{snapshot?.member&&!busy&&<ScopedFanGroupInbox key={snapshot.userId+":"+snapshot.directory+":"+snapshot.clubId+":"+snapshot.groupId} membership={snapshot}/> }{snapshot?.member&&!busy&&<ScopedFanGroupHistory key={snapshot.userId+":"+snapshot.directory+":"+snapshot.clubId+":"+snapshot.groupId} membership={snapshot}/>}{user&&<ScopedFanGroupReview key={user+":"+directory+":"+clubId} directory={directory} clubId={clubId} userId={user}/>} {message&&<p role="status">{message}</p>}</section>;
}
