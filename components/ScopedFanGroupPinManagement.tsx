"use client";
import {supabase} from "../lib/supabase";
import {useEffect,useRef,useState} from "react";
import {scopedMembershipAuthTransition,type GroupScope} from "../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedPinManagement,type PinManagementQueue,type PinManagementOperation} from "../lib/team-hq/scoped-group-pin.mjs";
const enabled=process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_REVIEW_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_PIN_ACCEPTED==="true";
export default function ScopedFanGroupPinManagement(props:GroupScope & {userId:string}){return <Panel key={props.directory+":"+props.clubId+":"+props.userId} {...props}/>;}
function Panel({directory,clubId,userId}:GroupScope & {userId:string}){
 const [queue,setQueue]=useState<PinManagementQueue|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[confirmation,setConfirmation]=useState<Exclude<PinManagementOperation,{action:"queue"}>|null>(null);
 const pending=useRef<AbortController|null>(null),owner=useRef(userId),active=useRef(true);
 useEffect(()=>{if(!enabled)return;active.current=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!active.current)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){pending.current?.abort();pending.current=null;setQueue(null);setConfirmation(null);setBusy(false);setMessage("");}});return()=>{active.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};},[]);
 async function run(operation:PinManagementOperation){
  if(!enabled||!active.current||owner.current!==userId||pending.current)return;
  const c=new AbortController();pending.current=c;setBusy(true);setConfirmation(null);setMessage("");
  const input={enabled,scope:{directory,clubId},userId,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name:"fan_group_scoped_pin_queue"|"fan_group_scoped_change_pin",args:Record<string,string|null>,token:string,signal:AbortSignal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)};
  try{if(operation.action==="queue"){const result=await requestScopedPinManagement({...input,operation});if(pending.current===c&&!c.signal.aborted)setQueue(result);}
  else{await requestScopedPinManagement({...input,operation});if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage("Pin change recorded. Reload to confirm current pin.");}}}
  catch{if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage("Pin action could not be confirmed. Reload before retrying.");}}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!enabled)return null;
 return <section aria-label="Manage pinned post"><h3>Manage pinned post</h3><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"queue",cursor:null})}>Load published posts</button>{queue?.posts.length===20&&<button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"queue",cursor:{id:queue.posts[19].id,createdAt:queue.posts[19].createdAt}})}>Next page</button>}{queue?.pinnedPostId&&<button type="button" className="btn" disabled={busy} onClick={()=>setConfirmation({action:"unpin",groupId:queue.groupId,postId:queue.pinnedPostId!,pinVersion:queue.pinVersion})}>Clear current pin</button>}{queue?.posts.map(row=><article key={row.id}><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.body}</p><button type="button" className="btn" disabled={busy} onClick={()=>setConfirmation({action:queue.pinnedPostId===row.id?"unpin":"pin",groupId:queue.groupId,postId:row.id,pinVersion:queue.pinVersion})}>{queue.pinnedPostId===row.id?"Unpin post":"Pin post"}</button></article>)}{confirmation&&<><p>Confirm this pin change?</p><button type="button" className="btn" disabled={busy} onClick={()=>void run(confirmation)}>Confirm change</button><button type="button" className="btn" disabled={busy} onClick={()=>setConfirmation(null)}>Cancel</button></>}<p role="status">{busy?"Checking…":message||(queue?.posts.length===0?"No posts on this page.":"")}</p></section>;
}
