import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseEffectiveMembership } from "../../billing/membership";
import { appleServices,AppleBillingError } from "./proofs";
import { refreshAppleMemberships } from "./service";
import {type ReviewWrites,requireReviewWriter} from "./review-operation";
import { reviewAdmission, reviewBillingRead } from "./review-admission";
export async function readEffectiveMembership(scoped:SupabaseClient,db:SupabaseClient,user:string,writer?:ReviewWrites) {
  writer=requireReviewWriter(writer);
  let review:ReturnType<typeof reviewAdmission>;
  try {
    review=reviewAdmission(process.env);
    if(review && review.owner!==user)throw Error("Wrong review owner");
  } catch { throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable."); }
  const config=await db.from("apple_billing_config").select("enabled,environment").eq("singleton",true).maybeSingle();
  if(config.error || !config.data || typeof config.data.enabled!=="boolean" || (config.data.enabled && !["Sandbox","Production"].includes(config.data.environment)))throw new AppleBillingError("membership_unverified",503,"Membership could not be verified. Try again later.");
  if(review && (config.data.enabled!==true || config.data.environment!=="Sandbox"))throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable.");
  if(config.data.enabled && config.data.environment){
    const sources=await db.from("apple_memberships").select("verified_at").eq("user_id",user).eq("environment",config.data.environment).order("signed_at",{ascending:false}).limit(21);
    if(sources.error || (sources.data?.length??0)>20)throw new AppleBillingError("membership_unverified",503,"Membership could not be verified. Try again later.");
    if(sources.data?.some(source=>!Number.isFinite(Date.parse(source.verified_at)) || Date.parse(source.verified_at)<Date.now()-86400000))await refreshAppleMemberships(db,user,appleServices(),false,writer);
  }
  const membership=review
    ? await reviewBillingRead(scoped,"membership")
    : await scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,provider").eq("user_id",user).maybeSingle();
  if(membership.error)throw new AppleBillingError("membership_unverified",503,"Membership could not be verified. Try again later.");
  try {
    if(writer)await writer.verify();
    const row=parseEffectiveMembership(membership.data);
    if(review && review.expiresAt<=Date.now())throw Error("Review enrollment expired");
    if(row===null)return null;
    if(review && row.provider!=="apple")throw Error("Non-Apple review projection");
    return {plan:row.plan,status:row.status,access_status:row.access_status,current_period_end:row.current_period_end,cancel_at_period_end:row.cancel_at_period_end,billing_interval:row.billing_interval,provider:row.provider};
  } catch { throw new AppleBillingError("membership_unverified",503,"Membership could not be verified. Try again later."); }
}
