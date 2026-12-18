"use client";
import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import {groupCreditCommandsAccepted,type FanPostScope} from "../lib/hoopgroups/group-credit-command.mjs";
import {useScopedFanInvitation} from "../lib/team-hq/use-scoped-fan-invitation";

export default function ScopedFanGroupInvitation({owner,view}:{owner:string;view:FanPostScope}){
 const [active,setActive]=useState(false);
 useEffect(()=>{
  const update=()=>setActive(document.visibilityState==="visible");
  update();document.addEventListener("visibilitychange",update);
  return ()=>document.removeEventListener("visibilitychange",update);
 },[]);
 const {status,run}=useScopedFanInvitation(supabase,{owner,view,active,accepted:groupCreditCommandsAccepted});
 if(!groupCreditCommandsAccepted||!active)return null;
 if(status.kind==="pending")return <div aria-label="Fan Group collaboration request">
  <p>@{status.invite.authorLabel} invited you to collaborate on this post.</p>
  <button type="button" className="btn" onClick={()=>void run("accept")}>Accept collaboration</button>
  <button type="button" className="btn" onClick={()=>void run("decline")}>Decline</button>
 </div>;
 return <div>
  {status.kind==="busy"&&<p role="status">Checking collaboration…</p>}
  {status.kind==="empty"&&<p role="status">No pending invitation for this post.</p>}
  {status.kind==="accepted"&&<p role="status">Collaboration accepted. Refresh the group to see the credit.</p>}
  {status.kind==="declined"&&<p role="status">Collaboration declined.</p>}
  {status.kind==="error"&&<p role="alert">Could not confirm. Check invitations again before taking another action.</p>}
  {status.kind!=="accepted"&&status.kind!=="declined"&&<button type="button" className="btn" disabled={status.kind==="busy"} onClick={()=>void run()}>Check collaboration invitations</button>}
 </div>;
}
