import "server-only";
import {playProduct,canPurchasePlayProduct} from "../../billing/play-products";
import {playProductionIntentRequest} from "./production-intent-request";
import {reconcileProductionPurchase} from "./production-fulfillment";
import {classifyPlayReplacement} from "./production-replacement";
import type {PlayProductionDb} from "./production-db";
import type {createPlayTokenVault} from "./token-vault";
import type {createPlayProductionVerificationClient} from "./production-verification";
type Session={owner:string;sessionId:string;role:string};
type Quote={productId:string;basePlanId:string;priceMicros:string;currency:string;region?:string;storefrontCountry?:string};
type Provider=ReturnType<typeof createPlayProductionVerificationClient>;
type Receipt={scope:"production";owner:string;fingerprint:string;productId:string;basePlanId:string;generation:number;expiresAt:string;committed:true};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const same=(a:Session,b:Session|null)=>!!b&&a.owner===b.owner&&a.sessionId===b.sessionId&&a.role===b.role;
/** ER-2 production runtime: the production mirror of
 * createDisposablePlayRuntime (disposable-runtime.ts). Differences are
 * deliberate and fail closed:
 *  - environment/outcome strings are production-scoped throughout;
 *  - the provider is the production Developer API client, whose plain
 *    verify() rejects linked purchase tokens; since the H2 decision
 *    (2026-12-11) a linked token is routed to the five-rule classifier
 *    (production-replacement.ts) and reconciles only as a classified
 *    legitimate replacement through the atomic supersession RPC —
 *    never granted optimistically, and held chains leave the old
 *    entitlement untouched; the replacement endpoint additionally
 *    *reserves* a reviewed replacement against the durable claim of
 *    the old token;
 *  - fulfillment goes through the claim path exactly once: claim
 *    (idempotent) -> fulfill RPC (single transaction: immutable receipt +
 *    play_memberships grant) -> re-verify -> acknowledge -> reconcile.
 * Reconcile-on-launch and reconcile-on-purchase are the same sync() entry:
 * the client coordinator calls it from recover()/purchaseUpdated()/
 * foreground() with intentId=null, and after a purchase with the intent. */
export function createPlayProductionRuntime(p:{
 enabled():boolean;authorize(request:Request):Promise<Session|null>;
 catalog(session:Session,hint?:{storefrontCountry?:unknown}):Promise<(Quote&{environment:"production";expiresAt:number})[]>;
 db:PlayProductionDb;vault:ReturnType<typeof createPlayTokenVault>;provider:Provider;
 now():number;
}){
 const auth=async(request:Request)=>{
  if(!p.enabled())return null;
  const s=await p.authorize(request);
  if(!s||!uuid.test(s.owner)||!uuid.test(s.sessionId)||!p.enabled())return null;
  return {...s};
 };
 const accountId=(owner:string)=>p.provider.accountId(owner);
 const fingerprint=(token:string)=>p.vault.fingerprint(token,"production");
 async function verifyOwnedClaim(owner:string,token:string,claim:{productId:string;basePlanId:string}){
  const initial=await p.provider.verify(owner,token);
  // A previously fulfilled replacement can itself be the next predecessor.
  const evidence=initial.state==="unsupported"?await p.provider.verifyLinked(owner,token,fingerprint):initial;
  if(evidence.product?.productId!==claim.productId||evidence.product.basePlanId!==claim.basePlanId)return "invalid";
  if(evidence.state==="inactive")return "inactive";
  if(evidence.state==="eligible_for_reconciliation")return "grantable";
  return "invalid";
 }
 const intentPorts={enabled:p.enabled,authorize:auth,accountId,quote:async(s:Session,q:Quote)=>{
  const rows=await p.catalog(s,q);
  const matches=rows.filter(v=>v.productId===q.productId&&v.basePlanId===q.basePlanId&&v.priceMicros===q.priceMicros&&v.currency===q.currency);
  return matches.length===1?matches[0]:null;
 },issue:p.db.issue,consume:p.db.consume,now:p.now};
 return {
  intent:(request:Request,action:"issue"|"consume")=>playProductionIntentRequest(request,action,intentPorts),
  async reviewReplacement(request:Request,intentId:string,oldToken:string){
   try{
    const s=await auth(request);if(!s||!uuid.test(intentId)||!/^[A-Za-z0-9._~-]{16,4096}$/.test(oldToken))return null;
    const fingerprint=(t:string)=>p.vault.fingerprint(t,"production"),fp=fingerprint(oldToken),claim=await p.db.lookup(fp);
    if(!claim||claim.owner!==s.owner)return null;
    if(await verifyOwnedClaim(s.owner,oldToken,claim)!=="grantable"||!same(s,await auth(request)))return null;
    const mode=await p.db.reserveReplacement(s.owner,s.sessionId,intentId,fp,accountId(s.owner));
    return mode&&same(s,await auth(request))?{owner:s.owner,environment:"production",intentId,oldProduct:claim.productId,mode}:null;
   }catch{return null;}
  },
  async identity(request:Request){try{const s=await auth(request);return s?{owner:s.owner,accountId:accountId(s.owner),environment:"production"}:null;}catch{return null;}},
  /** H2 replacement path: entered only when the plain verify() reports
   * a linked token as "unsupported". The chain is classified by the
   * five-rule classifier; only a legitimate_replacement writes anything
   * (through the atomic supersession RPC). held_review and
   * rejected_replay perform no grant and never touch the predecessor's
   * entitlement. Returns the sync outcome string, or null when the
   * session did not survive re-authorization. */
  async syncReplacement(request:Request,s:Session,productId:string,token:string,intentId:string|null):Promise<string|null>{
   const linked=await p.provider.verifyLinked(s.owner,token,fingerprint);
   if(!linked.previousFingerprint||!linked.previousToken||!linked.product||linked.product.productId!==productId||!canPurchasePlayProduct(s.role,linked.product)||!linked.expiresAt)return "held";
   const product=playProduct(productId,linked.product.basePlanId);
   if(!product||!same(s,await auth(request)))return "held";
   // H1 gate applies to intent-bound replacement purchases too: the
   // verified token's regionCode must equal the intent's bound region.
   if(intentId){
    const expected=await p.db.intentRegion(intentId,s.owner).catch(()=>null);
    if(!linked.regionCode||!expected||linked.regionCode!==expected)return "held";
   }
   // Rule 5 evidence: open the predecessor's sealed claim and verify
   // the old token. A merely inactive (expired/canceled) record is the
   // normal aftermath of a provider-attested replacement; a token that
   // fails verification (voided/refunded, account mismatch) holds.
   let oldState:"grantable"|"inactive"|"invalid"|"unavailable"|"not_checked"="not_checked";
   try{
    const claim=await p.db.lookup(linked.previousFingerprint);
    if(claim&&claim.owner===s.owner){
     const oldToken=p.vault.open({version:1,fingerprint:claim.fingerprint,envelope:claim.credentialEnvelope},s.owner,"production");
     oldState=await verifyOwnedClaim(s.owner,oldToken,claim);
    }
   }catch{oldState="unavailable";}
   if(!same(s,await auth(request)))return null;
   const classification=await classifyPlayReplacement({
    lookupClaim:(fp:string)=>p.db.lookup(fp),
    fulfillReplacement:(i)=>p.db.fulfillReplacement(s.owner,accountId(s.owner),i.product,i.sealed,i.previousFingerprint,i.expiresAt),
   },{owner:s.owner,product,expiresAt:linked.expiresAt,sealed:p.vault.seal(token,s.owner,"production"),previousFingerprint:linked.previousFingerprint,linkAttested:true,oldState});
   if(classification.kind==="rejected_replay")return "held";
   if(classification.kind==="held_review")return "held";
   // Do not let a test, unbound, switched or changed purchase inherit an
   // acknowledgment or confirmation from the durable successor.
   const receipt=classification.receipt;
   const expected={productId:receipt.productId,basePlanId:receipt.basePlanId,expiresAt:receipt.expiresAt,previousFingerprint:linked.previousFingerprint,regionCode:linked.regionCode};
   const sameBinding=(v:Awaited<ReturnType<Provider["verifyLinked"]>>|null)=>v?.product?.productId===expected.productId
    &&v.product.basePlanId===expected.basePlanId&&v.previousFingerprint===expected.previousFingerprint
    &&v.expiresAt===expected.expiresAt&&v.regionCode===expected.regionCode&&Date.parse(expected.expiresAt)>p.now();
   const currentReceipt=async()=>same(s,await auth(request))&&await p.db.confirm(receipt).catch(()=>false);
   if(!await currentReceipt())return "pending_reconciliation";
   const latest=await p.provider.verifyLinked(s.owner,token,fingerprint).catch(()=>null);
   if(!sameBinding(latest))return "pending_reconciliation";
   if(latest?.state==="pending_ack"){
    if(!await p.provider.acknowledgeLinked(s.owner,token,expected,fingerprint,currentReceipt).catch(()=>false))return "pending_acknowledgment";
   }else if(latest?.state!=="eligible_for_reconciliation")return "pending_reconciliation";
   const final=await p.provider.verifyLinked(s.owner,token,fingerprint).catch(()=>null);
   if(final?.state!=="eligible_for_reconciliation"||!sameBinding(final)||!await currentReceipt()||!await p.db.reconcile(receipt).catch(()=>false))return "pending_reconciliation";
   if(!same(s,await auth(request)))return "pending_reconciliation";
   if(final.regionCode)await p.db.recordRegion(s.owner,final.regionCode).catch(()=>false);
   return await same(s,await auth(request))?"production_fulfillment_confirmed":"pending_reconciliation";
  },
  async sync(request:Request,productId:string,token:string,intentId:string|null=null){
   try{
    const s=await auth(request);
    if(!s||typeof token!=="string"||!/^[A-Za-z0-9._~-]{16,4096}$/.test(token)||(intentId!==null&&(typeof intentId!=="string"||!uuid.test(intentId))))return null;
    const first=await p.provider.verify(s.owner,token);
    if(first.state==="unsupported"){
     // The only unsupported shape routed anywhere is a linked token
     // (H2); every other unsupported shape stays held, as before.
     const outcome=await this.syncReplacement(request,s,productId,token,intentId);
     return outcome&&same(s,await auth(request))?{owner:s.owner,environment:"production",outcome,membershipGranted:false}:null;
    }
    if(!first.product||first.product.productId!==productId||!canPurchasePlayProduct(s.role,first.product))return null;
    const product=playProduct(productId,first.product.basePlanId);
    if(!product||!same(s,await auth(request)))return null;
    // H1 fulfillment gate: for an intent-bound purchase, the verified
    // token's regionCode must equal the region bound to the intent (the
    // region whose catalog produced the accepted quote). Absence or
    // mismatch fails closed — the purchase is held for reconciliation,
    // never granted at the quoted region's price, never auto-refunded.
    const intentRegion=intentId?await p.db.intentRegion(intentId,s.owner).catch(()=>null):null;
    if(intentId&&(!intentRegion||first.regionCode!==intentRegion))return {owner:s.owner,environment:"production",outcome:"held",membershipGranted:false};
    const current=async()=>same(s,await auth(request));
    const outcome=await reconcileProductionPurchase({owner:s.owner,role:s.role,productId,basePlanId:product.basePlanId,token},{
     now:p.now,authorize:current,
     verify:async(o,t)=>{
      const verified=await p.provider.verify(o,t);
      return intentRegion&&verified.regionCode!==intentRegion?{state:"invalid"}:verified;
     },
     seal:(t,o,scope)=>p.vault.seal(t,o,scope),
     claim:(o,v,sealed)=>p.db.claimBound(o,accountId(o),v,sealed,intentId),
     fulfill:(o,v,sealed,expiresAt)=>p.db.fulfill(o,v,sealed,expiresAt),
     confirmFulfillment:(r:Receipt)=>p.db.confirm(r),
     acknowledge:(r:Receipt,t)=>p.provider.acknowledge(r.owner,t,{productId:r.productId,basePlanId:r.basePlanId,expiresAt:r.expiresAt,regionCode:intentRegion},
      async()=>await current()&&await p.db.confirm(r).catch(()=>false)&&await current()),
     reconcile:(r:Receipt)=>p.db.reconcile(r),
    });
    // H1: a confirmed fulfillment from a server-verified purchase is
    // what writes the region of record (primary source for the next
    // quote). Best-effort by design: a failed write never un-grants a
    // verified purchase; the next verified sync rewrites it.
    if(outcome==="production_fulfillment_confirmed"&&first.regionCode)await p.db.recordRegion(s.owner,first.regionCode).catch(()=>false);
    return await current()?{owner:s.owner,environment:"production",outcome,membershipGranted:false}:null;
   }catch{return null;}
  }
 };
}

const response=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
/** Production counterpart of createDisposablePlayHandler: serves exactly
 * /api/mobile/play/runtime/{identity,issue,consume,sync,replacement} —
 * the paths playProductionTransport.ts calls — and nothing else. The
 * handler itself enforces the production origin; the runtime's enabled()
 * gate (validPlayProduction + runtime switch + claim-table config) is
 * checked per action inside the runtime. */
export function createPlayProductionHandler(runtime:ReturnType<typeof createPlayProductionRuntime>,approvedOrigin="https://hoopcheck.online"){
 const origin=new URL(approvedOrigin);
 if(origin.protocol!=="https:"||origin.href!==origin.origin+"/"||!/(^|\.)hoopcheck\.online$/i.test(origin.hostname))throw Error("Production runtime origin required");
 return async(request:Request):Promise<Response>=>{
  try{
   const url=new URL(request.url);
   if(url.origin!==origin.origin||url.search||request.method!=="POST")return response(null,404);
   const action=url.pathname.match(/^\/api\/mobile\/play\/runtime\/(identity|issue|consume|sync|replacement)$/)?.[1];
   if(!action||!request.headers.get("content-type")?.startsWith("application/json"))return response(null,400);
   const reader=request.body?.getReader();if(!reader)return response(null,400);
   const chunks:Uint8Array[]=[];let size=0;
   try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.byteLength;if(size>8192){await reader.cancel();return response(null,413);}chunks.push(v.value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes),body:unknown=JSON.parse(raw);
   if(!body||typeof body!=="object"||Array.isArray(body))return response(null,400);
   const b=body as Record<string,unknown>;
   const verifiedRequest=new Request(request.url,{method:"POST",headers:request.headers,body:raw});
   if(action==="issue"||action==="consume")return runtime.intent(verifiedRequest,action);
   if(action==="identity"){if(Object.keys(b).length)return response(null,400);const result=await runtime.identity(verifiedRequest);return response(result,result?200:403);}
   if(action==="replacement"){
    if(Object.keys(b).sort().join(",")!=="intentId,oldToken"||typeof b.intentId!=="string"||typeof b.oldToken!=="string")return response(null,400);
    const result=await runtime.reviewReplacement(verifiedRequest,b.intentId,b.oldToken);return response(result,result?200:403);
   }
   if(Object.keys(b).some(k=>!["productId","purchaseToken","intentId"].includes(k))||typeof b.productId!=="string"||typeof b.purchaseToken!=="string"||(b.intentId!==null&&typeof b.intentId!=="string"))return response(null,400);
   const result=await runtime.sync(verifiedRequest,b.productId,b.purchaseToken,b.intentId);return response(result,result?200:403);
  }catch{return response(null,400);}
 };
}
