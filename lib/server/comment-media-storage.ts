import {createHash,randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {assuranceForVerifiedUser} from "../auth/mfa-core";
import {createCommentAttachmentAuthorizer} from "./comment-media-authorizer";
import {createCommentTextReviewer,prepareCommentAttachment,verifiedCommentAttachmentBytes,type CommentAttachmentScope} from "./comment-media-intake";
import {createCommentFrameReviewer} from "./comment-media-review";

const bucket="hoopfeed-private-comment-media";
const limit=2*1024*1024;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash=(bytes:string|Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const path=/^[0-9a-f-]{36}\/comments\/[0-9a-f-]{36}\.(?:jpg|png|gif)$/;
type Locator={object_key:string;media_type:"image/jpeg"|"image/png"|"image/gif";media_sha:string;storage_version:string;object_id?:string;reviewed_text_sha?:string};
function validLocator(value:unknown):Locator|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(typeof v.object_key!=="string"||!path.test(v.object_key)||typeof v.storage_version!=="string"||!/^[-:a-z0-9]{73}$/i.test(v.storage_version)
 ||typeof v.media_sha!=="string"||!/^[0-9a-f]{64}$/.test(v.media_sha)||!["image/jpeg","image/png","image/gif"].includes(String(v.media_type)))return null;
 return v as unknown as Locator;
}
function json(status:string,http:number,extra:Record<string,unknown>={}){return Response.json({status,...extra},{status:http,headers:{"Cache-Control":"private, no-store"}});}
async function readBody(request:Request,max:number){
 const declared=request.headers.get("content-length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>max))return null;
 const reader=request.body?.getReader();
 if(!reader)return new Uint8Array();
 const chunks:Uint8Array[]=[];let length=0;
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  length+=value.byteLength;
  if(length>max){void reader.cancel().catch(()=>{});return null;}
  chunks.push(value);
 }
 const out=new Uint8Array(length);let offset=0;
 for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength;}
 return out;
}
async function setup(request:Request){
 if(process.env.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED!=="true")return {ok:false,error:json("unavailable",503)} as const;
 const token=request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
 if(!token)return {ok:false,error:json("denied",401)} as const;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,pub=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!pub||!service)return {ok:false,error:json("unavailable",503)} as const;
 const signal=AbortSignal.any([request.signal,AbortSignal.timeout(45_000)]);
 const fetchBound:typeof fetch=(input,init)=>fetch(input,{...init,signal:init?.signal?AbortSignal.any([signal,init.signal]):signal,cache:"no-store",redirect:"error"});
 const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
 const viewer=createClient(url,pub,{auth,global:{fetch:fetchBound,headers:{Authorization:"Bearer "+token}}});
 const worker=createClient(url,service,{auth,global:{fetch:fetchBound}});
 const [{data:userData,error:userError},{data:ready,error:readyError}]=await Promise.all([viewer.auth.getUser(token),worker.rpc("hoopfeed_comment_attachment_ready").abortSignal(signal)]);
 const user=userData.user;
 if(userError||!user?.email_confirmed_at)return {ok:false,error:json("denied",401)} as const;
 const assurance=assuranceForVerifiedUser(token,user);
 if(assurance.required||assurance.expiresAt<=Date.now())return {ok:false,error:json("denied",403)} as const;
 if(readyError||ready!==true)return {ok:false,error:json("unavailable",503)} as const;
 return {ok:true,viewer,worker,token,url,pub,owner:user.id,signal} as const;
}
type Context=Extract<Awaited<ReturnType<typeof setup>>,{viewer:unknown}>;
async function download(c:Context,l:Locator){
 const {data,error}=await c.worker.storage.from(bucket).download(l.object_key);
 if(error||!data||data.size<1||data.size>limit)return null;
 const bytes=Buffer.from(await data.arrayBuffer());
 c.signal.throwIfAborted();
 return hash(bytes)===l.media_sha?bytes:null;
}
async function stageLocator(c:Context,admissionId:string){
 const {data,error}=await c.worker.rpc("hoopfeed_comment_attachment_worker_locator",{p_owner:c.owner,p_admission:admissionId}).abortSignal(c.signal).maybeSingle();
 if(error||!data||typeof data!=="object")return null;
 return data as {object_key:string;object_id:string;media_type:string;storage_version:string|null;media_sha:string;reviewed_text_sha:string};
}
async function publish(c:Context,admissionId:string,s:CommentAttachmentScope,text:string){
 const {data,error}=await c.viewer.rpc("hoopfeed_comment_attachment_publish",{p_admission:admissionId,p_post:s.postId,p_parent:s.parentId,p_submission_sha:s.submissionDigest,p_text:text}).abortSignal(c.signal);
 return !error&&typeof data==="string"&&uuid.test(data)?data:null;
}
async function resume(c:Context,admissionId:string,s:CommentAttachmentScope,text:string){
 const already=await publish(c,admissionId,s,text);
 if(already)return json("committed",200,{commentId:already});
 const staged=await stageLocator(c,admissionId),l=validLocator(staged);
 // Reconcile a possibly successful upload without ever retrying the upload.
 if(staged&&l&&staged.reviewed_text_sha===hash(text)&&await download(c,l)){
  const {data,error}=await c.worker.rpc("hoopfeed_comment_attachment_record_storage",{
   p_owner:c.owner,p_admission:admissionId,p_object:staged.object_id,p_canonical_sha:l.media_sha,p_version:l.storage_version,
  }).abortSignal(c.signal);
  if(!error&&data===true){
   const id=await publish(c,admissionId,s,text);
   if(id)return json("committed",200,{commentId:id});
  }
 }
 const {data}=await c.viewer.rpc("hoopfeed_comment_attachment_receipt_status",{p_admission:admissionId}).abortSignal(c.signal);
 return data==="closed"?json("rejected",422):json("pending",409);
}

export async function uploadCommentAttachment(request:Request){
 let hasReceipt=false;
 try{
  const c=await setup(request);if(!c.ok)return c.error;
  const key=process.env.OPENAI_API_KEY;
  if(!key)return json("unavailable",503);
  const type=request.headers.get("content-type")??"";
  if(!/^multipart\/form-data\s*;/i.test(type)||type.length>200)return json("invalid",400);
  const bytes=await readBody(request,limit+16*1024);if(!bytes)return json("invalid",400);
  let form:FormData;try{form=await new Response(new Uint8Array(bytes),{headers:{"content-type":type}}).formData();}catch{return json("invalid",400);}
  const keys=["postId","parentId","requestId","text","kind","file"];
  if([...form.keys()].some(k=>!keys.includes(k))||keys.some(k=>form.getAll(k).length>1))return json("invalid",400);
  const f=form.get("file");
  if(!(f instanceof File)||f.size<1||f.size>limit)return json("invalid",400);
  const input={postId:form.get("postId"),parentId:form.get("parentId"),requestId:form.get("requestId"),text:form.get("text"),kind:form.get("kind"),bytes:new Uint8Array(await f.arrayBuffer())};
  const authorize=createCommentAttachmentAuthorizer(c.url,c.pub,c.token);
  const state:{admission?:string;scope?:CommentAttachmentScope;replay:boolean;conflict:boolean}={replay:false,conflict:false};
  const reviewed=await prepareCommentAttachment(input,{
   authorize:async(s,signal)=>{const owner=await authorize(s,signal);return owner===c.owner?owner:null;},
   admit:async(_owner,s,signal)=>{
    const {data,error}=await c.viewer.rpc("hoopfeed_comment_attachment_admit",{p_request:s.requestId,p_post:s.postId,p_parent:s.parentId,p_sha:s.submissionDigest}).abortSignal(signal).maybeSingle();
    const row=data as {outcome?:unknown;admission_id?:unknown}|null;
    if(error||!row)return "unavailable";
    if(row.outcome==="limited")return "limited";
    if(row.outcome==="conflict"){state.conflict=true;return "unavailable";}
    if((row.outcome!=="admitted"&&row.outcome!=="existing")||typeof row.admission_id!=="string"||!uuid.test(row.admission_id))return "unavailable";
    hasReceipt=true;state.admission=row.admission_id;state.scope=s;state.replay=row.outcome==="existing";
    return state.replay?"unavailable":"admitted";
   },reviewText:createCommentTextReviewer(key),reviewFrame:createCommentFrameReviewer(key),
  },c.signal);
  if(state.conflict)return json("conflict",409);
  const admission=state.admission,s=state.scope;
  if(state.replay&&admission&&s&&typeof input.text==="string")return await resume(c,admission,s,input.text.trim());
  if(reviewed.status!=="prepared"){
   if(admission&&(reviewed.status==="invalid"||reviewed.status==="rejected")){
    await c.worker.rpc("hoopfeed_comment_attachment_close_unclaimed",{p_owner:c.owner,p_admission:admission}).abortSignal(c.signal);
   }
   if(reviewed.status==="unavailable"&&hasReceipt)return json("pending",409);
   return json(reviewed.status,({invalid:400,denied:404,rejected:422,"rate-limited":429,unavailable:503})[reviewed.status]);
  }
  const v=reviewed.value,canonical=verifiedCommentAttachmentBytes(v);
  if(!admission||!s||!canonical||await authorize(s,c.signal)!==c.owner)return json("pending",409);
  const proof=randomUUID();
  const {data:claim,error:claimError}=await c.worker.rpc("hoopfeed_comment_attachment_claim_review",{
   p_owner:c.owner,p_admission:admission,p_submitted_sha:s.submissionDigest,p_canonical_sha:v.mediaDigest,p_media_type:v.contentType,p_proof:proof,
  }).abortSignal(c.signal).maybeSingle();
  const claimed=claim as {outcome?:unknown;object_id?:unknown}|null;
  if(claimError||claimed?.outcome!=="claimed"||typeof claimed.object_id!=="string"||!uuid.test(claimed.object_id))return json("pending",409);
  const recorded=await c.worker.rpc("hoopfeed_comment_attachment_record_text",{p_owner:c.owner,p_admission:admission,p_proof:proof,p_text_sha:hash(v.text)}).abortSignal(c.signal);
  if(recorded.error||recorded.data!==true)return json("pending",409);
  const staged=await stageLocator(c,admission);
  const extension=({"image/jpeg":"jpg","image/png":"png","image/gif":"gif"})[v.contentType];
  const objectKey=c.owner+"/comments/"+claimed.object_id+"."+extension;
  if(!staged||staged.object_key!==objectKey||staged.storage_version!==null||staged.media_sha!==v.mediaDigest||staged.media_type!==v.contentType
  ||await authorize(s,c.signal)!==c.owner)return json("pending",409);
  // Upload once, privately. A timeout leaves its journal live for reconciliation.
  const {error:uploadError}=await c.worker.storage.from(bucket).upload(objectKey,new Blob([new Uint8Array(canonical)],{type:v.contentType}),{contentType:v.contentType,cacheControl:"0",upsert:false});
  if(uploadError)return json("pending",409);
  const result=await resume(c,admission,s,v.text);
  return result.status===200?json("committed",201,{commentId:(await result.json()).commentId}):result;
 }catch{return hasReceipt?json("pending",409):json("unavailable",503);}
}

async function selectors(request:Request){
 const type=request.headers.get("content-type")??"";
 if(!/^application\/json(?:\s*;|$)/i.test(type))return null;
 const bytes=await readBody(request,8192);if(!bytes)return null;
 try{const value:unknown=JSON.parse(new TextDecoder().decode(bytes));return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;}catch{return null;}
}
async function visible(c:Context,postId:string,ids:string[]){
 const {data,error}=await c.viewer.rpc("hoopfeed_comment_attachment_presence",{p_post:postId,p_ids:ids}).abortSignal(c.signal);
 if(error||!Array.isArray(data))return null;
 const requested=new Set(ids);
 return data.map(row=>row?.comment_id).filter((id):id is string=>typeof id==="string"&&requested.has(id));
}
export async function commentAttachmentPresence(request:Request){
 try{
  const c=await setup(request);if(!c.ok)return c.error;
  const body=await selectors(request);
  if(!body||Object.keys(body).length!==2||typeof body.postId!=="string"||!uuid.test(body.postId)||!Array.isArray(body.commentIds)
   ||body.commentIds.length<1||body.commentIds.length>100||body.commentIds.some(id=>typeof id!=="string"||!uuid.test(id)))return json("invalid",400);
  const ids=await visible(c,body.postId,[...new Set(body.commentIds as string[])]);
  return ids?Response.json({commentIds:ids},{headers:{"Cache-Control":"private, no-store"}}):json("unavailable",503);
 }catch{return json("unavailable",503);}
}
export async function readCommentAttachment(request:Request){
 try{
  const c=await setup(request);if(!c.ok)return c.error;
  const body=await selectors(request);
  if(!body||Object.keys(body).length!==2||typeof body.postId!=="string"||!uuid.test(body.postId)||typeof body.commentId!=="string"||!uuid.test(body.commentId))return json("invalid",400);
  const {postId,commentId}=body,context:Context=c;
  async function resolve(){
   if(!(await visible(context,postId,[commentId]))?.includes(commentId))return null;
   const {data,error}=await context.worker.rpc("hoopfeed_comment_attachment_committed_locator",{p_post:postId,p_comment:commentId}).abortSignal(context.signal).maybeSingle();
   return error?null:validLocator(data);
  }
  const l=await resolve();if(!l)return json("denied",404);
  const bytes=await download(c,l);if(!bytes)return json("denied",404);
  const after=await resolve();
  if(!after||l.object_key!==after.object_key||l.storage_version!==after.storage_version||l.media_sha!==after.media_sha||l.media_type!==after.media_type)return json("denied",404);
  return new Response(new Uint8Array(bytes),{headers:{"Content-Type":l.media_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Length":String(bytes.byteLength)}});
 }catch{return json("unavailable",503);}
}
