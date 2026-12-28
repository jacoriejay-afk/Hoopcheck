// REVIEW ONLY. Not imported by any application route or workflow.
import {createHash} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from "./comment-media-v9-jwks";
import {assuranceForVerifiedUser} from "../auth/mfa-core";
import {readInlineCommentExportReview} from "./comment-media-inline-export-review";
import {validateExportResponse,COMMENT_MEDIA_EXPORT_SCOPE} from "../../apps/mobile/src/native/accountExport";
import {keyContract} from "../../ops/account-export-v5-qualification/admission.mjs";
import {reviewExactV9Fixture,type Permit,type Input} from "./comment-media-v9-qualification";

const origin="https://oibsppyngtbfaitlxlvl.supabase.co";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash=(v:Uint8Array)=>createHash("sha256").update(v).digest("hex");
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
type Observer=Readonly<{id:string;session:string;token:string}>;
type SignedQualification=Readonly<{permit:Permit;input:Input;ownerToken:string;observer:Observer;expectedPostingActivity:false;expectedManualEntitlementExpiry:string}>;

/** Only already-bound synthetic signed actors may enter. This does not create
 * accounts, change readiness, grant a caller or clean up actual data.
 * Future protected installer must prove exact Test grant/trigger/FK preimages. */
export async function qualifyExactV9Transport(qualification:SignedQualification,signal:AbortSignal) {
 const {permit:p,input,ownerToken,observer:o,expectedPostingActivity,expectedManualEntitlementExpiry}=qualification,e=process.env;
 if(expectedPostingActivity!==false||typeof expectedManualEntitlementExpiry!=="string"||!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/.test(expectedManualEntitlementExpiry)||!Number.isFinite(Date.parse(expectedManualEntitlementExpiry))||new Date(expectedManualEntitlementExpiry).toISOString()!==expectedManualEntitlementExpiry||Date.parse(expectedManualEntitlementExpiry)<=Date.now()||e.HOOPCHECK_ACCOUNT_EXPORT_V9_QUALIFICATION!=="true"||e.GITHUB_ACTIONS!=="true"||
  e.GITHUB_REPOSITORY_ID!=="1398296057"||e.GITHUB_ACTOR_ID!=="336123767"||e.GITHUB_EVENT_NAME!=="workflow_dispatch"||
  e.GITHUB_RUN_ATTEMPT!=="1"||e.GITHUB_REF!=="refs/heads/main"||e.GITHUB_RUN_ID!==p.run||e.GITHUB_SHA!==p.revision||
  e.NEXT_PUBLIC_SUPABASE_URL!==origin||e.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED==="true"||
  e.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED==="true"||!!e.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED||
  !!e.V5_QUALIFICATION_ENABLED||!!e.V5_QUALIFICATION_ORDINARY_MEDIA_FLAG||!!e.V5_QUALIFICATION_ORDINARY_ISOLATED_FLAG||!!e.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED||
  ![p.id,p.owner,p.session,p.job,o.id,o.session].every(x=>uuid.test(x))||p.owner===o.id||p.session===o.session||ownerToken===o.token||
  ![ownerToken,o.token].every(x=>/^[A-Za-z0-9_.-]{1,8192}$/.test(x))||
  keyContract(e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,"service_role")!=="pass"||
  keyContract(e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,"anon")!=="pass") return "held" as const;
 const deadline=AbortSignal.any([signal,AbortSignal.timeout(120_000)]);
 const service=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY!, anon=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
 const base={p_permit:p.id,p_run:p.run,p_revision:p.revision};
 const rpcPaths=new Set(["v9_qualification_owner_exact","v9_qualification_observer_exact","v9_qualification_worker_exact","confirm_active_account_session"]);
 const scopedFetch=(bearer:string):typeof fetch=>async(input,init)=>{
  const u=new URL(input instanceof Request?input.url:input);
  const method=(init?.method??(input instanceof Request?input.method:"GET")).toUpperCase();
  if(u.origin!==origin||u.username||u.password||u.hash||u.search||
    e.HOOPCHECK_ACCOUNT_EXPORT_V9_QUALIFICATION!=="true"||e.NEXT_PUBLIC_SUPABASE_URL!==origin||
    e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!==anon||e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY!==service||
    new Headers(init?.headers).get("authorization")!=="Bearer "+bearer)throw Error("Qualification unavailable");
  if(u.pathname===V9_JWKS_PATH){if(bearer===service||!exactV9JwksRequest(u,method,new Headers(init?.headers),anon,bearer))throw Error("Qualification unavailable");}
  else if(u.pathname==="/auth/v1/user"){if(method!=="GET"||bearer===service)throw Error("Qualification unavailable");}
  else if(u.pathname.startsWith("/rest/v1/rpc/")){
    const name=u.pathname.slice("/rest/v1/rpc/".length);
    if(method!=="POST"||!rpcPaths.has(name)||typeof init?.body!=="string")throw Error("Qualification unavailable");
    const body=JSON.parse(init.body);
    if(name!=="confirm_active_account_session"&&(body.p_permit!==p.id||body.p_run!==p.run||body.p_revision!==p.revision))throw Error("Qualification unavailable");
    if((name==="v9_qualification_worker_exact")!==(bearer===service))throw Error("Qualification unavailable");
    if(name==="v9_qualification_observer_exact"&&bearer!==o.token)throw Error("Qualification unavailable");
    if((name==="v9_qualification_owner_exact"||name==="v9_qualification_observer_exact")&&body.p_job!==p.job)throw Error("Qualification unavailable");
  }else throw Error("Qualification unavailable");
  const response=await fetch(input,{...init,redirect:"error",cache:"no-store",signal:init?.signal?AbortSignal.any([init.signal,deadline]):deadline});
  if(response.redirected||(response.url&&new URL(response.url).origin!==origin))throw Error("Qualification unavailable");
  return u.pathname===V9_JWKS_PATH?await checkV9JwksResponse(response):response;
 };
 const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 const client=(token:string)=>createClient(origin,anon,{...options,global:{headers:{Authorization:"Bearer "+token},fetch:scopedFetch(token)}});
 const owner=client(ownerToken),observer=client(o.token),worker=createClient(origin,service,{...options,global:{fetch:scopedFetch(service)}});
 async function verify(c:typeof owner,token:string,id:string,session:string,email:string){
  deadline.throwIfAborted();
  if(!pinnedV9ActorToken(token,id,session))return false;
  const r=await c.auth.getUser(token),u=r.data.user;
  if(r.error||!u?.email_confirmed_at||u.is_anonymous||u.id!==id||u.email!==email)return false;
  const a=assuranceForVerifiedUser(token,u);if(a.required||a.expiresAt<=Date.now())return false;
  const cr=await c.auth.getClaims(token),jwt=cr.data?.claims;
  if(cr.error||!jwt||jwt.sub!==id||jwt.role!=="authenticated"||jwt.session_id!==session||"client_id" in jwt||(jwt.is_anonymous!==undefined&&jwt.is_anonymous!==false))return false;
  const checked=await c.rpc("confirm_active_account_session").abortSignal(deadline);
  return !checked.error&&checked.data===true&&!deadline.aborted;
 }
 const ownerCheck=()=>verify(owner,ownerToken,p.owner,p.session,"export-v9-"+p.id+"@example.invalid");
 const observerCheck=()=>verify(observer,o.token,o.id,o.session,"export-v9-observer-"+p.id+"@example.invalid");
 const ownerRpc=async(action:string,extra:Record<string,unknown>={})=>{
  if(!await ownerCheck())throw Error("Qualification unavailable");
  const r=await owner.rpc("v9_qualification_owner_exact",{...base,p_action:action,p_job:p.job,...extra}).abortSignal(deadline);
  if(r.error||!await ownerCheck())throw Error("Qualification unavailable");
  return r.data as unknown;
 };
 const work=async(action:string,extra:Record<string,unknown>={})=>{
  if(!await ownerCheck())throw Error("Qualification unavailable");
  const r=await worker.rpc("v9_qualification_worker_exact",{...base,p_action:action,...extra}).abortSignal(deadline);
  if(r.error||!await ownerCheck())throw Error("Qualification unavailable");
  return r.data as unknown;
 };
 try{
   if(!await ownerCheck()){console.log("V9 transport held: owner-signed");return "held" as const;}
   if(!await observerCheck()){console.log("V9 transport held: observer-signed");return "held" as const;}
   const reviewed=await reviewExactV9Fixture(p,input,ownerToken,deadline);
   if(typeof reviewed!=="object"||reviewed.status!=="provider-reviewed"||hash(reviewed.bytes)!==reviewed.canonicalSha){console.log("V9 transport held: comment-provider-receipt");return "held" as const;}
   const admitted=await ownerRpc("admit");
   if(!obj(admitted)||admitted.status!=="admitted"||typeof admitted.admission_id!=="string"||!uuid.test(admitted.admission_id))return "held" as const;
   if(await work("claim")!=="claimed"||await work("text")!=="recorded")return "held" as const;
   const published=await ownerRpc("publish",{p_text:input.text,p_bytes:Buffer.from(reviewed.bytes).toString("base64")});
   if(!obj(published)||published.status!=="published"||typeof published.comment_id!=="string"||!uuid.test(published.comment_id))return "held" as const;
   const queued=validateExportResponse(await ownerRpc("request"),"request",p.job,0,Date.now(),true);
   if(queued.kind!=="job"||queued.value.id!==p.job||queued.value.scope!==COMMENT_MEDIA_EXPORT_SCOPE||queued.value.state!=="queued")return "held" as const;
   if(await work("work")!=="ready")return "held" as const;
   const status=validateExportResponse(await ownerRpc("status"),"status",p.job,0,Date.now(),true);
   if(status.kind!=="job"||status.value.state!=="ready"||status.value.scope!==COMMENT_MEDIA_EXPORT_SCOPE)return "held" as const;
   // Obtain only the exact canonical item ID from bound service metadata,
   // not the owner manifest. Both owner read slots are still unconsumed.
   const boundItem=await work("bound-item");
   if(typeof boundItem!=="string"||!uuid.test(boundItem))return "held" as const;
   const itemId=boundItem;
   // Genuine distinct signed observer attempts both exact same public RPCs.
   // Only actual 42501 with no returned data is accepted, not missing route,
   // missing session, unknown job, anonymous call or transport failure.
   if(!await observerCheck())return "held" as const;
   const deniedManifest=await observer.rpc("v9_qualification_owner_exact",{...base,p_action:"manifest",p_job:p.job}).abortSignal(deadline);
   if(deniedManifest.error?.code!=="42501"||deniedManifest.data!==null||!await observerCheck())return "held" as const;
   const deniedResolve=await observer.rpc("v9_qualification_owner_exact",{...base,p_action:"resolve",p_job:p.job,p_item:itemId}).abortSignal(deadline);
   if(deniedResolve.error?.code!=="42501"||deniedResolve.data!==null||!await observerCheck())return "held" as const;
   const observerProof=await observer.rpc("v9_qualification_observer_exact",{...base,p_job:p.job,p_item:itemId}).abortSignal(deadline);
   if(observerProof.error||observerProof.data!==true||!await observerCheck())return "held" as const;
   const rows=validateExportResponse(await ownerRpc("rows"),"download",p.job,0,Date.now(),true);
   if(rows.kind!=="page"||rows.value.next_after!==null||rows.value.row_count!==status.value.row_count||rows.value.rows.filter(r=>r.section==="own_comment_attachments").length!==1)return "held" as const;
   const expectedSections=["profile","player_posts","feed_comments","own_comment_attachments","chat_attachment_scope_receipt","subscriptions"].sort();
   const actualSections=rows.value.rows.map(r=>r.section).sort();
   if(JSON.stringify(actualSections)!==JSON.stringify(expectedSections))return "held" as const;
   if(rows.value.rows.find(r=>r.section==="profile")?.data.id!==p.owner||
      rows.value.rows.find(r=>r.section==="player_posts")?.data.id!==p.post||
      rows.value.rows.find(r=>r.section==="feed_comments")?.data.id!==published.comment_id)return "held" as const;
   // The fixture's actual owner-approved nonpayment Pro row is exported by
   // the canonical worker. Its nine-field signed projection must be present,
   // with no provider identifiers; SQL attestation independently binds the
   // exact subscription ID and full actual approval/source hashes.
   const subscription=rows.value.rows.find(r=>r.section==="subscriptions")?.data;
   const subscriptionKeys=["access_status","billing_interval","cancel_at_period_end","created_at","current_period_end","id","plan","status","updated_at"].sort();
   if(!subscription||JSON.stringify(Object.keys(subscription).sort())!==JSON.stringify(subscriptionKeys)||
      typeof subscription.id!=="string"||!uuid.test(subscription.id)||subscription.plan!=="pro"||subscription.status!=="active"||subscription.access_status!=="pro"||
      subscription.billing_interval!=="month"||subscription.cancel_at_period_end!==false||
      typeof subscription.current_period_end!=="string"||Date.parse(subscription.current_period_end)!==Date.parse(expectedManualEntitlementExpiry)||
      typeof subscription.created_at!=="string"||typeof subscription.updated_at!=="string"||
      !Number.isFinite(Date.parse(subscription.created_at))||!Number.isFinite(Date.parse(subscription.updated_at))||Date.parse(subscription.created_at)>Date.parse(subscription.updated_at)||
      Date.parse(subscription.updated_at)>Date.parse(expectedManualEntitlementExpiry))return "held" as const;
   const chatReceipt=rows.value.rows.find(r=>r.section==="chat_attachment_scope_receipt")?.data;
   if(!chatReceipt||chatReceipt.owned_dm_count!==0||chatReceipt.owned_group_count!==0||chatReceipt.attachment_metadata_complete!==true||chatReceipt.original_media_included!==false||chatReceipt.account_wide_complete!==false)return "held" as const;
   const attachment=rows.value.rows.find(r=>r.section==="own_comment_attachments")?.data;
   if(!attachment||attachment.post_id!==p.post||attachment.comment_id!==published.comment_id||attachment.media_type!=="image/jpeg"||typeof attachment.attachment_id!=="string"||!uuid.test(attachment.attachment_id))return "held" as const;
   const manifest=await ownerRpc("manifest");
   if(!obj(manifest)||manifest.version!=="inline-comment-media-v1"||manifest.job_id!==p.job||manifest.complete!==false||manifest.next_after!==null||!Array.isArray(manifest.items)||manifest.items.length!==1)return "held" as const;
   const item=manifest.items[0];if(!obj(item)||typeof item.id!=="string"||!uuid.test(item.id)||item.media_type!=="image/jpeg"||item.bytes!==reviewed.bytes.byteLength)return "held" as const;
   if(item.id!==itemId)return "held" as const;
   const out=await readInlineCommentExportReview({ownerId:p.owner,jobId:p.job,itemId},async()=>{
    const raw=await ownerRpc("resolve",{p_item:itemId});
    if(!obj(raw)||raw.post_id!==p.post||raw.comment_id!==published.comment_id||raw.attachment_id!==attachment.attachment_id)throw Error("Qualification unavailable");
    return raw;
   },ownerCheck,deadline);
   if(out.mediaType!=="image/jpeg"||out.bytes.length!==reviewed.bytes.length||hash(out.bytes)!==reviewed.canonicalSha)return "held" as const;
   if(await work("attest",{p_receipt_sha:hash(out.bytes),p_receipt_bytes:out.bytes.length,p_manifest_denied:"42501",p_resolve_denied:"42501"})!=="attested")return "held" as const;
   const cancelled=validateExportResponse(await ownerRpc("cancel"),"cancel",p.job,0,Date.now(),true);
   if(cancelled.kind!=="job"||cancelled.value.state!=="cancelled"||cancelled.value.row_count!==0)return "held" as const;
   // Exact owner post/comment cleanup, logout/rekey/ban and natural journal
   // expiry are separate reviewed guarded effects. No automatic destructive
   // follow-up, no replay after uncertainty, no product activation.
   return "transport-attested-cleanup-held" as const;
 }catch{return "held" as const;}
}
