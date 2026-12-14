"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {scopedMembershipAuthTransition,type GroupMembership} from "../lib/team-hq/scoped-group-membership.mjs";
import {validSubmissionText} from "../lib/team-hq/scoped-group-submission.mjs";
import {requestScopedPhoto,validScopedPhotoFile} from "../lib/team-hq/scoped-group-photo.mjs";
const enabled=process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_SUBMISSION_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_PHOTO_ACCEPTED==="true";
export default function ScopedFanGroupPhotoComposer({membership}:{membership:GroupMembership}){
 const [caption,setCaption]=useState(""),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),owner=useRef(membership.userId),picker=useRef<HTMLInputElement|null>(null);
 useEffect(()=>{if(!enabled)return;let mounted=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!mounted)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){pending.current?.abort();pending.current=null;setCaption("");setFile(null);setBusy(false);setUncertain(false);setMessage("");if(picker.current)picker.current.value="";}});return()=>{mounted=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};},[]);
 async function submit(){if(!enabled||!membership.member||owner.current!==membership.userId||pending.current||uncertain||!file||!validScopedPhotoFile(file)||!validSubmissionText(caption))return;
 let requestId:string;try{requestId=globalThis.crypto.randomUUID();}catch{setMessage("Secure request creation unavailable.");return;}
 const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
 try{await requestScopedPhoto({enabled,membership,requestId,caption,file,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},send:async({directory,clubId,groupId,requestId,caption,file,token,signal})=>{const form=new FormData();form.append("directory",directory);form.append("clubId",clubId);form.append("groupId",groupId);form.append("requestId",requestId);form.append("caption",caption);form.append("photo",file);const response=await fetch("/api/fan-groups/scoped-photo",{method:"POST",headers:{Authorization:"Bearer "+token},body:form,signal,redirect:"error",cache:"no-store"});if(response.status!==201)throw Error("Photo not confirmed");return response.json();}});
 if(pending.current===c&&!c.signal.aborted){setFile(null);setCaption("");if(picker.current)picker.current.value="";setMessage("Photo staged for review. Not published.");}}
 catch{if(pending.current===c&&!c.signal.aborted){setUncertain(true);setMessage("Photo upload not confirmed. Do not submit it again until the previous attempt is reconciled.");}}
 finally{if(pending.current===c){pending.current=null;setBusy(false);}}}
 if(!enabled||!membership.member)return null;
 return <section aria-label="Create photo post"><h4>Create a photo post</h4><label>Photo (JPG, PNG or WebP, up to 4 MB)<input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||uncertain} onChange={e=>{const selected=e.target.files?.[0]??null;setFile(selected&&validScopedPhotoFile(selected)?selected:null);setMessage(selected&&!validScopedPhotoFile(selected)?"Choose a supported photo up to 4 MB.":"");}}/></label><label>Caption<input type="text" maxLength={2000} value={caption} disabled={busy||uncertain} onChange={e=>setCaption(e.target.value)}/></label><button type="button" className="btn" disabled={busy||uncertain||!file||!validSubmissionText(caption)} onClick={()=>void submit()}>{busy?"Uploading…":"Submit photo for review"}</button><p role="status">{message}</p></section>;
}
