import "server-only";
import {playProduct, type PlayProduct} from "../../billing/play-products";
import type {SealedPurchase} from "./token-vault";
type Receipt={scope:"production";owner:string;fingerprint:string;productId:string;basePlanId:string;generation:number;expiresAt:string;committed:true};
type ClaimRecord={owner:string;productId:string;basePlanId:string;fingerprint:string};
export type PlayReplacementFulfillment =
 | {outcome:"fulfilled"|"already_fulfilled";receipt:Receipt}
 | {outcome:"fork_conflict"|"foreign_owner"|"catalog_conflict"|"predecessor_not_claimable"|"retry"};
export type PlayReplacementClassification =
 | {kind:"legitimate_replacement";receipt:Receipt;idempotent:boolean}
 | {kind:"rejected_replay"}
 | {kind:"held_review";reasons:string[]};
/** ER-2 H2 — the five-rule linked-token classifier (owner decision
 * adopted 2026-12-11, hoopcheck-er2-operational-decisions-2026-12-11.md).
 * A linked chain (T_new -> T_old) auto-reconciles as a legitimate
 * replacement only if ALL five rules hold:
 *  1. Same-account chain: T_old has a durable production claim owned by
 *     the same account (checked here against the claim record, and again
 *     inside the atomic fulfillment RPC against the server-derived
 *     account id).
 *  2. Provider-attested link: the predecessor fingerprint was derived
 *     from the linkedPurchaseToken in Google's server-side record for
 *     T_new (verifyLinked). A client-asserted link never reaches this
 *     module: the runtime only calls it with a payload-derived
 *     fingerprint (linkAttested).
 *  3. Allowed replacement pair: (product, base plan) of T_new is an
 *     allowed successor of T_old's pair under the replacement matrix —
 *     every cross-tier move and every same-tier interval move within the
 *     canonical catalog. An identical pair is not a replacement (a
 *     same-pair re-signup chain classifies held_review under the adopted
 *     matrix). The verified regional price leg is enforced where a quote
 *     exists: intent-bound purchases pass the intent consume/region
 *     gates before sync; the catalog identity leg (both pairs are
 *     canonical catalog entries) is enforced here via playProduct.
 *  4. Exactly-once, atomic supersession: fulfillment runs through the
 *     single-transaction RPC (migration 20261211120000): successor
 *     claim, fulfillment receipt + grant, predecessor retirement and the
 *     supersession record land together or not at all. A forked chain
 *     (predecessor already superseded by a different token, or successor
 *     already superseding a different predecessor) is rejected_replay —
 *     a conflict surface, never a second grant. A replay of the same
 *     pair returns the existing receipt (idempotent reconcile-on-launch).
 *  5. State sanity: T_new's verified state is grantable (the shared
 *     production classifier has already decided pending_ack /
 *     eligible_for_reconciliation before this module runs). For T_old:
 *     a merely expired/canceled record is the NORMAL aftermath of a
 *     provider-attested replacement and does not hold the chain; an old
 *     token that fails verification outright (voided/refunded purchases
 *     error or fail account binding at the Developer API) or binds to a
 *     different account holds the chain (supplied as oldState).
 * Everything else is held_review: no grant is made, no supersession is
 * recorded, and T_old's live entitlement is NEVER revoked or modified on
 * the strength of an unproven T_new — this module performs no write of
 * any kind on a held path. */
export function isAllowedPlayReplacementPair(oldPair:{productId:string;basePlanId:string},next:PlayProduct):boolean{
 const old=playProduct(oldPair.productId,oldPair.basePlanId);
 if(!old)return false;
 if(old.productId===next.productId&&old.basePlanId===next.basePlanId)return false;
 return true; // every cross-tier move and every same-tier interval move in the canonical catalog
}
export async function classifyPlayReplacement(deps:{
 lookupClaim(fingerprint:string):Promise<ClaimRecord|null>;
 fulfillReplacement(input:{product:PlayProduct;sealed:SealedPurchase;previousFingerprint:string;expiresAt:string}):Promise<PlayReplacementFulfillment>;
},input:{
 owner:string;product:PlayProduct;expiresAt:string;sealed:SealedPurchase;
 previousFingerprint:string;linkAttested:boolean;
 oldState:"grantable"|"inactive"|"invalid"|"unavailable"|"not_checked";
}):Promise<PlayReplacementClassification>{
 const held=(reasons:string[]):PlayReplacementClassification=>({kind:"held_review",reasons});
 if(!input.linkAttested||!/^[a-f0-9]{64}$/.test(input.previousFingerprint))return held(["link_not_provider_attested"]);
 if(input.sealed.fingerprint===input.previousFingerprint)return held(["self_referential_chain"]);
 const claim=await deps.lookupClaim(input.previousFingerprint).catch(()=>null);
 if(!claim)return held(["predecessor_not_claimed"]);
 if(claim.owner!==input.owner)return held(["cross_account_chain"]);
 if(!isAllowedPlayReplacementPair(claim,input.product))return held(["pair_not_in_replacement_matrix"]);
 if(input.oldState==="invalid")return held(["predecessor_failed_verification"]);
 if(input.oldState==="unavailable"||input.oldState==="not_checked")return held(["predecessor_verification_unavailable"]);
 const result=await deps.fulfillReplacement({product:input.product,sealed:input.sealed,previousFingerprint:input.previousFingerprint,expiresAt:input.expiresAt}).catch(()=>({outcome:"retry" as const}));
 if(result.outcome==="fulfilled")return {kind:"legitimate_replacement",receipt:result.receipt,idempotent:false};
 if(result.outcome==="already_fulfilled")return {kind:"legitimate_replacement",receipt:result.receipt,idempotent:true};
 if(result.outcome==="fork_conflict")return {kind:"rejected_replay"};
 if(result.outcome==="foreign_owner")return held(["successor_claimed_by_another_account"]);
 if(result.outcome==="catalog_conflict")return held(["successor_catalog_conflict"]);
 if(result.outcome==="predecessor_not_claimable")return held(["predecessor_not_claimable"]);
 return held(["fulfillment_unavailable"]);
}
