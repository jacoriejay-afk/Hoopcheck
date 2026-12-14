"use client";
import Image from "next/image";
import {supabase} from "../lib/supabase";
import {useEffect,useRef,useState} from "react";
import {scopedMembershipAuthTransition,type GroupScope} from "../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedPhotoRead} from "../lib/team-hq/scoped-group-photo-read.mjs";
const enabled=process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_PHOTO_READ_ACCEPTED==="true";
type Props=GroupScope & {userId:string;groupId:string;submissionId:string;mode:"member"|"review"};
export default function ScopedFanGroupPhotoView(props:Props){return <PhotoView key={props.directory+":"+props.clubId+":"+props.userId+":"+props.groupId+":"+props.submissionId+":"+props.mode} {...props}/>;}
function PhotoView({directory,clubId,userId,groupId,submissionId,mode}:Props){
 const [uri,setUri]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),owner=useRef(userId),active=useRef(true);
 function clear(){pending.current?.abort();pending.current=null;setUri(null);setBusy(false);setMessage("");}
 useEffect(()=>{if(!enabled)return;active.current=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!active.current)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset)clear();});
 const background=()=>{if(document.hidden)clear();};document.addEventListener("visibilitychange",background);
 return()=>{active.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();document.removeEventListener("visibilitychange",background);};},[]);
 async function load(){
  if(!enabled||!active.current||owner.current!==userId||pending.current)return;
  const c=new AbortController();pending.current=c;setUri(null);setBusy(true);setMessage("");
  try{const value=await requestScopedPhotoRead({enabled,origin:window.location.origin,scope:{directory,clubId},userId,groupId,submissionId,mode,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;}});
   if(pending.current===c&&!c.signal.aborted)setUri(value);
  }catch{if(pending.current===c&&!c.signal.aborted)setMessage("No photo available or access could not be confirmed.");}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!enabled)return null;
 return <div>{uri?<><Image unoptimized src={uri} alt="Group photo" width={720} height={480} style={{maxWidth:"100%",height:"auto",objectFit:"contain"}}/><button className="btn" type="button" onClick={clear}>Hide photo</button></>:<button className="btn" type="button" disabled={busy} onClick={()=>void load()}>{busy?"Checking…":"View attached photo"}</button>}<p role="status">{message}</p></div>;
}
