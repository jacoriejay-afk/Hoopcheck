"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {careerFollowing,type CareerFollow} from "../lib/fan-career/client";
type Op=Parameters<typeof careerFollowing>[2];
export default function FanCareerFollowing({owner}:{owner:string}){
 const [rows,setRows]=useState<CareerFollow[]|null>(null),[username,setUsername]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null),live=useRef(false);
 async function run(op:Op){
  if(!live.current||pending.current)return;
  const c=new AbortController();pending.current=c;const timer=setTimeout(()=>c.abort(),12000);
  setBusy(true);setMessage("");
  try{const result=await careerFollowing(supabase,owner,op,c.signal);if(!c.signal.aborted&&live.current&&pending.current===c){setRows(result);if(op.action==="follow")setUsername("");}}
  catch{if(live.current&&pending.current===c){setRows(null);setMessage("Career tracking could not be confirmed. Reload before trying again.");}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(live.current)setBusy(false);}}
 }
 useEffect(()=>{live.current=true;void run({action:"list"});
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!session||session.user.id!==owner||event==="SIGNED_OUT"||event==="USER_UPDATED"){live.current=false;pending.current?.abort();pending.current=null;setRows(null);setUsername("");setMessage("Verify your account again.");setBusy(false);}});
 return()=>{live.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 // Parent keys by account.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner]);
 return <section id="career-following" className="dashboard-card"><h2>Players I follow</h2><p>Follow a verified player's public career by exact username. This does not grant access to their profile or private career records.</p>
 <form onSubmit={e=>{e.preventDefault();void run({action:"follow",username});}}><label>Exact player username<input value={username} maxLength={51} onChange={e=>setUsername(e.target.value)} /></label><button className="btn" disabled={busy||!username.trim()||rows===null}>Follow career</button></form>
 {rows===null?<button className="btn" disabled={busy} onClick={()=>void run({action:"list"})}>{busy?"Loading…":"Reload career following"}</button>:rows.length===0?<p>No careers followed yet.</p>:rows.map(row=><div key={row.player_id}><strong>{row.available?row.display_name||"Verified player":"Player unavailable"}</strong><p>{row.available?row.team_name||"No public verified current club":"No public information available"}</p><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"unfollow",playerId:row.player_id})}>Unfollow career</button></div>)}
 {message&&<p role="status">{message}</p>}</section>;
}
