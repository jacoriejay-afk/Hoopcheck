"use client";

import { inspectEvidenceFile } from "../lib/security/evidence-file";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { supabase,supabaseUrl,supabaseKey } from "../lib/supabase";
import {confirmClaimReceipt,submitVerifiedClaim,type ClaimTarget,type ClaimStatus} from "../lib/team-hq/claim-submission";

import {claimDirectory} from "../lib/team-hq/claim-directory.mjs";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import {useAuthState} from "./AuthProvider";
type ClaimProfileButtonProps = { entityType:"team"|"coach"; entityId:string; entityName:string; directory?:"men"|"women" };
const SCOPED=process.env.NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED==="true";
const FREE_EMAIL_DOMAINS = new Set(["gmail.com","yahoo.com","outlook.com","hotmail.com","icloud.com","aol.com","proton.me","protonmail.com","live.com"]);

export default function ClaimProfileButton(props:ClaimProfileButtonProps){
 const {userId}=useAuthState();
 const scope=claimDirectory(props.entityType,props.directory,SCOPED);
 if(scope===undefined||!userId)return null;
 return <ClaimForm key={userId+":"+props.entityType+":"+props.entityId+":"+String(scope)} {...props} owner={userId} scopedDirectory={scope}/>;
}
function ClaimForm({entityType,entityId,entityName,owner,scopedDirectory}:ClaimProfileButtonProps&{owner:string;scopedDirectory:"men"|"women"|null}) {
  const [open,setOpen] = useState(false);
  const [eligible,setEligible] = useState(false);
  const [eligibilityChecked,setEligibilityChecked] = useState(false);
  const [email,setEmail] = useState("");
  const [file,setFile] = useState<File|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [uncertain,setUncertain]=useState(false);
  const lock=useRef(false),live=useRef(false);
  const attempt=useRef<{path:string;email:string}|null>(null);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  const target:ClaimTarget={owner,entityType,entityId,directory:scopedDirectory,scoped:SCOPED};

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id!==owner) { if (active) setEligibilityChecked(true); return; }
      const { data } = await supabase.from("profiles").select("account_type,is_adult,moderation_status").eq("id", session.user.id).setHeader("Authorization","Bearer "+session.access_token).maybeSingle();
      if (active) {
        setEligible(data?.is_adult===true&&data.moderation_status==="normal"&&(data.account_type==="coach"||data.account_type==="manager"));
        setEligibilityChecked(true);
      }
    })();
    return () => { active = false; };
  }, [owner]);

  function statusMessage(status:ClaimStatus){
    if(status==="approved")return "Your claim is approved. Open Team HQ for available permissions.";
    if(status==="rejected")return "Your claim was reviewed and rejected. Contact support if you need clarification.";
    return scopedDirectory==="women"?"Claim is pending review. Approval and access require the existing Team HQ acceptance gates.":"Claim is pending. HoopCheck admins will review the evidence.";
  }
  function scopedClient(bearer:string){
    return createClient(supabaseUrl,supabaseKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:bearer}}});
  }
  function readTarget(client:ReturnType<typeof scopedClient>,evidence=false){
    const fields="id,entity_type,entity_id,requester_id,status"+(SCOPED?",team_directory":"")+(evidence?",proof_document_path,organization_email":"");
    const query=client.from("profile_claim_requests").select(fields).eq("requester_id",owner).eq("entity_type",entityType).eq("entity_id",entityId);
    return SCOPED?(scopedDirectory?query.eq("team_directory",scopedDirectory):query.is("team_directory",null)):query;
  }
  async function checkStatus(){
    if(lock.current)return;
    lock.current=true;setBusy(true);setMessage("");
    try{
      const scope=await verified();if(!scope||scope.owner!==owner||!live.current)throw Error();
      const client=scopedClient(scope.bearer);
      const evidence=attempt.current;
      const query=readTarget(client,Boolean(evidence));
      const result=await (evidence?query.eq("proof_document_path",evidence.path).limit(1).maybeSingle():query.order("created_at",{ascending:false}).limit(1).maybeSingle());
      await assertCurrentScope(scope);if(!live.current||result.error)throw Error();
      if(result.data){const row=confirmClaimReceipt(result.data,target,evidence??undefined);setMessage(statusMessage(row.status));attempt.current=null;setUncertain(false);}
      else if(evidence){setMessage("The previous submission is not confirmed. Do not resend the document; contact support if the claim does not appear.");}
      else{setMessage("No claim found for your account and this profile.");setUncertain(false);}
    }catch{if(live.current)setMessage("Claim status could not be verified. Refresh before retrying.");}
    finally{lock.current=false;if(live.current)setBusy(false);}
  }
  async function submit(){
    if(lock.current||uncertain||!eligible)return;
    const normalizedEmail=email.trim().toLowerCase(),domain=normalizedEmail.split("@")[1];
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)||!domain||FREE_EMAIL_DOMAINS.has(domain)){setMessage("Use an official organization email domain, not a personal email provider.");return;}
    if(!file){setMessage("A supporting organization document is required. Email-only claims are not accepted.");return;}
    if(file.size>10*1024*1024){setMessage("Claim documents must be 10 MB or smaller.");return;}
    lock.current=true;setBusy(true);setMessage("");
    try{
      const inspected=await inspectEvidenceFile(file).catch(()=>null);
      if(!inspected){if(live.current)setMessage("Upload a valid PDF, JPG, PNG, or WebP document.");return;}
      const scope=await verified();if(!scope||scope.owner!==owner||!live.current)throw Error();
      const client=scopedClient(scope.bearer);
      const proof={path:owner+"/"+crypto.randomUUID()+"."+inspected.extension,email:normalizedEmail};
      const current=async()=>{if(!live.current)throw Error();await assertCurrentScope(scope);if(!live.current)throw Error();};
      const result=await submitVerifiedClaim({target,proof,current,
        findActive:async()=>{const result=await readTarget(client).in("status",["pending","approved"]).order("created_at",{ascending:false}).limit(1).maybeSingle();if(result.error)throw Error();return result.data;},
        upload:async()=>{attempt.current=proof;if(live.current)setUncertain(true);const result=await client.storage.from("profile-claim-proofs").upload(proof.path,file,{upsert:false,contentType:inspected.mime});if(result.error)throw Error();},
        insert:async()=>client.from("profile_claim_requests").insert({
          ...(SCOPED?{team_directory:scopedDirectory}:{}),entity_type:entityType,entity_id:entityId,requester_id:owner,organization_email:normalizedEmail,verification_method:"document",proof_document_path:proof.path,status:"pending"
        }),
        readExact:async()=>{const result=await readTarget(client,true).eq("proof_document_path",proof.path).limit(1).maybeSingle();if(result.error)throw Error();return result.data;}
      });
      if(live.current){attempt.current=null;setUncertain(false);setMessage(statusMessage(result.status));setOpen(false);setEmail("");setFile(null);}
    }catch{if(live.current)setMessage(attempt.current?"Claim submission is not confirmed. Check claim status before sending anything else.":"Unable to verify claim access. Refresh before retrying.");}
    finally{lock.current=false;if(live.current)setBusy(false);}
  }

  if (!eligibilityChecked || !eligible) return null;
  return <div className="hc-claim-control">
    <button type="button" className="hc-claim-trigger" onClick={()=>{setMessage("");setOpen(value=>!value);}}>
      <span aria-hidden="true">✓</span> {entityType === "team" ? "Claim Your Team" : "Claim This Profile"}
    </button>
    {open&&<div className="hc-claim-panel">
      <div className="hc-claim-panel__heading"><div><p className="eyebrow">TEAM / ORGANIZATION VERIFICATION</p><h3>Claim {entityName}</h3></div><button type="button" aria-label="Close claim form" disabled={busy} onClick={()=>setOpen(false)}>×</button></div>
      <p>Team claims require BOTH an official organization email and documentary proof. A claim never gives an organization permission to edit or remove player reviews.</p>
      <ol className="hc-claim-steps" aria-label="Three steps to claim this profile">
        <li className="is-current"><span>1</span><div><strong>Identify the organization</strong><small>Confirm you are claiming {entityName} as an authorized representative.</small></div></li>
        <li className="is-current"><span>2</span><div><strong>Submit verification details</strong><small>Provide an organization-domain email AND upload official proof of your authority to represent this club. Both are required.</small></div></li>
        <li><span>3</span><div><strong>HoopCheck review</strong><small>An admin checks your evidence and updates the claim status.</small></div></li>
      </ol>
      <label className="hc-claim-field">Official organization email
        <input type="email" value={email} onChange={event=>setEmail(event.target.value)} placeholder="name@club-domain.com" autoComplete="email" />
      </label>
      <label className="hc-claim-field">Required supporting document
        <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={event=>setFile(event.target.files?.[0]||null)} />
        <small>Required · PDF, JPG, PNG, or WebP · max 10 MB · stored privately</small>
      </label>
      {message&&<p className="hc-claim-message" role="status">{message}</p>}
      <button type="button" className="btn dark" disabled={busy} onClick={()=>void checkStatus()}>Check claim status</button>
      <button type="button" className="btn" disabled={busy||uncertain} onClick={()=>void submit()}>{busy?"Submitting…":"Submit Both Items for Admin Review"}</button>
    </div>}
    {!open&&message&&<small className="hc-claim-message" role="status">{message}</small>}
  </div>;
}
