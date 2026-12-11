import "server-only";
import type {SealedPurchase} from "./token-vault";
import type {PlayReplacementFulfillment} from "./production-replacement";
/** Minimal structural slice of the service-role Supabase client this
 * adapter uses (rpc + one claims read). The real client from appleRequest
 * satisfies it; tests can inject an in-memory driver with the same shape. */
export type PlayProductionDbClient={
 rpc(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:unknown}>;
 from(table:string):{select(cols:string):{eq(k:string,v:string):{eq(k:string,v:string):{maybeSingle():Promise<{data:{owner_id:string;product_id:string;base_plan_id:string;fingerprint:string;account_id:string;credential_version:number;credential_envelope:string}|null;error:unknown}>}}}};
};
type Bound={owner:string;sessionId:string;accountId:string;productId:string;basePlanId:string;priceMicros:string;currency:string;region?:string|null};
type Intent=Bound&{intentId:string;expiresAt:number};
type Receipt={scope:"production";owner:string;fingerprint:string;productId:string;basePlanId:string;generation:number;expiresAt:string;committed:true};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const hex=/^[a-f0-9]{64}$/;
/** ER-2 production DB adapter over the service-role client, backed solely
 * by the SECURITY DEFINER functions in migration 20261210150000
 * (play_purchase_intents / play_purchase_claims / play_fulfillments /
 * play_memberships). Every function is gated server-side on
 * play_billing_config(enabled, environment='production'); this adapter has
 * no fallback: any RPC error or malformed receipt throws, and callers fail
 * closed. Raw purchase tokens never reach the database — only the vault
 * fingerprint and sealed envelope from token-vault.ts. */
export function createPlayProductionAdapters(db:PlayProductionDbClient,enabled:()=>boolean){
 const rpc=async(name:string,args:Record<string,unknown>)=>{
  if(!enabled())throw Error("Play production database unavailable");
  const {data,error}=await db.rpc(name,args);
  if(error)throw Error("Play production database unavailable");
  return data as unknown;
 };
 return {
  async issue(b:Bound){
   const v=await rpc("play_issue_production_intent",{p_owner:b.owner,p_session:b.sessionId,p_account:b.accountId,p_product:b.productId,p_plan:b.basePlanId,p_price:b.priceMicros,p_currency:b.currency,p_region:b.region??null});
   if(v===null)return null;
   if(!record(v)||typeof v.intentId!=="string"||!uuid.test(v.intentId)||typeof v.expiresAt!=="number"||!Number.isSafeInteger(v.expiresAt))throw Error("Invalid intent receipt");
   return {intentId:v.intentId,expiresAt:v.expiresAt};
  },
  async consume(i:Intent){
   return await rpc("play_consume_production_intent",{p_id:i.intentId,p_owner:i.owner,p_session:i.sessionId,p_account:i.accountId,p_product:i.productId,p_plan:i.basePlanId,p_price:i.priceMicros,p_currency:i.currency,p_expiry_ms:i.expiresAt})===true;
  },
  /** Idempotent token claim: a fingerprint is claimed exactly once.
   * Replays by the same owner/product return "already_claimed" and flow
   * into the idempotent fulfill RPC — never a second grant. */
  async claimBound(owner:string,accountId:string,product:{productId:string;basePlanId:string},sealed:SealedPurchase,intentId:string|null){
   const v=await rpc("play_claim_production_purchase",{p_owner:owner,p_account:accountId,p_fingerprint:sealed.fingerprint,p_version:sealed.version,p_envelope:sealed.envelope,p_product:product.productId,p_plan:product.basePlanId,p_intent:intentId});
   if(v==="claimed"||v==="already_claimed"||v==="foreign_owner"||v==="catalog_conflict"||v==="retry")return v;
   throw Error("Invalid claim result");
  },
  async lookup(fingerprint:string):Promise<{owner:string;productId:string;basePlanId:string;fingerprint:string;accountId:string;credentialVersion:number;credentialEnvelope:string}|null>{
   if(!hex.test(fingerprint))throw Error("Invalid fingerprint");
   const {data,error}=await db.from("play_purchase_claims").select("owner_id,product_id,base_plan_id,fingerprint,account_id,credential_version,credential_envelope").eq("environment","production").eq("fingerprint",fingerprint).maybeSingle();
   if(error)throw Error("Play production database unavailable");
   if(!data)return null;
   if(!uuid.test(data.owner_id)||data.fingerprint!==fingerprint||!hex.test(data.account_id)||data.credential_version!==1||typeof data.credential_envelope!=="string")throw Error("Invalid ownership record");
   return {owner:data.owner_id,productId:data.product_id,basePlanId:data.base_plan_id,fingerprint,accountId:data.account_id,credentialVersion:data.credential_version,credentialEnvelope:data.credential_envelope};
  },
  /** H1: the region of record (migration 20261211120000). Read by the
   * approvedRegion resolver; written only by recordRegion below, which
   * the runtime calls after a server-verified purchase fulfills. Both
   * are inert (null / false) while play_billing_config is disabled. */
  async regionOfRecord(owner:string):Promise<string|null>{
   const v=await rpc("play_region_of_record",{p_owner:owner});
   return typeof v==="string"&&/^[A-Z]{2}$/.test(v)?v:null;
  },
  async recordRegion(owner:string,region:string):Promise<boolean>{
   if(!/^[A-Z]{2}$/.test(region))return false;
   return await rpc("play_record_region_of_record",{p_owner:owner,p_region:region})===true;
  },
  /** H1 fulfillment gate input: the region bound to an intent at issue
   * time (the region whose catalog produced the accepted quote). */
  async intentRegion(intentId:string,owner:string):Promise<string|null>{
   const v=await rpc("play_get_production_intent_region",{p_intent:intentId,p_owner:owner});
   return typeof v==="string"&&/^[A-Z]{2}$/.test(v)?v:null;
  },
  /** H2: the atomic replacement fulfillment (migration 20261211120000).
   * One transaction: fork checks, exactly-once successor claim,
   * successor receipt + grant, predecessor retirement, supersession
   * record. Conflict outcomes write nothing. */
  async fulfillReplacement(owner:string,accountId:string,product:{productId:string;basePlanId:string},sealed:SealedPurchase,previousFingerprint:string,expiresAt:string):Promise<PlayReplacementFulfillment>{
   const v=await rpc("play_fulfill_production_replacement",{p_owner:owner,p_account:accountId,p_new_fingerprint:sealed.fingerprint,p_version:sealed.version,p_envelope:sealed.envelope,p_product:product.productId,p_plan:product.basePlanId,p_previous_fingerprint:previousFingerprint,p_expires_at:expiresAt});
   if(!record(v)||typeof v.outcome!=="string")throw Error("Invalid replacement result");
   if(v.outcome==="fulfilled"||v.outcome==="already_fulfilled"){
    const r=v.receipt;
    if(!record(r)||r.owner!==owner||r.fingerprint!==sealed.fingerprint||r.productId!==product.productId||r.basePlanId!==product.basePlanId||typeof r.generation!=="number"||!Number.isSafeInteger(r.generation)||r.generation<=0||r.expiresAt!==expiresAt)throw Error("Invalid replacement receipt");
    return {outcome:v.outcome,receipt:{scope:"production" as const,owner,fingerprint:sealed.fingerprint,productId:product.productId,basePlanId:product.basePlanId,generation:r.generation,expiresAt,committed:true as const}};
   }
   if(v.outcome==="fork_conflict"||v.outcome==="foreign_owner"||v.outcome==="catalog_conflict"||v.outcome==="predecessor_not_claimable"||v.outcome==="retry")return {outcome:v.outcome};
   throw Error("Invalid replacement result");
  },
  /** Single-transaction grant: inserts the immutable fulfillment receipt
   * for this generation and upserts the play_memberships source row
   * against the claim. Re-calling with the same expiry returns the same
   * receipt (same generation) — replay cannot double-fulfill. */
  async fulfill(owner:string,product:{productId:string;basePlanId:string},sealed:SealedPurchase,expiresAt:string):Promise<Receipt|null>{
   const v=await rpc("play_fulfill_production_purchase",{p_owner:owner,p_fingerprint:sealed.fingerprint,p_expires_at:expiresAt});
   if(v===null)return null;
   if(!record(v)||v.owner!==owner||v.fingerprint!==sealed.fingerprint||v.productId!==product.productId||v.basePlanId!==product.basePlanId||typeof v.generation!=="number"||!Number.isSafeInteger(v.generation)||v.generation<=0||v.expiresAt!==expiresAt)throw Error("Invalid fulfillment receipt");
   return {scope:"production",owner,fingerprint:sealed.fingerprint,productId:product.productId,basePlanId:product.basePlanId,generation:v.generation,expiresAt,committed:true};
  },
  async confirm(receipt:Receipt){
   return await rpc("play_confirm_production_fulfillment",{p_fingerprint:receipt.fingerprint,p_owner:receipt.owner,p_generation:receipt.generation,p_expires_at:receipt.expiresAt})===true;
  },
  async reconcile(receipt:Receipt){
   return await rpc("play_reconcile_production_purchase",{p_fingerprint:receipt.fingerprint,p_owner:receipt.owner,p_generation:receipt.generation,p_expires_at:receipt.expiresAt})===true;
  },
  async reserveReplacement(owner:string,session:string,intent:string,previousFingerprint:string,accountId:string){
   const v=await rpc("play_reserve_production_replacement",{p_owner:owner,p_session:session,p_intent:intent,p_previous:previousFingerprint,p_account:accountId});
   return v==="charge_full_price"||v==="without_proration"?v:null;
  },
 };
}
export type PlayProductionDb=ReturnType<typeof createPlayProductionAdapters>;
