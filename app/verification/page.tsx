"use client";
import { getEffectiveMembership } from "../../lib/billing/client-membership";


import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import HoopLoading from "../../components/HoopLoading";
import { VerifiedBadge } from "../../components/HoopCheckUI";
import { supabase } from "../../lib/supabase";
import { getHoopCheckEntitlements } from "../../lib/membership-tier";
import TeamLeaguePicker from "../../components/TeamLeaguePicker";
import { inspectEvidenceFile } from "../../lib/security/evidence-file";

export default function VerificationPage() {
  const [accountType,setAccountType]=useState<"player"|"coach">("player");
  const [team,setTeam]=useState("");
  const [teamId,setTeamId]=useState("");
  const [basketballType,setBasketballType]=useState<"mens"|"womens">("mens");
  const [womensTeamId,setWomensTeamId]=useState("");
  const [country,setCountry]=useState("");
  const [league,setLeague]=useState("");
  const [note,setNote]=useState("");
  const [evidenceUrl,setEvidenceUrl]=useState("");
  const [documentType,setDocumentType]=useState<"passport"|"basketball_license"|"national_id"|"other">("basketball_license");
  const [documentFile,setDocumentFile]=useState<File|null>(null);
  const [status,setStatus]=useState<string|null>(null);
  const [identityStatus,setIdentityStatus]=useState<string>("not_started");
  const [identityLoading,setIdentityLoading]=useState(false); const [coachMembershipEligible,setCoachMembershipEligible]=useState(true);
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(true);
  const [submitting,setSubmitting]=useState(false);
  // React state is not a synchronous mutual-exclusion guard.
  const submitLock=useRef(false);
  const identityLock=useRef(false);

  const [loadError,setLoadError]=useState("");
  const [loadedOwner,setLoadedOwner]=useState<string|null>(null);
  const [returnedWithoutSession,setReturnedWithoutSession]=useState(false);

  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    async function load(){
      try{
        const {data:{session:initialSession},error:initialError}=await supabase.auth.getSession();
        if(!active)return;
        if(initialError)throw Error("Unable to confirm your session.");
        if(!initialSession){
          // This unauthenticated return hint is navigation only. Only the
          // first-party provider-status endpoint can confirm a result.
          if(new URLSearchParams(window.location.search).get("identity")==="complete"){setReturnedWithoutSession(true);return;}
          window.location.href="/login?returnTo=%2Fverification";return;
        }
        const {data:{user},error:userError}=await supabase.auth.getUser(initialSession.access_token);
        if(!active)return;
        if(userError||!user||user.id!==initialSession.user.id)throw Error("Unable to confirm your account.");
        const {data:profile,error:profileError}=await supabase.from("profiles").select("account_type,basketball_type,identity_verification_status,coach_verified,player_verified").eq("id",user.id).setHeader("Authorization","Bearer "+initialSession.access_token).abortSignal(controller.signal).maybeSingle();
        if(!active)return;
        if(profileError||!profile)throw Error("Unable to load your verification profile.");
        if(!["player","coach"].includes(profile.account_type || "")){window.location.href="/account";return;}
        const {data:{session},error:sessionError}=await supabase.auth.getSession();
        if(!active)return;
        if(sessionError||session?.user.id!==user.id||session.access_token!==initialSession.access_token)throw Error("Unable to confirm your session.");
        const token=session.access_token;
        let nextIdentity=profile.identity_verification_status || "not_started";
        let identityWarning="";
        // A provider timeout should not cancel the independent saved-status read.
        const identityController=new AbortController();
        const cancelIdentity=()=>identityController.abort();
        controller.signal.addEventListener("abort",cancelIdentity,{once:true});
        if(controller.signal.aborted)cancelIdentity();
        const identityDeadline=setTimeout(cancelIdentity,15000);
        try{
          const identityRes=await fetch("/api/verification/identity",{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:identityController.signal,redirect:"error"});
          const identityBody=await identityRes.json().catch(()=>({}));
          if(identityRes.ok&&["not_started","requires_input","processing","verified","canceled"].includes(identityBody.status))nextIdentity=identityBody.status;
          else identityWarning="Identity status could not be refreshed. Your last saved status is shown.";
        }catch{
          identityWarning="Identity status could not be refreshed. Your last saved status is shown.";
        }finally{clearTimeout(identityDeadline);controller.signal.removeEventListener("abort",cancelIdentity);}
        if(!active)return;
        let professionalStatus:string|null=null;
        let eligible=false;
        if(profile.account_type==="player"){
          const {data,error}=await supabase.from("player_verification_requests").select("status").eq("user_id",user.id).order("created_at",{ascending:false}).limit(1).setHeader("Authorization","Bearer "+token).abortSignal(controller.signal).maybeSingle();
          if(error)throw Error("Unable to load your professional verification request.");
          professionalStatus=data?.status ?? null;
        }else{
          const {data:sub}=await getEffectiveMembership(user.id);
          eligible=getHoopCheckEntitlements({accountType:profile.account_type,subscription:sub}).canStartCoachIdentityVerification;
          professionalStatus=profile.coach_verified?"approved":null;
        }
        const {data:{session:after},error:afterError}=await supabase.auth.getSession();
        if(!active)return;
        if(afterError||after?.user.id!==user.id||after.access_token!==token)throw Error("Account changed. Reload verification.");
        setLoadedOwner(user.id);
        setAccountType(profile.account_type as "player"|"coach");
        setBasketballType(profile.basketball_type==="womens"?"womens":"mens");
        setIdentityStatus(nextIdentity);
        setCoachMembershipEligible(eligible);
        setStatus(professionalStatus);
        setMessage(identityWarning);
      }catch{
        if(active)setLoadError("Unable to load the Verification Center. Check your connection and try again.");
      }finally{
        if(active)setLoading(false);
      }
    }
    void load();
    return()=>{active=false;controller.abort();};
  },[]);

  async function startIdentityVerification(){
    if(identityLock.current||submitLock.current)return;
    identityLock.current=true;
    setIdentityLoading(true); setMessage("");
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session){window.location.href="/login?returnTo=%2Fverification";return;}
      if(session.user.id!==loadedOwner){setMessage("Account changed. Reload verification.");return;}
      const res=await fetch("/api/verification/identity",{method:"POST",headers:{Authorization:"Bearer "+session.access_token},cache:"no-store"});
      const body=await res.json().catch(()=>({}));
      const {data:{session:after}}=await supabase.auth.getSession();
      if(after?.user.id!==session.user.id||after.access_token!==session.access_token){setMessage("Account changed. Reload verification.");return;}
      if(!res.ok){setMessage(body.error||"Unable to start identity verification.");return;}
      if(body.status)setIdentityStatus(body.status);
      if(body.url)window.location.href=body.url;
      else setMessage("Identity verification session created. Please try again if the verification window did not open.");
    }catch{
      setMessage("Unable to open secure identity verification. Check your connection and try again.");
    }finally{identityLock.current=false;setIdentityLoading(false);}
  }

  async function submit(e:React.FormEvent){
    e.preventDefault();
    if(submitLock.current||identityLock.current||status==="pending"||status==="approved")return;
    submitLock.current=true;setMessage("");setSubmitting(true);
    let writeAttempted=false;
    try{
    const {data:{session},error:sessionError}=await supabase.auth.getSession();
    if(!session&&!sessionError){window.location.href="/login?returnTo=%2Fverification";return;}
    if(sessionError||session?.user.id!==loadedOwner||!session?.access_token){setMessage("Account changed. Reload verification.");return;}
    const token=session.access_token;
    const {data:{user},error:userError}=await supabase.auth.getUser(token);
    if(userError||!user||user.id!==loadedOwner){setMessage("Account changed. Reload verification.");return;}
    const sameSession=async()=>{
      const current=await supabase.auth.getSession();
      return !current.error&&current.data.session?.user.id===user.id&&current.data.session.access_token===token;
    };
    const readStatus=()=>supabase.from("player_verification_requests").select("status").eq("user_id",user.id).order("created_at",{ascending:false}).limit(1).setHeader("Authorization","Bearer "+token).maybeSingle();
    const prior=await readStatus();
    if(prior.error||!await sameSession()){setLoadError("Unable to confirm your saved verification status. Reload before submitting.");return;}
    if(prior.data?.status==="pending"||prior.data?.status==="approved"){setStatus(prior.data.status);return;}
    if(accountType!=="player"){setMessage("Coach identity verification is handled through the secure ID + live selfie check above.");setSubmitting(false);return;} if (!teamId && !womensTeamId && !evidenceUrl.trim() && !documentFile) { setMessage("Select your current team or provide proof of professional basketball (a public link or document)."); setSubmitting(false); return; }
    let documentPath: string | null = null;
    if (documentFile) {
      if (documentFile.size > 10 * 1024 * 1024) { setMessage("Document must be 10 MB or smaller."); setSubmitting(false); return; }
      const inspected = await inspectEvidenceFile(documentFile).catch(() => null);
      if (!inspected) { setMessage("Upload a valid PDF, JPG, PNG, or WebP document."); setSubmitting(false); return; }
      if(!await sameSession()){setLoadError("Account changed. Reload verification before submitting.");return;}
      documentPath = `${user.id}/${crypto.randomUUID()}.${inspected.extension}`;
      const { error: uploadError } = await supabase.storage.from("player-verification-documents").upload(documentPath, documentFile, { upsert: false, contentType: inspected.mime });
      if (uploadError) { setMessage("We could not securely upload that document. Please try again."); setSubmitting(false); return; }
    }
    const {data:{session:beforeSubmit},error:beforeError}=await supabase.auth.getSession();
    if(beforeError||beforeSubmit?.user.id!==loadedOwner||beforeSubmit.access_token!==token){setMessage("Account changed. Reload verification before submitting.");return;}
    writeAttempted=true;
    const {error}=await supabase.from("player_verification_requests").insert({
      user_id:user.id,team_id:basketballType==="mens" ? (teamId||null) : null,womens_team_id:basketballType==="womens" ? (womensTeamId||null) : null,current_team:team.trim().slice(0,120)||null,
      current_country:country.trim().slice(0,80)||null,
      league:league.trim().slice(0,120)||null,note:note.trim().slice(0,1000)||null,evidence_url:evidenceUrl.trim().slice(0,500)||null,
      document_type: documentFile ? documentType : null, document_path: documentPath, document_uploaded_at: documentPath ? new Date().toISOString() : null
    }).setHeader("Authorization","Bearer "+token);
    if(!await sameSession()){setLoadError("Account changed. Reload verification before retrying.");return;}
    // An insert may have committed despite a lost response. Never perform a
    // second blind insert or display an optimistic pending state.
    const saved=await readStatus();
    if(saved.error||!await sameSession()){setLoadError("Unable to confirm your submission. Reload verification before retrying.");return;}
    if(saved.data?.status==="pending"||saved.data?.status==="approved"){
      setStatus(saved.data.status);
      setMessage("Your saved verification request has been confirmed.");
    }else{
      setLoadError(error?"Unable to confirm your submission. Reload verification before retrying.":"The saved request could not be confirmed. Reload verification before retrying.");
    }
    }catch{if(writeAttempted)setLoadError("Unable to confirm your submission. Reload verification before retrying.");else setMessage("Unable to prepare your submission. Check your connection and try again.");}
    finally{submitLock.current=false;setSubmitting(false);}
  }

  if(returnedWithoutSession)return <main className="page-shell"><div className="page-container"><section className="dashboard-card">
    <h1>Return to HoopCheck</h1><p>Close this window and check your identity status in the app. Returning does not confirm verification.</p>
    <Link className="btn" href="/login?returnTo=%2Fverification">Check on the website</Link>
  </section></div></main>;
  if(loading)return <main className="page-shell"><div className="page-container"><HoopLoading label="Loading verification center..." /></div></main>;
  if(loadError)return <main className="page-shell"><div className="page-container"><section className="dashboard-card"><p role="alert">{loadError}</p><button type="button" className="btn" onClick={()=>window.location.reload()}>Retry verification</button> <Link href="/account">Back to Account</Link></section></div></main>;
  return <main className="page-shell"><div className="page-container">
    <nav aria-label="Verification links"><Link href="/account" className="btn dark">Account</Link></nav>
    <section className="hero-card"><p className="eyebrow">{accountType==="coach" ? "HOOPCHECK VERIFIED · COACH" : "HOOPCHECK VERIFIED · PLAYER"}</p><h1>{accountType==="coach" ? "Get your verified coach badge." : "Get your player badge."}</h1><p className="muted">Verification helps HoopCheck confirm professional basketball identities. Secure identity verification uses a government ID or passport plus a live selfie check.</p></section>
    <section className="dashboard-card" style={{marginTop:24}}>
      {status==="approved" ? <><h2><VerifiedBadge label="Verified" /> Verified {accountType==="coach" ? "Coach" : "Player"}</h2><p className="muted">Your professional identity is verified. {accountType==="coach" ? "You can now request placement with teams from your dashboard." : "Your player verification is active."}</p></> :
       status==="pending" ? <><h2>Request under review</h2><p className="muted">We have your request. You do not need to submit another one.</p></> :
       <><div className="card" style={{marginBottom:16,border:"1px solid var(--orange)"}}>
        <p className="eyebrow">IDENTITY CHECK</p>
        <h2>{identityStatus==="verified" ? <><VerifiedBadge label="Identity verified" /> Identity verified</> : "Verify with ID + face scan"}</h2>
        <p className="muted">HoopCheck uses Stripe Identity to verify your government ID or passport and compare it with a live selfie. HoopCheck does not store your face scan in the HoopCheck database.</p>
        {identityStatus!=="verified" && (accountType!=="coach" || coachMembershipEligible) && <button type="button" className="btn" onClick={startIdentityVerification} disabled={identityLoading}>{identityLoading?"Opening secure verification...":"Verify ID + face scan"}</button>}{accountType==="coach" && !coachMembershipEligible && <Link href="/membership" className="btn dark">Upgrade to Pro or Premium</Link>}
        {identityStatus==="processing" && <p className="muted">Your identity check is processing. Return here after Stripe finishes the check.</p>}
        {identityStatus==="requires_input" && <p className="muted">Complete the secure ID and live-selfie check to continue.</p>}
        {identityStatus==="failed" && <p className="muted">The identity check needs to be completed again. Start a new secure check.</p>}
       </div>
       {accountType==="player" && <form onSubmit={submit} style={{display:"grid",gap:12}}> 
        <label>Basketball type<select value={basketballType} onChange={e=>{const next=e.target.value as "mens"|"womens";setBasketballType(next);setTeamId("");setWomensTeamId("");setTeam("");setCountry("");setLeague("");}}><option value="mens">Men’s Basketball</option><option value="womens">Women’s Basketball</option></select></label><TeamLeaguePicker mode="team" directorySource={basketballType==="womens"?"womens_teams":"teams"} label="Current team" value={basketballType==="mens"?teamId:womensTeamId} basketballType={basketballType} onChange={id=>basketballType==="mens"?setTeamId(id):setWomensTeamId(id)} onSelectItem={item=>{setTeam(item.name);setCountry(item.country);setLeague(item.league_name);}} placeholder="Search current team" />
        <label>Current country<input value={country} onChange={e=>setCountry(e.target.value)} maxLength={80} placeholder="Country"/></label>
        <label>League<input value={league} onChange={e=>setLeague(e.target.value)} maxLength={120} placeholder="League"/></label>
        <label>Proof / public basketball link<input value={evidenceUrl} onChange={e=>setEvidenceUrl(e.target.value)} maxLength={500} placeholder="Team roster, league profile, agency, or personal site"/><small className="muted">Provide a public proof link, upload a document below, or both.</small></label>
        <label>Verification document (optional)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e=>setDocumentFile(e.target.files?.[0]||null)} /></label>
        {documentFile&&<label>Document type<select value={documentType} onChange={e=>setDocumentType(e.target.value as "passport"|"basketball_license"|"national_id"|"other")}><option value="basketball_license">Basketball license</option><option value="passport">Passport</option><option value="national_id">National ID</option><option value="other">Other</option></select></label>}
        <label>Anything else we should know?<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1000} rows={5}/></label>
        <button className="btn" disabled={submitting}>{submitting?"Submitting...":"Request Verification"}</button>
        <p className="muted">Use the secure identity check above for passports/IDs and face matching. Do not upload identity documents through this fallback form unless HoopCheck support specifically asks you to.</p>
       </form>} </>}
      {message&&<p role="status">{message}</p>}
    </section>
  </div></main>;
}