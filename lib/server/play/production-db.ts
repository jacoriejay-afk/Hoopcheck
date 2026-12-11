import "server-only";
import type {SealedPurchase} from "./token-vault";
/** Minimal structural slice of the service-role Supabase client this
 * adapter uses (rpc + one claims read). The real client from appleRequest
 * satisfies it; tests can inject an in-memory driver with the same shape. */
export type PlayProductionDbClient={
 rpc(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:unknown}>;
 from(table:string):{select(cols:string):{eq(k:string,v:string):{eq(k:string,v:string):{maybeSingle():Promise<{data:{owner_id:string;product_id:string;base_plan_id:string;fingerprint:string}|null;error:unknown}>}}}};
};
type Bound={owner:string;sessionId:string;accountId:string;productId:string;basePlanId:string;priceMicros:string;currency:string};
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
   const v=await rpc("play_issue_production_intent",{p_owner:b.owner,p_session:b.sessionId,p_account:b.accountId,p_product:b.productId,p_plan:b.basePlanId,p_price:b.priceMicros,p_currency:b.currency});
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
  async lookup(fingerprint:string):Promise<{owner:string;productId:string;basePlanId:string;fingerprint:string}|null>{
   if(!hex.test(fingerprint))throw Error("Invalid fingerprint");
   const {data,error}=await db.from("play_purchase_claims").select("owner_id,product_id,base_plan_id,fingerprint").eq("environment","production").eq("fingerprint",fingerprint).maybeSingle();
   if(error)throw Error("Play production database unavailable");
   if(!data)return null;
   if(!uuid.test(data.owner_id)||data.fingerprint!==fingerprint)throw Error("Invalid ownership record");
   return {owner:data.owner_id,productId:data.product_id,basePlanId:data.base_plan_id,fingerprint};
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
