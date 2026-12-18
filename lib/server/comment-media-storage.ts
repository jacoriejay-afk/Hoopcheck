import {createHash,randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {assuranceForVerifiedUser} from "../auth/mfa-core";
import {createCommentAttachmentAuthorizer} from "./comment-media-authorizer";
import {createCommentTextReviewer,prepareCommentAttachment,verifiedCommentAttachmentBytes,type CommentAttachmentScope} from "./comment-media-intake";
import {createCommentFrameReviewer} from "./comment-media-review";

const limit=2*1024*1024;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash=(bytes:string|Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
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
 const [{data:userData,error:userError},{data:ready,error:readyError}]=await Promise.all([viewer.auth.getUser(token),worker.rpc("hoopfeed_comment_attachment_inline_ready").abortSignal(signal)]);
 const user=userData.user;
 if(userError||!user?.email_confirmed_at)return {ok:false,error:json("denied",401)} as const;
 const assurance=assuranceForVerifiedUser(token,user);
 if(assurance.required||assurance.expiresAt<=Date.now())return {ok:false,error:json("denied",403)} as const;
 if(readyError||ready!==true)return {ok:false,error:json("unavailable",503)} as const;
 return {ok:true,viewer,worker,token,url,pub,owner:user.id,signal} as const;
}
type Context=Extract<Awaited<ReturnType<typeof setup>>,{viewer:unknown}>;
async function publish(c:Context,admissionId:string,s:CommentAttachmentScope,text:string,bytes:Uint8Array|null){
 const {data,error}=await c.viewer.rpc("hoopfeed_comment_attachment_inline_publish",{
  p_admission:admissionId,p_post:s.postId,p_parent:s.parentId,p_submission_sha:s.submissionDigest,p_text:text,
  p_bytes:bytes?Buffer.from(bytes).toString("base64"):null,
 }).abortSignal(c.signal);
 return !error&&typeof data==="string"&&uuid.test(data)?data:null;
}
export async function uploadCommentAttachment(request:Request){
 let hasReceipt=false;
 try{
  const c=await setup(request);if(!c.ok)return c.error;
  const key=process.env.OPENAI_API_KEY;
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
  const state:{admission?:string;scope?:CommentAttachmentScope;replay:boolean;conflict:boolean;committed?:string;closed?:boolean}={replay:false,conflict:false};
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
    if(state.replay&&typeof input.text==="string"){
     const existing=await publish(c,state.admission,s,input.text.trim(),null);
     if(existing){state.committed=existing;return "unavailable";}
     const receipt=await c.viewer.rpc("hoopfeed_comment_attachment_inline_receipt",{p_admission:state.admission}).abortSignal(signal);
     if(receipt.error||receipt.data!=="pending"){
      state.closed=!receipt.error&&receipt.data==="closed";
      return "unavailable";
     }
    }
    return key?"admitted":"unavailable";
   },reviewText:createCommentTextReviewer(key),reviewFrame:createCommentFrameReviewer(key),
  },c.signal);
  if(state.conflict)return json("conflict",409);
  const admission=state.admission,s=state.scope;
  if(state.committed)return json("committed",200,{commentId:state.committed});
  if(state.closed)return json("rejected",422);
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
  const {data:claim,error:claimError}=await c.worker.rpc("hoopfeed_comment_attachment_inline_claim",{
   p_owner:c.owner,p_admission:admission,p_submitted_sha:s.submissionDigest,p_canonical_sha:v.mediaDigest,p_media_type:v.contentType,p_proof:proof,
  }).abortSignal(c.signal).maybeSingle();
  const claimed=claim as {outcome?:unknown;object_id?:unknown;review_id?:unknown}|null;
  if(claimError||!claimed||!["claimed","existing"].includes(String(claimed.outcome))||typeof claimed.review_id!=="string"||!uuid.test(claimed.review_id))return json("pending",409);
  const recorded=await c.worker.rpc("hoopfeed_comment_attachment_inline_record_text",{p_owner:c.owner,p_admission:admission,p_proof:claimed.review_id,p_text_sha:hash(v.text)}).abortSignal(c.signal);
  if(recorded.error||recorded.data!==true)return json("pending",409);
  if(await authorize(s,c.signal)!==c.owner)return json("pending",409);
  const committed=await publish(c,admission,s,v.text,canonical);
  return committed?json("committed",state.replay?200:201,{commentId:committed}):json("pending",409);
 }catch{return hasReceipt?json("pending",409):json("unavailable",503);}
}

async function selectors(request:Request){
 const type=request.headers.get("content-type")??"";
 if(!/^application\/json(?:\s*;|$)/i.test(type))return null;
 const bytes=await readBody(request,8192);if(!bytes)return null;
 try{const value:unknown=JSON.parse(new TextDecoder().decode(bytes));return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;}catch{return null;}
}
async function visible(c:Context,postId:string,ids:string[]){
 const {data,error}=await c.viewer.rpc("hoopfeed_comment_attachment_inline_presence",{p_post:postId,p_ids:ids}).abortSignal(c.signal);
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
  const {postId,commentId}=body;
  const {data,error}=await c.viewer.rpc("hoopfeed_comment_attachment_inline_read",{p_post:postId,p_comment:commentId}).abortSignal(c.signal).maybeSingle();
  if(error)return json("unavailable",503);
  const row=data as {media_type?:unknown;media_base64?:unknown}|null;
  if(!row||typeof row.media_base64!=="string"||row.media_base64.length>2833000||
   typeof row.media_type!=="string"||!["image/jpeg","image/png","image/gif"].includes(row.media_type)||
   !/^[A-Za-z0-9+/=\n]+$/.test(row.media_base64))return json("denied",404);
  const compact=row.media_base64.replace(/\n/g,"");
  const bytes=Buffer.from(compact,"base64");
  if(bytes.byteLength<1||bytes.byteLength>limit||bytes.toString("base64")!==compact||
   !(await visible(c,postId,[commentId]))?.includes(commentId))return json("denied",404);
  c.signal.throwIfAborted();
  return new Response(new Uint8Array(bytes),{headers:{"Content-Type":row.media_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Length":String(bytes.byteLength)}});
 }catch{return json("unavailable",503);}
}

/** Read-only exact receipt recovery; never takes attachment bytes. */
export async function commentAttachmentReceipt(request:Request){
 try{
  const c=await setup(request);if(!c.ok)return c.error;
  const body=await selectors(request);
  if(!body||Object.keys(body).length!==3
   ||typeof body.postId!=="string"||!uuid.test(body.postId)
   ||typeof body.requestId!=="string"||!uuid.test(body.requestId)
   ||(body.parentId!==null&&(typeof body.parentId!=="string"||!uuid.test(body.parentId))))return json("invalid",400);
  const {data,error}=await c.viewer.rpc("hoopfeed_comment_attachment_inline_lookup",{
   p_post:body.postId,p_parent:body.parentId,p_request:body.requestId,
  }).abortSignal(c.signal).maybeSingle();
  if(error)return json("unavailable",503);
  const row=data as {status?:unknown;comment_id?:unknown}|null;
  if(row?.status==="pending"&&row.comment_id===null)return json("pending",200);
  if(row?.status==="committed"&&typeof row.comment_id==="string"&&uuid.test(row.comment_id))return json("committed",200,{commentId:row.comment_id});
  return json("denied",404);
 }catch{return json("unavailable",503);}
}
