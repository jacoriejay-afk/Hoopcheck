// Direct drafts reuse the reviewed processing sequence but never masquerade
// as Feed posts, share provider identities with legacy, or authorize playback.
import {createReviewedReelProvider,runReviewedReelUpload,advanceReviewedReelModeration,directMuxTestClipLimitMs} from "./reviewed-media-worker.mjs";
import {isolatedProjectOrigin,isolatedWorkerBindingMatches} from "../server/isolated-worker-project.mjs";
import {createExactPrivateReelStorage} from "./direct-reel-versioned-storage.mjs";
import {createIsolatedReelStorageTransport} from "./direct-reel-storage-transport.mjs";
import {verifyIsolatedDirectMuxIdentity} from "./direct-reel-mux-cleanup-http.mjs";

const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const bucketName="hoopreels-private-drafts";
const maxBytes=52428800;
const invalid=()=>Error("Direct Reel worker held or requires reconciliation");
const uuid=x=>typeof x==="string"&&id.test(x);
const timestamp=x=>typeof x==="string"&&x.length<=40&&/^\d{4}-\d\d-\d\dT/.test(x)&&Number.isFinite(Date.parse(x));

export function validateDirectReelLease(row,reelId){
 if(!row||row.state!=="claimed"||row.source_kind!=="direct_draft"||row.post_id!==reelId||
  ![row.post_id,row.owner_id,row.draft_id,row.fence,row.source_id].every(uuid)||
  typeof row.approved_sha256!=="string"||!sha.test(row.approved_sha256)||
  !Number.isSafeInteger(row.source_bytes)||row.source_bytes<1||row.source_bytes>maxBytes||
  row.source_reference!==bucketName+"/"+row.owner_id+"/"+row.draft_id+".mp4"||
  typeof row.storage_version!=="string"||!row.storage_version||row.storage_version.length>256||
  /\s/.test(row.storage_version)||!timestamp(row.storage_updated_at))throw invalid();
 return {...row,content_type:"video/mp4"};
}

function directRpc(client,reelId,providerProject){
 const proveBinding=async()=>{
  const r=await client.rpc("verify_direct_reel_mux_test_environment",{p_reel:reelId,p_project:providerProject});
  if(r.error||r.data!==true)throw invalid();
 };

 const names={
  claim_reviewed_reel_work:"claim_reviewed_direct_reel_work",
  read_reviewed_reel_work:"read_reviewed_direct_reel_work",
  advance_reviewed_reel_work:"advance_reviewed_direct_reel_work",
 };
 return {proveBinding,async rpc(name,args){
  if(!Object.hasOwn(names,name)||args?.p_post!==reelId)throw invalid();
  const {p_post,...rest}=args;
  if(name==="advance_reviewed_reel_work"&&rest.p_next==="creating"){
   const reservation=await client.rpc("bind_direct_reel_mux_test_environment",
    {p_reel:reelId,p_fence:rest.p_fence,p_project:providerProject});
   if(reservation.error||reservation.data!==true)throw invalid();
  }
  if(name==="advance_reviewed_reel_work"&&["transferring","moderation_creating"].includes(rest.p_next))await proveBinding();
  const result=await client.rpc(names[name],{p_reel:p_post,...rest});
  if(!result.error&&result.data!==null&&name!=="advance_reviewed_reel_work"&&
    (result.data?.source_kind!=="direct_draft"||result.data.post_id!==reelId))throw invalid();
  return result;
 }};
}

/**
 * readExact must be supplied by the approved server runtime. It must retrieve
 * only a pinned provider object version and return the binding independently
 * observed on that Storage read. No current/latest path fallback. The worker
 * repeats the exact digest and full decode before any provider POST.
 *
 * No CLI entry point or scheduler. The standard adapter requires independent
 * hosted exact-version acceptance, in addition to the existing provider gates.
 * Injecting a reader is only for the disposable offline tests and controlled
 * operator adapters; never accept one from an RPC or a web client.
 */
export async function runReviewedDirectReel({
 env=process.env,mode,reelId,readExact,createClient,providerFactory=createReviewedReelProvider,
 verifyProviderIdentity=verifyIsolatedDirectMuxIdentity,request=fetch,
}={}){
 if(env.HOOPREELS_DIRECT_REVIEWED_WORKER_ENABLED!=="true"||
  env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||
  env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true")return "held";
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY,project=env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF;
 if(origin!==isolatedProjectOrigin||env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL!==origin||
  !isolatedWorkerBindingMatches(origin,project,key)||env.HOOPREELS_ISOLATED_AUTO_PUBLISH==="true"||
  !["upload","resume","moderation"].includes(mode)||!uuid(reelId)||
  (readExact!==undefined&&typeof readExact!=="function"))throw invalid();
 const exactStorageApproved=env.HOOPREELS_DIRECT_STORAGE_VERSION_ACCEPTED;
 if(readExact===undefined&&exactStorageApproved!=="true")return "held";
 const autoSetting=env.HOOPREELS_ISOLATED_AUTO_PUBLISH;
 const approveBudget=env.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED,approvedReel=env.HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID;
 if(approveBudget!=="true"||approvedReel!==reelId)return "held";
 const authorizedEnvironmentId=env.HOOPREELS_ISOLATED_APPROVED_MUX_ENVIRONMENT_ID,
  token=env.MUX_TOKEN_ID,secret=env.MUX_TOKEN_SECRET;
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/.test(authorizedEnvironmentId??"")||
  typeof token!=="string"||!token||token.length>512||/[\s:]/.test(token)||
  typeof secret!=="string"||!secret||secret.length>512||/\s/.test(secret))return "held";
 const assertCurrent=()=>{
  if(env.HOOPREELS_DIRECT_REVIEWED_WORKER_ENABLED!=="true"||
   env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||
   env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true"||
   env.NEXT_PUBLIC_SUPABASE_URL!==origin||env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL!==origin||
   env.SUPABASE_SERVICE_ROLE_KEY!==key||env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF!==project||
   env.HOOPREELS_ISOLATED_AUTO_PUBLISH!==autoSetting||env.HOOPREELS_DIRECT_STORAGE_VERSION_ACCEPTED!==exactStorageApproved||
   env.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED!==approveBudget||env.HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID!==approvedReel||
   env.HOOPREELS_ISOLATED_APPROVED_MUX_ENVIRONMENT_ID!==authorizedEnvironmentId||env.MUX_TOKEN_ID!==token||env.MUX_TOKEN_SECRET!==secret)throw invalid();
 };
 const factory=createClient??(await import("@supabase/supabase-js")).createClient;
 const client=factory(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 assertCurrent();
 const bucket=await client.storage.getBucket(bucketName);
 assertCurrent();
 if(bucket.error||bucket.data?.public!==false||bucket.data.id!==bucketName)throw invalid();
 const exactRead=readExact??(await createExactPrivateReelStorage({origin,storage:createIsolatedReelStorageTransport({origin,approvedRef:project,key}),approved:true})).readExact;
 assertCurrent();
 const providerProject=await verifyProviderIdentity({authorizedEnvironmentId,
  authorization:"Basic "+Buffer.from(token+":"+secret).toString("base64"),request});
 assertCurrent();
 if(providerProject!==authorizedEnvironmentId)throw invalid();
 const provider=providerFactory({env,subjectKind:"direct_draft"});
 const scoped=directRpc(client,reelId,providerProject);
 if(mode==="moderation"){
  await scoped.proveBinding();
  return advanceReviewedReelModeration({client:scoped,postId:reelId,provider,allowAutomation:false,assertCurrent});
 }
 return runReviewedReelUpload({
  client:scoped,postId:reelId,provider,resume:mode==="resume",assertCurrent,validateLease:validateDirectReelLease,maxDurationMs:directMuxTestClipLimitMs,silentTestOnly:true,
  download:async lease=>{
   const expected=Object.freeze({bucket:bucketName,path:lease.owner_id+"/"+lease.draft_id+".mp4",
    objectId:lease.source_id,version:lease.storage_version,updatedAt:lease.storage_updated_at,
    size:lease.source_bytes,mime:"video/mp4"});
   assertCurrent();
   const receipt=await exactRead(expected);
   assertCurrent();
   if(!receipt||!Buffer.isBuffer(receipt.bytes)||receipt.bytes.length!==expected.size||
     Object.keys(expected).some(k=>receipt.binding?.[k]!==expected[k]))throw invalid();
   return receipt.bytes;
  },
 });
}
