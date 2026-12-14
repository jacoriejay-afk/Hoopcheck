import {playProduct, type PlayProduct} from "./play-products";
/** Interprets a trusted server-to-server subscriptionsv2 response only.
 * No API route, no payment acknowledgement, no entitlement grant or storage.
 * Eligible means a candidate for additional ownership/persistence checks. */
type Decision={state:"invalid"|"unsupported"|"inactive"|"pending_ack"|"eligible_for_reconciliation";product?:PlayProduct;expiresAt?:string};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const validAccount=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const expiry=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,19)===v.slice(0,19);
export function classifyPlaySubscription(payload:unknown,expectedAccount:unknown,environment:"test"|"production",now=Date.now()):Decision{
 if(!obj(payload)||!validAccount(expectedAccount)||!Number.isFinite(now)||(environment!=="test"&&environment!=="production"))return {state:"invalid"};
 if(!obj(payload.externalAccountIdentifiers)||payload.externalAccountIdentifiers.obfuscatedExternalAccountId!==expectedAccount)return {state:"invalid"};
 // A testPurchase object is present for a license-test purchase only.
 if((environment==="test"&&!obj(payload.testPurchase))||(environment==="production"&&Object.hasOwn(payload,"testPurchase")))return {state:"invalid"};
 // Replacement chains, multiple items, add-ons, prepaid plans and offers
 // require explicit reconciliation. No optimistic access from these shapes.
 if(Object.hasOwn(payload,"linkedPurchaseToken")||!Array.isArray(payload.lineItems)||payload.lineItems.length!==1)return {state:"unsupported"};
 const item:unknown=payload.lineItems[0];
 if(!obj(item)||!obj(item.offerDetails)||!obj(item.autoRenewingPlan)||Object.hasOwn(item,"prepaidPlan")||Object.hasOwn(item.offerDetails,"offerId"))return {state:"unsupported"};
 const product=playProduct(item.productId,item.offerDetails.basePlanId);
 if(!product||!expiry(item.expiryTime))return {state:"invalid"};
 const expiresAt=item.expiryTime;
 const state=payload.subscriptionState;
 if(state!=="SUBSCRIPTION_STATE_ACTIVE"&&state!=="SUBSCRIPTION_STATE_IN_GRACE_PERIOD"&&state!=="SUBSCRIPTION_STATE_CANCELED"){
  if(environment==="production"&&state!=="SUBSCRIPTION_STATE_EXPIRED")return {state:"unsupported"};
  return environment==="production"?{state:"inactive",product,expiresAt}:{state:"inactive"};
 }
 if(Date.parse(expiresAt)<=now)return environment==="production"?{state:"inactive",product,expiresAt}:{state:"inactive"};
 if(payload.acknowledgementState==="ACKNOWLEDGEMENT_STATE_PENDING")return {state:"pending_ack",product,expiresAt};
 if(payload.acknowledgementState!=="ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED")return {state:"invalid"};
 return {state:"eligible_for_reconciliation",product,expiresAt};
}

/** The payload's regionCode: Google's ISO 3166-1 alpha-2 billing
 * country/region of the user at the time the subscription was granted
 * (SubscriptionPurchaseV2). Server-response data only; anything malformed
 * is treated as absent (callers fail closed on absence). */
export function playPayloadRegionCode(payload:unknown):string|null{
 if(!obj(payload))return null;
 const region=payload.regionCode;
 return typeof region==="string"&&/^[A-Z]{2}$/.test(region)?region:null;
}

// ER-2 H2 (owner decision, 2026-12-11): production linked-token
// classification. The production counterpart of
// classifyPlayRuntimeSubscription below: the plain production classifier
// keeps rejecting linked tokens, and this dedicated path is the ONLY way
// a linked payload becomes a candidate — it surfaces the predecessor's
// fingerprint (rule 2: the link is attested by Google's server-side
// record, never asserted by the client) plus the raw provider state for
// the classifier's state-sanity rule. A candidate is not a grant: the
// five-rule classifier in production-replacement.ts decides.
export function classifyPlayProductionLinkedSubscription(payload:unknown,expectedAccount:unknown,token:string,fingerprint:(token:string)=>string,now=Date.now()):Decision&{previousFingerprint?:string;providerState?:string}{
 if(!obj(payload)||!Object.hasOwn(payload,"linkedPurchaseToken"))return classifyPlaySubscription(payload,expectedAccount,"production",now);
 const previous=payload.linkedPurchaseToken;
 if(typeof previous!=="string"||!/^[A-Za-z0-9._~-]{16,4096}$/.test(previous)||previous===token)return {state:"unsupported"};
 const copy={...payload};delete copy.linkedPurchaseToken;
 const result=classifyPlaySubscription(copy,expectedAccount,"production",now);
 if(result.state!=="pending_ack"&&result.state!=="eligible_for_reconciliation")return result;
 let digest:string;
 try{digest=fingerprint(previous);}catch{return {state:"unsupported"};}
 if(!validAccount(digest)||digest===fingerprint(token))return {state:"unsupported"};
 const providerState=typeof payload.subscriptionState==="string"?payload.subscriptionState:undefined;
 return {...result,previousFingerprint:digest,providerState};
}

// Dedicated sandbox runtime path. The existing public read-only classifier
// continues to reject linked tokens. A linked fingerprint is only a candidate
// for the durable same-owner replacement transaction, not an access grant.
export function classifyPlayRuntimeSubscription(payload:unknown,expectedAccount:string,token:string,fingerprint:(token:string)=>string,now=Date.now()):Decision&{previousFingerprint?:string}{
 if(!obj(payload)||!Object.hasOwn(payload,"linkedPurchaseToken"))return classifyPlaySubscription(payload,expectedAccount,"test",now);
 const previous=payload.linkedPurchaseToken;
 if(typeof previous!=="string"||! /^[A-Za-z0-9._~-]{16,4096}$/.test(previous)||previous===token)return {state:"unsupported"};
 const copy={...payload};delete copy.linkedPurchaseToken;
 const result=classifyPlaySubscription(copy,expectedAccount,"test",now);
 if(result.state!=="pending_ack"&&result.state!=="eligible_for_reconciliation")return result;
 const digest=fingerprint(previous);
 if(!validAccount(digest)||digest===fingerprint(token))return {state:"unsupported"};
 return {...result,previousFingerprint:digest};
}

// Metadata is separate from eligibility: unknown renewal intent never implies
// cancellation or an additional access period. Provider timestamps are trusted
// only after the account and test-purchase classifier passes.
export type PlayLifecycle={providerState:string;autoRenewEnabled:boolean|null;periodEnd:string|null};
export function playLifecycle(payload:unknown,decision:Decision):PlayLifecycle|null{
 if(!obj(payload)||!["inactive","pending_ack","eligible_for_reconciliation"].includes(decision.state))return null;
 const state=payload.subscriptionState;
 if(typeof state!=="string"||!["SUBSCRIPTION_STATE_ACTIVE","SUBSCRIPTION_STATE_IN_GRACE_PERIOD","SUBSCRIPTION_STATE_CANCELED","SUBSCRIPTION_STATE_EXPIRED","SUBSCRIPTION_STATE_PENDING","SUBSCRIPTION_STATE_PAUSED","SUBSCRIPTION_STATE_ON_HOLD","SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED"].includes(state))return null;
 const item=Array.isArray(payload.lineItems)&&payload.lineItems.length===1?payload.lineItems[0]:null;
 if(!obj(item)||!obj(item.autoRenewingPlan)||!expiry(item.expiryTime))return null;
 const renew=item.autoRenewingPlan.autoRenewEnabled;
 if(typeof renew!=="boolean"&&renew!==undefined)return null;
 if(state==="SUBSCRIPTION_STATE_CANCELED"&&renew===true)return null;
 return {providerState:state,autoRenewEnabled:typeof renew==="boolean"?renew:null,periodEnd:item.expiryTime};
}

/** A fresh, authenticated Provider read of an existing purchase, including
 * linked successors. Unlike purchase fulfillment this does not interpret an
 * event or establish ownership; the worker must match the existing claim. */
export function observeProductionPlayLifecycle(payload:unknown,expectedAccount:string,now=Date.now()){
 if(!obj(payload)||!validAccount(expectedAccount)||!Number.isFinite(now)||
   !obj(payload.externalAccountIdentifiers)||payload.externalAccountIdentifiers.obfuscatedExternalAccountId!==expectedAccount||
   Object.hasOwn(payload,"testPurchase")||!Array.isArray(payload.lineItems)||payload.lineItems.length!==1)return null;
 const item:unknown=payload.lineItems[0];
 if(!obj(item)||!obj(item.offerDetails)||!obj(item.autoRenewingPlan)||Object.hasOwn(item,"prepaidPlan")||
   Object.hasOwn(item.offerDetails,"offerId")||!expiry(item.expiryTime))return null;
 const product=playProduct(item.productId,item.offerDetails.basePlanId),state=payload.subscriptionState;
 if(!product||payload.acknowledgementState!=="ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED")return null;
 const autoRenew=item.autoRenewingPlan.autoRenewEnabled;
 if((autoRenew!==undefined&&typeof autoRenew!=="boolean")||(state==="SUBSCRIPTION_STATE_CANCELED"&&autoRenew===true))return null;
 const paid=state==="SUBSCRIPTION_STATE_ACTIVE"||state==="SUBSCRIPTION_STATE_IN_GRACE_PERIOD"||state==="SUBSCRIPTION_STATE_CANCELED";
 if(!paid&&state!=="SUBSCRIPTION_STATE_EXPIRED"&&state!=="SUBSCRIPTION_STATE_ON_HOLD"&&state!=="SUBSCRIPTION_STATE_PAUSED")return null;
 return {productId:product.productId,basePlanId:product.basePlanId,
   state:paid&&Date.parse(item.expiryTime)>now?"entitled" as const:"inactive" as const,
   periodEnd:item.expiryTime,autoRenew:state==="SUBSCRIPTION_STATE_CANCELED"?false:typeof autoRenew==="boolean"?autoRenew:null};
}
