"use client";

import { inspectEvidenceFile } from "../lib/security/evidence-file";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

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

  async function submit() {
    if (busy) return;
    const scope=await verified().catch(()=>null);
    if(!scope||scope.owner!==owner){setMessage("Verify your account before submitting a claim.");return;}
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail) {
      const domain=normalizedEmail.split("@")[1];
      if (!normalizedEmail.includes("@") || !domain || FREE_EMAIL_DOMAINS.has(domain)) {
        setMessage("Use an official organization email domain, not a personal email provider. The domain will be checked against the club’s public contact information."); return;
      }
    }
    if (!normalizedEmail) {
      setMessage("An official organization email is required."); return;
    }
    if (!file) {
      setMessage("A supporting organization document is required. Email-only claims are not accepted."); return;
    }
    if (file && file.size > 10*1024*1024) { setMessage("Claim documents must be 10 MB or smaller."); return; }
    const inspected = await inspectEvidenceFile(file).catch(() => null);
    if (!inspected) { setMessage("Upload a valid PDF, JPG, PNG, or WebP document."); return; }

    setBusy(true); setMessage("");
    let proofDocumentPath:string|null=null;
    if (file) {
      proofDocumentPath=owner+"/"+crypto.randomUUID()+"."+inspected.extension;
      try{await assertCurrentScope(scope);}catch{setMessage("Account changed. Reopen the claim form.");setBusy(false);return;}
      const {error:uploadError}=await supabase.storage.from("profile-claim-proofs").upload(proofDocumentPath,file,{upsert:false,contentType:inspected.mime});
      if(uploadError) { setMessage("Document upload failed. Check the file and try again."); setBusy(false); return; }
    }
    try{await assertCurrentScope(scope);}catch{setMessage("Account changed. Claim not submitted.");setBusy(false);return;}
    const {error}=await supabase.from("profile_claim_requests").insert({
      ...(SCOPED?{team_directory:scopedDirectory}:{}),
      entity_type:entityType, entity_id:entityId, requester_id:owner,
      organization_email:normalizedEmail || null,
      verification_method:"document",
      proof_document_path:proofDocumentPath, status:"pending"
    }).setHeader("Authorization",scope.bearer);
    if(error) setMessage(error.code==="23505" ? "A claim request for this profile is already pending." : "Unable to submit the claim. Please try again.");
    else {
      setMessage(scopedDirectory==="women"?"Claim submitted for review. Women’s Team HQ approval is not enabled yet.":"Claim submitted. HoopCheck admins will review the evidence.");
      setOpen(false); setEmail(""); setFile(null);
    }
    setBusy(false);
  }

  if (!eligibilityChecked || !eligible) return null;
  return <div className="hc-claim-control">
    <button type="button" className="hc-claim-trigger" onClick={()=>{setMessage("");setOpen(value=>!value);}}>
      <span aria-hidden="true">✓</span> {entityType === "team" ? "Claim Your Team" : "Claim This Profile"}
    </button>
    {open&&<div className="hc-claim-panel">
      <div className="hc-claim-panel__heading"><div><p className="eyebrow">TEAM / ORGANIZATION VERIFICATION</p><h3>Claim {entityName}</h3></div><button type="button" aria-label="Close claim form" onClick={()=>setOpen(false)}>×</button></div>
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
      <button type="button" className="btn" disabled={busy} onClick={()=>void submit()}>{busy?"Submitting…":"Submit Both Items for Admin Review"}</button>
    </div>}
    {!open&&message&&<small className="hc-claim-message" role="status">{message}</small>}
  </div>;
}
