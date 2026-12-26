import { createClient } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../../../../../lib/auth/mfa-core";
import { readReviewSession } from "../../../../../lib/auth/apple-review-context";
import { confirmReviewRequest, reviewAdmission, reviewCohortFor, requireReviewDatabaseKey } from "../../../../../lib/server/apple/review-admission";
import { issueVerifiedReviewCohort, verifyReviewCohort } from "../../../../../lib/server/apple/review-cohort-proof";

export const dynamic="force-dynamic";
const reply=(body:unknown,status:number)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
const deny=()=>reply({error:"The isolated review cohort is unavailable."},403);

// No service-role client or provider integration. The exact enrolled ordinary
// account must prove its genuine isolated Auth session and MFA, and the active
// session RPC must succeed. This route is disabled unless BOTH separate server
// review switches are configured; no native selector is exposed.
export async function POST(request:Request) {
  try {
    const admission=reviewAdmission(process.env);
    if(!admission)return deny();
    const cohort=reviewCohortFor(admission,process.env);
    const url=new URL(request.url);
    if(url.origin!==admission.context.api || url.pathname!=="/api/mobile/review/cohort" ||
        url.search || url.hash || url.username || url.password)return deny();
    const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
    const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    // No body/owner hint, receipt, tier or alternate auth material accepted.
    if(!token||!key||request.body!==null||request.signal.aborted)return deny();
    requireReviewDatabaseKey(admission,key,"publishable");
    const session=readReviewSession(admission.context,token);
    if(session.owner!==admission.owner)return deny();
    const scoped=createClient(admission.context.database,key,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data,error}=await scoped.auth.getUser(token);
    if(error||!data.user||!data.user.email_confirmed_at||data.user.is_anonymous===true||
       assuranceForVerifiedUser(token,data.user).required||request.signal.aborted)return deny();
    confirmReviewRequest(admission,session,data.user.id,token);
    const active=await scoped.rpc("confirm_active_account_session");
    if(active.error||active.data!==true||request.signal.aborted)return deny();
    const role=await scoped.rpc("get_current_user_admin_role");
    if(role.error||role.data!==null||request.signal.aborted)return deny();
    // Read current approval and generation again after awaits; fail closed if
    // changed while issuing. The token never confers data access by itself.
    const current=reviewAdmission(process.env);
    if(!current)return deny();
    const currentCohort=reviewCohortFor(current,process.env);
    if(currentCohort.generation!==cohort.generation||!currentCohort.key.equals(cohort.key)||
       current.context.issuer!==admission.context.issuer||current.context.api!==admission.context.api||
       current.expiresAt!==admission.expiresAt)return deny();
    confirmReviewRequest(current,session,data.user.id,token);
    const proof=issueVerifiedReviewCohort(currentCohort,session);
    const issued=verifyReviewCohort(currentCohort,session,proof);
    // The private registry must bind this exact generation/session/proof
    // expiry using real signed caller Auth. Missing/disabled/revoked broker
    // is denial, never issuance with a client-only HMAC substitute.
    const bound=await scoped.rpc("app_review_bind_session_lease",{p_proof:proof});
    if(bound.error||bound.data!==true||request.signal.aborted)return deny();
    const lease=await scoped.rpc("app_review_has_session_lease",{p_generation:currentCohort.generation,p_expires_at_ms:issued.expiresAt});
    if(lease.error||lease.data!==true||request.signal.aborted)return deny();
    const finalAdmission=reviewAdmission(process.env);
    if(!finalAdmission)return deny();
    const finalCohort=reviewCohortFor(finalAdmission,process.env);
    confirmReviewRequest(finalAdmission,session,data.user.id,token);
    verifyReviewCohort(finalCohort,session,proof);
    return reply({proof,owner:session.owner,session:session.session},200);
  }catch{return deny();}
}
