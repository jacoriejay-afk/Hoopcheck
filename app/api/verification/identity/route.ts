import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { native2MediaSessionAllowed } from "../../../../lib/native2/media-session";
import { stripeHostedIdentityUrl } from "../../../../lib/auth/stripe-hosted-identity";
import { getHoopCheckEntitlements } from "../../../../lib/membership-tier";


function stripeIdentityModeConfigured() {
  const key = process.env.STRIPE_SECRET_KEY || "";
  const deploymentMode = process.env.VERCEL_ENV === "production" ? "live" : "test";
  const expectedPrefix = deploymentMode === "live" ? "sk_live_" : "sk_test_";
  return key.startsWith(expectedPrefix);
}

function getSupabase(token:string){
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {global:{headers:{Authorization:`Bearer ${token}`}}}
  );
}

function getAdminSupabase(){
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {auth:{autoRefreshToken:false,persistSession:false}}
  );
}

const privateHeaders = {"Cache-Control":"private, no-store"};
const reply = (body: object, status = 200) => NextResponse.json(body,{status,headers:privateHeaders});

export async function POST(req:Request){
  const token=/^Bearer ([^\s]{1,8192})$/i.exec(req.headers.get("authorization")??"")?.[1];
  if(!token)return reply({error:"Authentication required"},401);
  const flow=req.headers.get("x-hoopcheck-identity-flow");
  if(flow!==null && flow!=="app-hosted")return reply({error:"Unsupported verification flow."},400);
  const hosted=flow==="app-hosted";
  if(hosted && process.env.HOOPCHECK_HOSTED_IDENTITY_ENABLED!=="true")
    return reply({error:"In-app identity verification is not available yet."},503);
  if(!stripeIdentityModeConfigured())return reply({error:"Identity verification is temporarily unavailable."},503);

  const supabase=getSupabase(token);
  const {data:{user},error:userError}=await supabase.auth.getUser(token);
  if(userError||!user)return reply({error:"Invalid session"},401);
  if(hosted && !await native2MediaSessionAllowed(supabase,token,user))
    return reply({error:"An active verified sign-in is required."},403);

  const admin=getAdminSupabase();
  const {data:profile,error:profileError}=await admin.from("profiles")
    .select("account_type,identity_verification_status,stripe_identity_verification_session_id")
    .eq("id",user.id).maybeSingle();
  if(profileError)return reply({error:"Unable to check verification eligibility."},500);
  if(!profile || !["player","coach"].includes(profile.account_type || ""))
    return reply({error:"Only player and coach accounts can start identity verification."},403);
  const role=profile.account_type;
  if(role==="coach"){
    const {data:sub,error}=await supabase.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id",user.id).maybeSingle();
    if(error)return reply({error:"Unable to check membership."},500);
    if(!getHoopCheckEntitlements({accountType:role,subscription:sub}).canStartCoachIdentityVerification)
      return reply({error:"Coach identity verification is available to active Pro and Premium coaches."},403);
  }
  if(profile.identity_verification_status==="verified")
    return reply({error:"This account is already identity verified."},409);

  const stripe=new Stripe(process.env.STRIPE_SECRET_KEY!);
  const origin=process.env.VERCEL_ENV === "production" ? "https://hoopcheck.online" : (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin);
  const previous=profile.stripe_identity_verification_session_id;
  let session:Stripe.Identity.VerificationSession | null = null;
  try {
    if(previous){
      const {data:owned,error}=await admin.from("identity_verification_sessions").select("user_id")
        .eq("stripe_session_id",previous).eq("user_id",user.id).maybeSingle();
      if(error)return reply({error:"Unable to check verification session."},500);
      if(!owned || owned.user_id!==user.id)return reply({error:"Verification session does not match this account."},403);
      session=await stripe.identity.verificationSessions.retrieve(previous);
      if(session.id!==previous || session.client_reference_id!==user.id || session.metadata?.user_id!==user.id ||
        session.metadata?.hoopcheck_role!==role || session.type!=="document" || session.options?.document?.require_matching_selfie!==true ||
        session.livemode!==(process.env.VERCEL_ENV==="production"))
        return reply({error:"Verification session does not match this account."},403);
      if(session.status==="processing" || session.status==="verified"){
        if(hosted)return reply({status:session.status});
        return reply({error:"A verification is already submitted. Check your status before trying again."},409);
      }
      if(session.status==="canceled")session=null;
    }
    if(!session){
      // Both entry points converge on the same Stripe session even under simultaneous taps.
      session=await stripe.identity.verificationSessions.create({
        type:"document",client_reference_id:user.id,
        metadata:{user_id:user.id,hoopcheck_role:role},
        return_url:`${origin}/verification?identity=complete`,
        options:{document:{require_matching_selfie:true}}
      },{idempotencyKey:`hoopcheck-identity-v2:${user.id}:${role}:${previous || "first"}`});
      if(session.status!=="requires_input"){
        if(hosted && (session.status==="processing" || session.status==="verified"))return reply({status:session.status});
        return reply({error:"A verification is already submitted. Check your status before trying again."},409);
      }
      const {error:sessionSaveError}=await admin.from("identity_verification_sessions").upsert({
        user_id:user.id,stripe_session_id:session.id,status:session.status,updated_at:new Date().toISOString(),
      },{onConflict:"stripe_session_id",ignoreDuplicates:true});
      if(sessionSaveError)return reply({error:"Could not save the verification session."},500);

      const update=admin.from("profiles").update({
        stripe_identity_verification_session_id:session.id,identity_verification_status:"requires_input",
      }).eq("id",user.id).eq("account_type",role)
        .or("identity_verification_status.is.null,identity_verification_status.neq.verified");
      const {data:updated,error:updateError}=await (previous ? update.eq("stripe_identity_verification_session_id",previous) :
        update.is("stripe_identity_verification_session_id",null)).select("id").maybeSingle();
      if(updateError)return reply({error:"Could not save the verification status."},500);
      if(!updated)return reply({error:"Verification session changed. Try again."},409);
    }
    // Do not issue a launch credential for a superseded profile session.
    const {data:current,error:readError}=await admin.from("profiles").select("id").eq("id",user.id)
      .eq("account_type",role).eq("stripe_identity_verification_session_id",session.id).maybeSingle();
    if(readError)return reply({error:"Unable to confirm the verification session."},500);
    if(!current)return reply({error:"Verification session changed. Try again."},409);
    if(!hosted)return reply({url:session.url,client_secret:session.client_secret,status:session.status});

    // Do not give the app a web client secret, native key, document, or
    // provider session identifier; the first-party status route is authoritative.
    if(!await native2MediaSessionAllowed(supabase,token,user))
      return reply({error:"An active verified sign-in is required."},403);
    const url=stripeHostedIdentityUrl(session.url);
    if(!url)return reply({error:"Stripe did not provide a secure verification link."},502);
    return reply({status:"requires_input",url});
  }catch{
    // Provider errors can contain request details. Do not log identity credentials.
    console.error("Unable to start Stripe Identity verification.");
    return reply({error:"We could not start secure ID and selfie verification. Please try again."},502);
  }
}

export async function GET(req:Request){
  const token=/^Bearer ([^\s]{1,8192})$/i.exec(req.headers.get("authorization")??"")?.[1];
  if(!token)return NextResponse.json({error:"Authentication required"},{status:401});

  const supabase=getSupabase(token);
  const {data:{user},error:userError}=await supabase.auth.getUser(token);
  if(userError||!user)return NextResponse.json({error:"Invalid session"},{status:401});

  // The provider session pointer is private: authenticated clients cannot select it.
  // Use the server client only after verifying the bearer, and scope it to that user.
  const admin=getAdminSupabase();
  const {data:profile,error:profileLookupError}=await admin.from("profiles")
    .select("account_type,stripe_identity_verification_session_id")
    .eq("id",user.id).maybeSingle();

  if(profileLookupError){
    console.error("Identity profile lookup failed.");
    return NextResponse.json({error:"Unable to check your identity verification right now."},{status:500});
  }
  if(!profile || !["player","coach"].includes(profile.account_type || ""))
    return NextResponse.json({error:"Only player and coach accounts can check identity verification."},{status:403});
  if(!profile.stripe_identity_verification_session_id)
    return NextResponse.json({status:"not_started",verified:false},{headers:{"Cache-Control":"private, no-store"}});

  // A verified caller with no saved provider session can receive not_started
  // without provider configuration. Existing sessions still fail closed.
  if(!process.env.STRIPE_SECRET_KEY)return NextResponse.json({error:"Identity verification is not configured yet."},{status:503});
  if(!stripeIdentityModeConfigured())return NextResponse.json({error:"Identity verification is temporarily unavailable while payment configuration is verified."},{status:503});

  // Never trust a session ID stored on the profile by itself. Confirm that the
  // server-side session registry binds this exact Stripe session to this user.
  const {data:savedSession,error:savedSessionError}=await admin
    .from("identity_verification_sessions")
    .select("user_id")
    .eq("stripe_session_id",profile.stripe_identity_verification_session_id)
    .maybeSingle();
  if(savedSessionError){
    console.error("Identity session ownership lookup failed.");
    return NextResponse.json({error:"Unable to verify identity session ownership."},{status:500});
  }
  if(!savedSession || savedSession.user_id!==user.id){
    console.error("Identity session owner mismatch.");
    return NextResponse.json({error:"Identity verification session does not belong to this account."},{status:403});
  }

  const stripe=new Stripe(process.env.STRIPE_SECRET_KEY);
  let session:Stripe.Identity.VerificationSession;
  try{
    session=await stripe.identity.verificationSessions.retrieve(profile.stripe_identity_verification_session_id);
  }catch{
    console.error("Stripe Identity status lookup failed.");
    return NextResponse.json({error:"Unable to check your identity verification right now."},{status:502});
  }

  // Bind the Stripe object itself to the authenticated account and its role,
  // even if the local profile pointer or session registry is inconsistent.
  if(
    session.id!==profile.stripe_identity_verification_session_id ||
    session.livemode!==(process.env.VERCEL_ENV==="production") ||
    session.type!=="document" || session.options?.document?.require_matching_selfie!==true ||
    session.client_reference_id!==user.id ||
    session.metadata?.user_id!==user.id ||
    session.metadata?.hoopcheck_role!==profile.account_type
  ){
    console.error("Stripe Identity session metadata owner mismatch.");
    return NextResponse.json({error:"Identity verification session does not match this account."},{status:403});
  }

  const status=session.status||"requires_input";
  const verified=status==="verified";

  const {data:updatedProfile,error:profileError}=await admin.from("profiles").update({
    identity_verification_status:verified?"verified":status,
    ...(verified && profile.account_type==="player" ? {player_verified:true,player_verified_at:new Date().toISOString()} : {}),
    ...(verified && profile.account_type==="coach" ? {coach_verified:true,coach_verified_at:new Date().toISOString()} : {})
  }).eq("id",user.id).eq("account_type",profile.account_type)
    .eq("stripe_identity_verification_session_id",session.id).select("id").maybeSingle();

  if(profileError){
    console.error("Identity status profile update failed.");
    return NextResponse.json({error:"Verification completed but HoopCheck could not update your player badge."},{status:500});
  }

  if(!updatedProfile)return NextResponse.json({error:"Verification session changed. Please check again."},{status:409,headers:{"Cache-Control":"no-store"}});

  const {error:sessionUpdateError}=await admin.from("identity_verification_sessions").update({
    status,
    updated_at:new Date().toISOString(),
    completed_at:verified?new Date().toISOString():null
  }).eq("stripe_session_id",session.id).eq("user_id",user.id);

  if(sessionUpdateError){
    console.error("Identity session status update failed.");
    return NextResponse.json({error:"Verification status was checked but HoopCheck could not save the session status."},{status:500});
  }

  return NextResponse.json({status,verified},{headers:{"Cache-Control":"private, no-store"}});
}
