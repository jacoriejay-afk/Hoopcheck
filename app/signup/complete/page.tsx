"use client";

import HoopLoading from "../../../components/HoopLoading";
import { useContext, useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthCaptcha, useAuthCaptcha } from "../../../components/AuthCaptcha";
import Link from "next/link";
import { supabase } from "../../../lib/supabase";
import { eligibleSignupReceipt, rememberSignupMembership, startSignupMembership } from "../../../lib/billing/signup-membership-offer";
import { SignupMembershipReceipt } from "./SignupMembershipReceipt";
import { readOwnProfile } from "../../../lib/read-own-profile";
import TeamLeaguePicker from "../../../components/TeamLeaguePicker";

type AccountType="player"|"coach"|"fan"|"scout"|"agent"|"manager";
const validAccountTypes: ReadonlySet<string> = new Set(["player","coach","fan","scout","agent","manager"]);
const isAccountType = (value: unknown): value is AccountType =>
 typeof value === "string" && validAccountTypes.has(value);

const roleCopy:Record<AccountType,{title:string;description:string;goals:string[]}> = {
 player:{title:"Player Experience",description:"Research teams and coaches, manage your professional profile, verify your career, share first-hand experiences and connect with the basketball community.",goals:["Research a team before signing","Share professional experiences","Build a verified player profile","Connect with scouts and agents"]},
 coach:{title:"Coach Experience",description:"Build a coaching profile, research organizations, pursue verification and connect with professional players when eligible.",goals:["Build your coaching profile","Research teams and leagues","Pursue coach verification","Connect with players"]},
 manager:{title:"Team Manager Experience",description:"Claim your organization and manage official team updates after verification.",goals:["Claim your organization","Manage official updates","Connect with your community"]},
 scout:{title:"Scout Experience",description:"Create a research-first workspace for discovering players, teams and leagues around the world.",goals:["Discover players","Follow markets and leagues","Research teams","Connect with eligible players"]},
 agent:{title:"Agent Experience",description:"Create a recruiting-focused workspace for researching players, teams and leagues and building professional connections.",goals:["Research players","Track leagues and markets","Research teams","Connect with eligible players"]},
 fan:{title:"Fan Experience",description:"Follow the teams and basketball worlds you care about, with fan membership features designed around your interests.",goals:["Follow favorite teams","Track leagues","Explore global basketball","Unlock fan membership features"]}
};

function Complete(){
 const captcha=useAuthCaptcha();
 const emailSignupReceipt=useContext(SignupMembershipReceipt);
 const params=useSearchParams(); const router=useRouter(); const email=params.get("email");
 const [authChecked,setAuthChecked]=useState(false); const [hasAuthenticatedUser,setHasAuthenticatedUser]=useState(false); const [profileVerified,setProfileVerified]=useState(false);
 const [resendLoading,setResendLoading]=useState(false); const [authMessage,setAuthMessage]=useState("");
 const [accountType,setAccountType]=useState<AccountType>("player"); const [basketballType,setBasketballType]=useState<"mens"|"womens">("mens"); const [womenPlayer,setWomenPlayer]=useState(false);
 const [favoriteTeamName,setFavoriteTeamName]=useState("");
 const [goal,setGoal]=useState(""); const [preferences,setPreferences]=useState(""); const [saved,setSaved]=useState(false); const [saving,setSaving]=useState(false); const [saveError,setSaveError]=useState("");

 useEffect(()=>{let mounted=true;void(async()=>{try{
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(!mounted)return;
  if(authError||!user)return;
  setHasAuthenticatedUser(true);
  // Signup metadata is editable by the user. The database profile, verified
  // through a pinned owner session, is the sole source of account roles.
  const {data:profile,error:profileError}=await readOwnProfile<{
   id:string; account_type:unknown; basketball_type:unknown
  }>(user.id,"id,account_type,basketball_type");
  if(!mounted)return;
  if(profileError||!profile||!isAccountType(profile.account_type)){
   setSaveError("Your account profile could not be verified. Sign in again or contact support.");
   return;
  }
  const verifiedRole=profile.account_type;
  setAccountType(verifiedRole);
  const femalePlayer=verifiedRole==="player"&&(
    user.user_metadata?.gender==="female"||profile.basketball_type==="womens"
  );
  setWomenPlayer(femalePlayer);
  setBasketballType(profile.basketball_type==="womens"?"womens":"mens");
  setGoal(verifiedRole==="player"?"research":verifiedRole==="fan"?"follow_teams":"research");
  setProfileVerified(true);
 }catch(error){console.error("Signup completion setup failed:",error);if(mounted)setSaveError("Could not verify your account profile. Please retry.");}
 finally{if(mounted)setAuthChecked(true);}})();return()=>{mounted=false};},[]);

 async function resendConfirmation(){if(resendLoading)return;if(!email){setAuthMessage("Enter the email address you used to sign up, then try logging in or creating your account again.");return;}setResendLoading(true);setAuthMessage("");try{const {error}=await supabase.auth.resend({type:"signup",email,options:{captchaToken:captcha.takeToken(),emailRedirectTo:new URL("/auth/confirm",window.location.origin).href}});if(error)throw error;setAuthMessage("If this email needs confirmation, a fresh confirmation link has been sent. Check your inbox and spam folder.");}catch(error){setAuthMessage(error instanceof Error?error.message:"We couldn't resend the confirmation email. Please try again.");}finally{setResendLoading(false);}}
 const copy=roleCopy[accountType];
 async function save(){
  if(saving)return;
  setSaving(true);
  setSaveError("");
  try{
   const {data:{user},error:authError}=await supabase.auth.getUser();
   if(authError)throw authError;
   if(!user){router.push("/login?returnTo=/signup/complete");return;}
   // Never attempt a role change during personalization. A user can edit
   // Auth metadata, but only the authenticated owner projection confirms role.
   const {data:owner,error:ownerError}=await readOwnProfile<{
    id:string; account_type:unknown
   }>(user.id,"id,account_type");
   if(ownerError||!owner||owner.id!==user.id||owner.account_type !== accountType)
    throw new Error("Your account role could not be verified. Refresh and sign in again.");
   const {data,error}=await supabase.from("profiles").update({
    basketball_type:accountType==="fan"||accountType==="player"?basketballType:null,
    favorite_teams:favoriteTeamName||null,
    experience_goal:goal,
    research_preferences:preferences.trim().slice(0,1000)||null
   }).eq("id",user.id).select("id").maybeSingle();
   if(error)throw error;
   if(!data)throw new Error("Your profile could not be updated. Please try again.");
   localStorage.setItem("hoopcheck_profile_setup","complete");
   setSaved(true);
   let offer = false;
   try {
    if (emailSignupReceipt === user.id && eligibleSignupReceipt(user.id, user.created_at))
      rememberSignupMembership(window.sessionStorage, user.id);
    offer = startSignupMembership(window.sessionStorage, user.id);
   } catch { /* Browser storage is not required to finish account setup. */ }
   router.replace(offer ? "/membership" : "/onboarding/teams");
  }catch(error){
   console.error("Signup profile completion failed:",error);
   setSaveError(error instanceof Error?error.message:"Your changes could not be saved. Please try again.");
  }finally{setSaving(false);}
 }
 if(!authChecked)return <main className="page-shell hc-entry-setup"><div className="page-container"><HoopLoading label="Verifying your account…" /></div></main>;
 if(hasAuthenticatedUser&&!profileVerified)return <main className="page-shell hc-entry-setup"><div className="page-container"><section className="hero-card"><p className="eyebrow">ACCOUNT VERIFICATION</p><h1>Your profile needs verification.</h1><p role="alert" className="muted">{saveError||"Your account profile could not be loaded. Try signing in again."}</p><div className="actions"><Link className="btn" href="/login">Sign In</Link><Link className="btn dark" href="/support">Contact Support</Link></div></section></div></main>;
 if(!hasAuthenticatedUser)return <main className="page-shell hc-entry-setup"><div className="page-container"><section className="hero-card"><p className="eyebrow">ONE LAST STEP</p><h1>Check your email or sign in.</h1><p className="muted">We processed your signup request{email?<> for <strong>{email}</strong></>:null}. If this is a new account, check for a confirmation email and follow its link before signing in. If you already registered with this address, sign in or reset your password instead. For privacy, a signup response does not confirm that a new account was created.</p><AuthCaptcha key={captcha.revision} onToken={captcha.onToken}/><div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:18}}><button className="btn" onClick={resendConfirmation} disabled={resendLoading || !captcha.ready}>{resendLoading?"Sending…":"Resend Confirmation Email"}</button><Link href="/login" className="btn dark">Go to Login</Link><Link href="/signup" className="btn dark">Back to Sign Up</Link></div>{authMessage&&<p className="muted" role="status" aria-live="polite" style={{marginTop:16}}>{authMessage}</p>}<p className="muted" style={{marginTop:18}}>Already signed up with this email? Try logging in or use “Forgot password?” to recover access. You won’t be considered signed in until HoopCheck accepts your login.</p></section></div></main>;
 if(saved)return <main className="page-shell hc-entry-setup"><div className="page-container"><section className="hero-card"><p className="eyebrow">WELCOME TO HOOPCHECK</p><h1>Your experience is ready.</h1><p className="muted">Your {copy.title.toLowerCase()} has been personalized.</p><div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:18}}><Link href="/onboarding/teams" className="btn">Continue to team setup</Link><Link href="/teams" className="btn dark">Explore Teams</Link></div></section></div></main>;
 return <main className="page-shell hc-entry-setup"><div className="page-container signup-complete-shell">
  {params.get("verified")==="1"&&<p role="status">Email verified.</p>}
  {saveError&&<p role="alert" className="hc-ux2b-error">{saveError}</p>}
  <section className="hero-card"><p className="eyebrow">WELCOME TO HOOPCHECK</p><h1>Let’s personalize your experience.</h1><p className="muted">Your account is created as a <strong>{copy.title.replace(" Experience","")}</strong>{email && <> for {email}</>}. Here is what HoopCheck will prioritize for you.</p></section>
  <section className="dashboard-card" style={{marginTop:12}}><p className="eyebrow">YOUR ACCOUNT</p><h2>{copy.title}</h2><p className="muted">{copy.description}</p><div className="grid" style={{padding:"14px 0 0"}}>{copy.goals.map((g,i)=><article className="card" key={g}><span className="card-kicker">0{i+1}</span><h3>{g}</h3></article>)}</div></section>
  {(accountType==="player"||accountType==="fan")&&<section className="dashboard-card" style={{marginTop:12}}><p className="eyebrow">BASKETBALL</p><h2>{womenPlayer?"Women’s HoopCheck":"Choose your basketball experience"}</h2>{womenPlayer?<p className="muted">Your female Player account is automatically placed in the Women’s HoopCheck category.</p>:<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button type="button" className={basketballType==="mens"?"btn":"btn dark"} onClick={()=>{setBasketballType("mens");setFavoriteTeamName("");}}>Men’s Basketball</button><button type="button" className={basketballType==="womens"?"btn":"btn dark"} onClick={()=>{setBasketballType("womens");setFavoriteTeamName("");}}>Women’s Basketball</button></div>}</section>}
  <section className="dashboard-card" style={{marginTop:18}}><p className="eyebrow">YOUR GOAL</p><h2>What do you want HoopCheck to help you do?</h2><select value={goal} onChange={e=>setGoal(e.target.value)}><option value="research">Research basketball opportunities</option>{accountType==="player"&&<><option value="share_experience">Share my professional experiences</option><option value="career_connections">Build career connections</option></>}{accountType==="coach"&&<option value="coaching_opportunities">Find coaching opportunities</option>}{accountType==="scout"&&<option value="discover_players">Discover players</option>}{accountType==="agent"&&<option value="recruit_players">Recruit and represent players</option>}{accountType==="fan"&&<option value="follow_teams">Follow my favorite teams</option>}</select>
  <label style={{display:"block",marginTop:14}}>What countries, leagues, teams, positions, or basketball interests should HoopCheck prioritize for you?<textarea value={preferences} onChange={e=>setPreferences(e.target.value)} rows={5} maxLength={1000} placeholder="Example: Portugal, Germany, guards, EuroCup, player development..." /></label></section>
  <section className="dashboard-card" style={{marginTop:18}}><p className="eyebrow">FOLLOW</p><h2>Choose a team to follow</h2><p className="muted">You can add more later.</p><TeamLeaguePicker mode="team" value={favoriteTeamName} returnValue="name" onChange={setFavoriteTeamName} basketballType={accountType==="player"||accountType==="fan"?basketballType:null} placeholder="Search teams by name, city or country" /></section>
  <section className="dashboard-card" style={{marginTop:18}}><p className="eyebrow">READY</p><button className="btn" onClick={save} disabled={saving}>{saving?"Saving...":"Save My Experience"}</button><p className="muted" style={{marginTop:10}}>You can change preferences later from your profile and settings.</p></section>
 </div></main>;
}
export default function SignupComplete(){return <Suspense fallback={<main className="page-shell hc-entry-setup"><div className="page-container"><HoopLoading label="Loading your personalized setup..." /></div></main>}><Complete/></Suspense>;}
