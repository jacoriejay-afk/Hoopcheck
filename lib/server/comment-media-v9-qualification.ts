// Review-only protected Test adapter; no application route imports this module.
import {createHash} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from "./comment-media-v9-jwks";
import {assuranceForVerifiedUser} from "../auth/mfa-core";
import {createCommentTextReviewer,prepareCommentAttachment,verifiedCommentAttachmentBytes} from "./comment-media-intake";
import {createCommentFrameReviewer} from "./comment-media-review";
import {keyContract} from "../../ops/account-export-v5-qualification/admission.mjs";

const project="oibsppyngtbfaitlxlvl";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const digest=(v:string|Uint8Array)=>createHash("sha256").update(v).digest("hex");
function canonicalModerationJpegSha(url:unknown):string|null{
 if(typeof url!=="string"||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url))return null;
 const encoded=url.slice("data:image/jpeg;base64,".length);
 const exact=Buffer.from(encoded,"base64");
 if(exact.length<12||exact.length>64*1024||exact.toString("base64")!==encoded||
   exact[0]!==0xff||exact[1]!==0xd8||exact[2]!==0xff)return null;
 return digest(exact);
}
export type Permit=Readonly<{id:string; owner:string; session:string; post:string; request:string; job:string; sourceSha:string; textSha:string; submissionSha:string; run:string; revision:string}>;
export type Input=Readonly<{postId:string;parentId:null;requestId:string;text:string;kind:"photo";bytes:Uint8Array}>;
const origin="https://"+project+".supabase.co";
const snapshot=(b:Uint8Array)=>new Uint8Array(b);
// Only constant stage names. Never log inputs, bearer values, provider output or raw errors.
type V9ReviewStage="context"|"signed-owner"|"exact-scope"|"reserve-target"|"text-target-recheck"|"text-provider"|"image-target-recheck"|"image-provider"|"final-target-recheck"|"receipt-provenance"|"receipt-write";
function denied(stage:V9ReviewStage){console.log("V9 review denied: "+stage);return "denied" as const;}
function held(stage:V9ReviewStage){console.log("V9 review held: "+stage);return "held" as const;}


/** This is deliberately a private protected adapter, NOT public upload/export.
 * No readiness/control flags are changed. Existing canonical review functions
 * call their genuine provider with a local audit wrapper; no mock fetch can be
 * supplied by the caller. A started provider attempt is never retried. */
export async function reviewExactV9Fixture(permit:Permit,input:Input,bearer:string,signal:AbortSignal) {
 const env=process.env;
 if(env.HOOPCHECK_ACCOUNT_EXPORT_V9_QUALIFICATION!=="true" || env.GITHUB_ACTIONS!=="true" ||
    env.GITHUB_REPOSITORY!=="jacoriejay-afk/Hoopcheck" || env.GITHUB_REPOSITORY_ID!=="1398296057" || env.GITHUB_ACTOR_ID!=="336123767" || env.GITHUB_EVENT_NAME!=="workflow_dispatch" || env.GITHUB_RUN_ATTEMPT!=="1" || env.GITHUB_REF!=="refs/heads/main" ||
    env.GITHUB_RUN_ID!==permit.run || env.GITHUB_SHA!==permit.revision ||
    !/^[0-9]+$/.test(permit.run)|| !/^[0-9a-f]{40}$/.test(permit.revision) ||
    env.NEXT_PUBLIC_SUPABASE_URL!==origin || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    !env.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY || !env.OPENAI_API_KEY ||
    keyContract(env.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,"service_role")!=="pass" || keyContract(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,"anon")!=="pass" ||
    env.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED==="true" ||
    env.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED==="true" ||
    !!env.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED || !!env.V5_QUALIFICATION_ENABLED || !!env.V5_QUALIFICATION_ORDINARY_MEDIA_FLAG || !!env.V5_QUALIFICATION_ORDINARY_ISOLATED_FLAG || !!env.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED ||
    ![permit.id,permit.owner,permit.session,permit.post,permit.request,permit.job].every(v=>uuid.test(v)) ||
    ![permit.sourceSha,permit.textSha,permit.submissionSha].every(v=>sha.test(v)) ||
    input.parentId!==null || input.kind!=="photo" || input.postId!==permit.post ||
    input.requestId!==permit.request || !input.text || input.text!==input.text.trim() ||
    !(input.bytes instanceof Uint8Array) || input.bytes.byteLength<12 || input.bytes.byteLength>64*1024 ||
    digest(input.bytes)!==permit.sourceSha || digest(input.text)!==permit.textSha ||
    digest(JSON.stringify([input.postId,null,input.text,"photo",permit.sourceSha]))!==permit.submissionSha ||
    !/^[A-Za-z0-9_.-]{1,8192}$/.test(bearer))return denied("context");
 const exactInput=Object.freeze({...input,bytes:snapshot(input.bytes)});
 const deadline=AbortSignal.any([signal,AbortSignal.timeout(45_000)]);
 const bounded:typeof fetch=async(u,i)=>{
  const url=new URL(u instanceof Request?u.url:u),method=(i?.method??(u instanceof Request?u.method:"GET")).toUpperCase();
  if(url.pathname===V9_JWKS_PATH&&!exactV9JwksRequest(url,method,new Headers(i?.headers),env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,bearer))throw Error("qualification denied");
  const response=await fetch(u,{...i,redirect:"error",cache:"no-store",signal:i?.signal?AbortSignal.any([i.signal,deadline]):deadline});
  return url.pathname===V9_JWKS_PATH?await checkV9JwksResponse(response):response;
 };
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 const viewer=createClient(origin,env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{...opts,global:{headers:{Authorization:"Bearer "+bearer},fetch:bounded}});
 const worker=createClient(origin,env.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,{...opts,global:{fetch:bounded}});
 const args={p_permit:permit.id,p_owner:permit.owner,p_session:permit.session,p_run:permit.run,p_revision:permit.revision};
 const check=async()=>{
   deadline.throwIfAborted();
   if(!pinnedV9ActorToken(bearer,permit.owner,permit.session))return false;
   const u=await viewer.auth.getUser(bearer), user=u.data.user;
   if(u.error||!user?.email_confirmed_at||user.is_anonymous||user.id!==permit.owner||user.email!=="export-v9-"+permit.id+"@example.invalid")return false;
   const assurance=assuranceForVerifiedUser(bearer,user);
   if(assurance.required||assurance.expiresAt<=Date.now())return false;
   const c=await viewer.auth.getClaims(bearer), jwt=c.data?.claims;
   if(c.error||!jwt||jwt.sub!==permit.owner||jwt.role!=="authenticated"||jwt.session_id!==permit.session||
      "client_id" in jwt||(jwt.is_anonymous!==undefined&&jwt.is_anonymous!==false))return false;
   const active=await viewer.rpc("confirm_active_account_session").abortSignal(deadline);
   return !active.error&&active.data===true&&!deadline.aborted;
 };
 let stage:V9ReviewStage="signed-owner";
 let reserved=false;
 try {
   if(!await check())return denied(stage);
   const receipts:Array<{kind:"text"|"image";requestSha:string;idSha:string;responseSha:string;model:string}>=[];
   let calls=0;
   let reviewedCanonicalSha:string|null=null;
   const reviewing=async()=>{
      if(!reserved||!await check())return false;
      const r=await viewer.rpc("v9_qualification_reviewing_exact",args).abortSignal(deadline);
      return !r.error&&r.data===true&&!deadline.aborted;
   };
   const provider:typeof fetch=async (u,i)=>{
      if(String(u)!=="https://api.openai.com/v1/moderations"||i?.method!=="POST"||typeof i.body!=="string"||++calls>2)throw new Error("qualification denied");
      const kind=calls===1?"text":"image";
      stage=kind==="text"?"text-target-recheck":"image-target-recheck";
      if(!await reviewing())throw new Error("qualification denied");
      stage=kind==="text"?"text-provider":"image-provider";
      const body=JSON.parse(i.body);
      if(body.model!=="omni-moderation-latest"||body.input?.length!==1||
         (kind==="text"?(body.input[0].type!=="text"||digest(body.input[0].text)!==permit.textSha):
           (body.input[0].type!=="image_url"||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(body.input[0].image_url?.url))))throw new Error("qualification denied");
      if(kind==="image"){
        reviewedCanonicalSha=canonicalModerationJpegSha(body.input[0].image_url.url);
        if(!reviewedCanonicalSha)throw new Error("qualification denied");
      }
      const response=await bounded(u,i);
      if(!response.ok||response.redirected)return response;
      const raw=await response.clone().text();
      if(raw.length>65536)throw new Error("qualification denied");
      const data=JSON.parse(raw);
      if(typeof data.id!=="string"||!/^modr-[A-Za-z0-9_-]{1,128}$/.test(data.id)||
         typeof data.model!=="string"||!/^omni-moderation-(?:latest|[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(data.model)||
         data.results?.length!==1||data.results[0]?.flagged!==false)return response;
      receipts.push({kind,requestSha:digest(i.body),idSha:digest(data.id),responseSha:digest(raw),model:data.model});
      return response;
   };
   const result=await prepareCommentAttachment(exactInput,{
      // The first authorization identifies only the exact verified signed actor/scope.
      // Admission immediately invokes the existing permit-bound SECURITY DEFINER
      // reserve RPC, which calls the canonical attachment target before any
      // provider call and refuses false/missing authority. Subsequent authorization
      // invokes the reviewing RPC, which rechecks that SAME canonical target for
      // this precise owner/session/permit/run/revision. No direct target grant.
      authorize:async(s)=>{
        stage="exact-scope";
        if(s.postId!==permit.post||s.requestId!==permit.request||s.parentId!==null||s.submissionDigest!==permit.submissionSha)return null;
        stage=reserved?"final-target-recheck":"signed-owner";
        return (reserved?await reviewing():await check())?permit.owner:null;
      },
      admit:async(owner,s)=>{
        stage="reserve-target";
        if(reserved||owner!==permit.owner||s.postId!==permit.post||s.requestId!==permit.request||s.parentId!==null||s.submissionDigest!==permit.submissionSha||!await check())return "unavailable";
        const r=await viewer.rpc("v9_qualification_reserve_exact",{...args,p_post:permit.post,p_request:permit.request,
           p_job:permit.job,p_source_sha:permit.sourceSha,p_text_sha:permit.textSha,p_submission_sha:permit.submissionSha}).abortSignal(deadline);
        if(r.error||r.data!==true)return "unavailable";
        reserved=true;
        return "admitted";
      },
      reviewText:createCommentTextReviewer(env.OPENAI_API_KEY,provider),
      reviewFrame:createCommentFrameReviewer(env.OPENAI_API_KEY,provider),
   },deadline);
   if(result.status!=="prepared")return held(stage);
   stage="receipt-provenance";
   if(!reserved||calls!==2||receipts.length!==2||receipts[0].kind!=="text"||receipts[1].kind!=="image"||receipts[0].idSha===receipts[1].idSha)return held(stage);
   stage="final-target-recheck";
   if(!await reviewing())return held(stage);
   stage="receipt-provenance";
   const bytes=verifiedCommentAttachmentBytes(result.value);
   if(!bytes||result.value.owner!==permit.owner||result.value.contentType!=="image/jpeg"||
      result.value.frames!==1||bytes.length>64*1024||digest(bytes)!==result.value.mediaDigest||reviewedCanonicalSha!==result.value.mediaDigest)return held(stage);
   stage="receipt-write";
   const recorded=await worker.rpc("v9_qualification_record_provider_exact",{...args,p_canonical_sha:result.value.mediaDigest,
      p_media_bytes:bytes.length,p_text_request_sha:receipts[0].requestSha,p_text_id_sha:receipts[0].idSha,p_text_response_sha:receipts[0].responseSha,p_text_model:receipts[0].model,
      p_image_request_sha:receipts[1].requestSha,p_image_id_sha:receipts[1].idSha,p_image_response_sha:receipts[1].responseSha,p_image_model:receipts[1].model}).abortSignal(deadline);
   if(recorded.error||recorded.data!==true||!await check())return held(stage);
   // No media is published here. Only a subsequent separately-reviewed canonical
   // qualification branch may consume this receipt and exact defensive byte copy.
   return {status:"provider-reviewed",canonicalSha:result.value.mediaDigest,bytes:new Uint8Array(bytes)} as const;
 }catch{return held(stage);}
}
