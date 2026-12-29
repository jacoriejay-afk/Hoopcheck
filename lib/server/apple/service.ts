import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { stripeMatchesDeployment } from "../../stripe-key-mode";
import { createHash } from "node:crypto";
import { assuranceForVerifiedUser } from "../../auth/mfa-core";
import { APPLE_PRODUCTS, appleProduct, canPurchaseAppleMembership } from "../../billing/apple-products";
import { appleServices, AppleBillingError, type AppleServices } from "./proofs";
import { reviewAdmission, reviewRequestSession, confirmReviewRequest, reviewWriteOwner, requireReviewRequestProof, requireReviewDatabaseKey, requireReviewSessionLease, reviewBillingRead } from "./review-admission";
import {reviewWrites,requireReviewWriter,type ReviewWrites} from "./review-operation";
export async function appleRequest(request: Request, requireConfirmedEmail=true) {
  const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!token) throw new AppleBillingError("sign_in",401,"Sign in to manage membership.");
  if(!url || !key || !secret) throw new AppleBillingError("apple_configuration",503,"Membership verification is unavailable.");
  // For the explicitly enrolled isolated reviewer only, fence the request
  // before sending any token to Auth. Ordinary QA and production are unchanged.
  let review: ReturnType<typeof reviewAdmission>;
  let anchor: ReturnType<typeof reviewRequestSession> | null=null;
  try {
    review=reviewAdmission(process.env);
    if(review) { anchor=reviewRequestSession(review,request.url,token);requireReviewRequestProof(review,request,anchor);requireReviewDatabaseKey(review,key,"publishable");requireReviewDatabaseKey(review,secret,"service"); }
  } catch { throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable."); }
  const scoped=createClient(url,key,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data,error}=await scoped.auth.getUser(token);
  if(error || !data.user || ((requireConfirmedEmail || review) && !data.user.email_confirmed_at)) throw new AppleBillingError("sign_in",401,"Confirm your email and sign in again.");
  if(data.user.is_anonymous===true) throw new AppleBillingError("account_setup",403,"Finish setting up your HoopCheck account first.");
  const assurance=assuranceForVerifiedUser(token,data.user);
  let claims:{role?:unknown;is_anonymous?:unknown};try{claims=JSON.parse(Buffer.from(token.split('.')[1],"base64url").toString());}catch{throw new AppleBillingError("sign_in",401,"Sign in again.");}
  if(claims.role!=="authenticated" || claims.is_anonymous===true) throw new AppleBillingError("account_setup",403,"Finish setting up your HoopCheck account first.");
  if(assurance.required) throw new AppleBillingError("mfa_required",403,"Verify your authenticator to continue.");
  // Auth.getUser alone cannot prove the session still exists or is not frozen.
  const active=await scoped.rpc("confirm_active_account_session");
  if(active.error || active.data!==true) throw new AppleBillingError("account_unverified",403,"Your account session is unavailable. Sign in again or contact support.");
  if(review && anchor) {
    const role=await scoped.rpc("get_current_user_admin_role");
    if(role.error||role.data!==null) throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable.");
    try { confirmReviewRequest(review,anchor,data.user.id,token); await requireReviewSessionLease(scoped,review,request,anchor); }
    catch { throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable."); }
  }
  const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  return{scoped,db,user:data.user,reviewWriter:review && anchor ? reviewWrites(scoped,review,request,anchor):undefined};
}
function assertAppleReviewOwner(user:string,environment:string) {
  try { reviewWriteOwner(process.env,user,environment); }
  catch { throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable."); }
}
export async function configuredApple(db:SupabaseClient,services:AppleServices) {
  const {data,error}=await db.from("apple_billing_config").select("enabled,environment").eq("singleton",true).maybeSingle();
  if(error || data?.enabled!==true || data.environment!==services.environment) throw new AppleBillingError("apple_configuration",503,"Apple membership is not available yet. Existing memberships are unchanged.");
}
// A verified disabled switch is a normal catalog state, not a signing failure.
// Missing schema/config remains unavailable; never infer disabled from a DB error.
export async function readAppleCatalog(scoped:SupabaseClient,db:SupabaseClient,user:string,servicesFactory:()=>AppleServices=appleServices) {
  const {data,error}=await db.from("apple_billing_config").select("enabled,environment").eq("singleton",true).maybeSingle();
  if(error || !data || typeof data.enabled!=="boolean" || (data.enabled && !["Sandbox","Production"].includes(data.environment))) throw new AppleBillingError("apple_configuration",503,"Apple membership configuration could not be verified. Existing memberships are unchanged.");
  if(!data.enabled) return {owner:user,environment:null,products:[],canPurchase:false,reason:"New Apple purchases are not available yet. Existing memberships are unchanged."};
  return appleCatalog(scoped,db,user,servicesFactory());
}
// A known Play subscription must not be silently replaced by another provider.
 // Expired projections are only clear when the provider observation is recent.
 // Never gate this check on the Play activation switch: disabling a feature
 // does not cancel an existing store subscription.
export async function playPreventsNewCheckout(db:SupabaseClient,user:string,now=Date.now()) {
  const {data,error}=await db.from("play_memberships").select("status,current_period_end,verified_at").eq("user_id",user).limit(21);
  if(error || !Array.isArray(data) || data.length>20) throw new AppleBillingError("membership_unverified",503,"Existing Google Play billing could not be verified. No new purchase was started.");
  for(const row of data){
    const end=Date.parse(row.current_period_end), verified=Date.parse(row.verified_at);
    if(!["active","trialing"].includes(row.status) || !Number.isFinite(end) || !Number.isFinite(verified) || verified>now+300000)
      throw new AppleBillingError("membership_unverified",503,"Existing Google Play billing could not be verified. No new purchase was started.");
    if(end>now)return true;
    if(verified<now-36*60*60*1000 || verified<end)
      throw new AppleBillingError("membership_unverified",503,"Refresh your existing Google Play subscription before starting another purchase.");
  }
  return false;
}
export async function appleCatalog(scoped:SupabaseClient,db:SupabaseClient,user:string,services:AppleServices) {
  assertAppleReviewOwner(user,services.environment);
  await configuredApple(db,services);
  const review=reviewAdmission(process.env);
  const [profile,deletion,stripe,apple,activePlay]=await Promise.all([
    review ? reviewBillingRead(scoped,"profile") : scoped.from("profiles").select("account_type,moderation_status").eq("id",user).maybeSingle(),
    review ? reviewBillingRead(scoped,"deletion") : scoped.from("account_deletion_requests").select("status").eq("user_id",user).in("status",["pending","processing","failed"]).limit(1).maybeSingle(),
    review ? reviewBillingRead(scoped,"stripe") : scoped.from("subscriptions").select("plan,status,access_status,current_period_end,stripe_subscription_id,stripe_customer_id").eq("user_id",user).maybeSingle(),
    db.from("apple_memberships").select("original_transaction_id,status,current_period_end,verified_at").eq("user_id",user).eq("environment",services.environment).order("signed_at",{ascending:false}).limit(20),
    playPreventsNewCheckout(db,user),
  ]);
  if(profile.error || deletion.error || stripe.error || apple.error || !profile.data) throw new AppleBillingError("account_unverified",503,"Your account and membership could not be verified.");
  const role=profile.data.account_type;
  const activeStripe=!!stripe.data?.stripe_subscription_id && ["active","trialing","past_due","unpaid","incomplete","paused"].includes(stripe.data.status);
  const allowed=canPurchaseAppleMembership(role) && !["suspended","banned","removed"].includes(profile.data.moderation_status||"") && !deletion.data;
  const activeApple=(apple.data??[]).some(row=>row.status==="billing_retry" || ["active","trialing"].includes(row.status) && Date.parse(row.current_period_end)>Date.now());
  const products=APPLE_PRODUCTS.filter(product=>!["coach","manager"].includes(role) || product.plan==="premium");
  return{owner:user,environment:services.environment,products,canPurchase:allowed&&!activeStripe&&!activeApple&&!activePlay,
    reason:deletion.data?"Cancel your pending account deletion before purchasing membership.":!allowed?"Native membership purchases are unavailable for this account. Existing membership and restoration rules are unchanged.":activeStripe?"Manage your existing Stripe subscription before starting Apple billing.":activeApple?"Manage your existing Apple membership to change plans.":activePlay?"Manage your existing Google Play subscription before starting Apple billing.":null,
    stripe:stripe.data,apple:apple.data??[]};
}
type StripeHistoryClient=Pick<Stripe,"invoices"|"subscriptions">;
export async function stripeIntroHistory(subscription:{stripe_customer_id?:string|null;stripe_subscription_id?:string|null}|null,client?:StripeHistoryClient,before=Infinity):Promise<"clear"|"paid"|"trial_used"|"unknown"> {
  if(!subscription?.stripe_customer_id)return subscription?.stripe_subscription_id?"unknown":"clear";
  if(!/^cus_[A-Za-z0-9]+$/.test(subscription.stripe_customer_id))return "unknown";
  if(!client){const secret=process.env.STRIPE_SECRET_KEY;if(!secret || !stripeMatchesDeployment(secret))return "unknown";client=new Stripe(secret,{timeout:10000,maxNetworkRetries:0});}
  try{
    let after:string|undefined,complete=false;
    for(let page=0;page<10;page++){
      const invoices=await client.invoices.list({customer:subscription.stripe_customer_id,status:"paid",limit:100,...(after?{starting_after:after}:{})});
      for(const invoice of invoices.data){
        if(!Number.isSafeInteger(invoice.amount_paid)||invoice.amount_paid<0)return "unknown";
        if(invoice.amount_paid>0){
          if(!Number.isFinite(before))return "paid";
          const paidAt=invoice.status_transitions?.paid_at;
          if(!paidAt||!Number.isSafeInteger(paidAt))return "unknown";
          if(paidAt*1000<=before)return "paid";
        }
      }
      if(!invoices.has_more){complete=true;break;}after=invoices.data.at(-1)?.id;if(!after)return "unknown";
    }
    if(!complete)return "unknown";
    after=undefined;
    for(let page=0;page<10;page++){
      const subscriptions=await client.subscriptions.list({customer:subscription.stripe_customer_id,status:"all",limit:100,...(after?{starting_after:after}:{})});
      for(const value of subscriptions.data){
        if(value.trial_start===undefined || (value.trial_start!==null && (!Number.isSafeInteger(value.trial_start)||value.trial_start<=0)))return "unknown";
        if(value.trial_start && value.trial_start*1000<=before)return "trial_used";
      }
      if(!subscriptions.has_more)return "clear";after=subscriptions.data.at(-1)?.id;if(!after)return "unknown";
    }
  }catch{/* Unknown history cannot authorize an introductory offer. */}
  return "unknown";
}
export async function purchaseIntent(scoped:SupabaseClient,db:SupabaseClient,user:string,input:Record<string,unknown>,services:AppleServices=appleServices(),writer?:ReviewWrites) {
  assertAppleReviewOwner(user,services.environment);
  writer=requireReviewWriter(writer);
  const product=appleProduct(input.productId);if(!product)throw new AppleBillingError("apple_product",400,"Choose an available membership product.");
  const catalog=await appleCatalog(scoped,db,user,services);
  if(!catalog.canPurchase)throw new AppleBillingError("apple_purchase_unavailable",409,catalog.reason||"Purchasing is unavailable.");
  if (!catalog.products.some(value=>value.id===product.id)) throw new AppleBillingError("apple_product_restricted",403,"Coach and Team Manager accounts require HoopCheck Premium.");
  const budget=writer ? {error:null,data:await writer.commit(await writer.begin("intent"),null)} : await db.rpc("apple_take_purchase_intent",{p_user:user});
  if(budget.error)throw new AppleBillingError("apple_intent_unverified",503,"Purchase preparation could not be confirmed. Try again later.");
  if(budget.data!==true)throw new AppleBillingError("apple_rate_limit",429,"Too many purchase attempts. Please wait before trying again.");
  const identity=await services.verifyApp(input.signedAppTransaction);
  await refreshAppleMemberships(db,user,services,true,writer);
  // An existing Apple subscription is managed through Apple's subscription UI;
  // starting another source is never an automatic upgrade or double billing.
  const refreshed=await db.from("apple_memberships").select("status,current_period_end").eq("user_id",user).eq("environment",services.environment).limit(21);
  if(refreshed.error || (refreshed.data?.length??0)>20)throw new AppleBillingError("apple_refresh",503,"Apple memberships need verification.");
  for(const membership of refreshed.data??[]){
    if(membership.status==="billing_retry" || ["active","trialing"].includes(membership.status) && Date.parse(membership.current_period_end)>Date.now()) throw new AppleBillingError("apple_already_subscribed",409,"Manage your existing Apple membership to change plans.");
  }
  // Current Apple catalog is paid-only in Sandbox and Production (every
  // product's trialDays is 0). Keep a signed negative for monthly purchases
  // without reserving a trial.
  const allowIntroductoryOffer=false,trialEligibility="ineligible";
  const introductorySignature=product.months===1 ? services.introductorySignature(product.id,false,identity.id) : null;
  if(await playPreventsNewCheckout(db,user))throw new AppleBillingError("apple_purchase_unavailable",409,"Manage your existing Google Play subscription before starting Apple billing.");
  if(writer)await writer.verify();
  return{owner:user,productId:product.id,environment:services.environment,appTransactionID:identity.id,allowIntroductoryOffer,introductorySignature,trialEligibility};
}
export async function synchronizeApple(db:SupabaseClient,user:string,signed:unknown,services:AppleServices=appleServices(),writer?:ReviewWrites) {
  assertAppleReviewOwner(user,services.environment);
  writer=requireReviewWriter(writer);
  const ticket=writer?await writer.begin("record"):undefined;
  await configuredApple(db,services);
  const observed=await services.verifyTransaction(signed,user);
  return persistAppleStatus(db,user,observed,services,writer,ticket);
}
export async function persistAppleStatus(db:SupabaseClient,user:string,observed:Awaited<ReturnType<AppleServices["verifyTransaction"]>>,services:AppleServices,writer?:ReviewWrites,ticket?:Awaited<ReturnType<ReviewWrites["begin"]>>) {
  assertAppleReviewOwner(user,services.environment);
  writer=requireReviewWriter(writer);
  if(writer&&!ticket)throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable.");
  const current=await services.currentStatus(observed.originalTransactionId,user);
  if (current.purchaseDate < observed.purchaseDate || current.transactionId === observed.transactionId && observed.revocationDate && !current.revocationDate && current.status !== 5) throw new AppleBillingError("apple_status_pending",503,"Apple is still updating this purchase. It remains restorable; retry shortly.");
  return saveAppleStatus(db,user,current,observed,services,writer,ticket);
}
async function saveAppleStatus(db:SupabaseClient,user:string,current:Awaited<ReturnType<AppleServices["currentStatus"]>>,observed:Awaited<ReturnType<AppleServices["verifyTransaction"]>>,services:AppleServices,writer?:ReviewWrites,ticket?:Awaited<ReturnType<ReviewWrites["begin"]>>) {
  assertAppleReviewOwner(user,services.environment);
  writer=requireReviewWriter(writer);
  if(current.offerDiscountType==="FREE_TRIAL" && current.status===1 && current.expiresDate>Date.now()){
    if(writer)throw new AppleBillingError("apple_review_unavailable",403,"Review trial processing is unavailable.");
    const history=await db.from("subscriptions").select("stripe_customer_id,stripe_subscription_id").eq("user_id",user).maybeSingle();
    if(history.error)throw new AppleBillingError("apple_trial_unverified",503,"Trial payment history could not be verified.");
    const eligibility=await stripeIntroHistory(history.data,undefined,current.purchaseDate);
    if(eligibility==="unknown")throw new AppleBillingError("apple_trial_unverified",503,"Trial history could not be verified. Retry or restore later; no membership change was confirmed.");
    if(eligibility!=="clear")throw new AppleBillingError("apple_trial_ineligible",403,"The trial is for first-time payers who have not used a trial. Manage your Apple subscription before further charges.");
  }
  assertAppleReviewOwner(user,services.environment);
  const args={p_user:user,p_environment:services.environment,p_original:observed.originalTransactionId,p_current:current,p_observed:observed};
  if(writer&&!ticket)throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable.");
  const result=writer&&ticket?{error:null,data:await writer.commit(ticket,args) as {acknowledged?:boolean;status?:string}}:await db.rpc("apple_record_membership",args);
  if(result.error || result.data?.acknowledged!==true)throw new AppleBillingError("apple_sync_unconfirmed",503,"Membership synchronization could not be confirmed. Restore or retry your purchase.");
  return{acknowledged:true,transactionId:observed.transactionId,status:result.data.status};
}
export async function appleNotification(db:SupabaseClient,signed:string,services:AppleServices=appleServices()) {
  try { const review=reviewAdmission(process.env);if(review)throw Error("Review notification lifecycle held"); }
  catch { throw new AppleBillingError("apple_review_unavailable",403,"The isolated review account is unavailable."); }
  await configuredApple(db,services);
  const notification=await services.verifyNotification(signed);
  if(!/^[a-f0-9-]{36}$/i.test(notification.notificationUUID??""))throw new AppleBillingError("apple_notification",400,"Apple notification could not be verified.");
  // TEST and non-transaction notifications never create a membership source.
  if(notification.data?.signedTransactionInfo){
    const observed=await services.verifyTransaction(notification.data.signedTransactionInfo);
    const owner=observed.appAccountToken.toLowerCase();
    const {data:existing,error}=await db.from("apple_memberships").select("user_id").eq("environment",services.environment).eq("original_transaction_id",observed.originalTransactionId).maybeSingle();
    if(error)throw new AppleBillingError("apple_notification",503,"Apple notification could not be processed.");
    // An unknown owner must be resolved by an authenticated purchase/restore,
    // rather than creating an entitlement for a deleted or unconfirmed account.
    if(existing && existing.user_id!==owner)throw new AppleBillingError("apple_ownership",403,"Apple notification ownership conflict.");
    if(existing)await persistAppleStatus(db,owner,observed,services);
  }
  const noted=await db.rpc("apple_note_notification",{p_id:notification.notificationUUID,p_hash:createHash("sha256").update(signed).digest("hex")});
  if(noted.error)throw new AppleBillingError("apple_notification",503,"Apple notification could not be confirmed.");
  return{received:true};
}

export async function refreshAppleMemberships(db:SupabaseClient,user:string,services:AppleServices=appleServices(),force=false,writer?:ReviewWrites) {
  assertAppleReviewOwner(user,services.environment);
  writer=requireReviewWriter(writer);
  await configuredApple(db,services);
  const result=await db.from("apple_memberships").select("original_transaction_id,verified_at").eq("user_id",user).eq("environment",services.environment).order("signed_at",{ascending:false}).limit(21);
  if(result.error || (result.data?.length??0)>20)throw new AppleBillingError("apple_refresh",503,"Apple memberships need verification. Restore your purchases or contact support.");
  const pending=(result.data??[]).filter(row=>force || Date.parse(row.verified_at)<Date.now()-86400000);
  // Bound parallel Apple requests; a failed batch grants no optimistic access.
  for(let offset=0;offset<pending.length;offset+=3)await Promise.all(pending.slice(offset,offset+3).map(async row=>{
    const ticket=writer?await writer.begin("record"):undefined;
    const current=await services.currentStatus(row.original_transaction_id,user);
    await saveAppleStatus(db,user,current,current,services,writer,ticket);
  }));
}

// Billing-provider transitions must verify existing Apple history, even if an
// old projected expiry or the feature switch would otherwise hide that source.
export async function applePreventsStripeCheckout(db:SupabaseClient,user:string,servicesFactory:()=>AppleServices=appleServices) {
  const owned=await db.from("apple_memberships").select("original_transaction_id").eq("user_id",user).limit(1);
  if(owned.error)throw new AppleBillingError("membership_unverified",503,"Your existing billing could not be verified. No checkout was started.");
  if(!owned.data?.length)return false;
  const services=servicesFactory();
  await refreshAppleMemberships(db,user,services,true);
  const current=await db.from("apple_memberships").select("status,current_period_end").eq("user_id",user).eq("environment",services.environment).limit(21);
  if(current.error || (current.data?.length??0)>20)throw new AppleBillingError("membership_unverified",503,"Apple billing could not be verified. Restore or retry before starting Stripe billing.");
  return(current.data??[]).some(row=>row.status==="billing_retry" || ["active","trialing"].includes(row.status) && Date.parse(row.current_period_end)>Date.now());
}
