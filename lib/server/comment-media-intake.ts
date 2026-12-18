import {createHash} from "node:crypto";
import {isLegacyGifOnlyReply} from "../../apps/mobile/src/native/replyGifs.ts";
import {screenFeedTrust} from "../hoopfeed/trust-screening.ts";
import {
  reviewCommentMedia,
  type CommentMediaKind,
  type ReviewCommentFrame,
} from "./comment-media-review.ts";

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const prohibited=/\b(?:fuck|fucking|fucked|shit|bullshit|bitch|asshole|motherfucker|cunt|nigger|nigga|faggot|slut|whore)\b/i;
const maxBytes=2*1024*1024;
const digest=(bytes:string|Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const id=(value:unknown)=>typeof value==="string"&&uuid.test(value)?value.toLowerCase():null;

export type CommentAttachmentScope=Readonly<{postId:string;parentId:string|null;requestId:string;submissionDigest:string}>;
type ModerationDecision="clear"|"flagged"|"unavailable";
type ReviewedMedia=Extract<Awaited<ReturnType<typeof reviewCommentMedia>>,{status:"approved"}>;
type Rejection={status:"invalid"|"denied"|"rate-limited"|"rejected"|"unavailable"};
export type PreparedCommentAttachment=Readonly<{
 owner:string;scope:CommentAttachmentScope;text:string;kind:CommentMediaKind;
 bytes:Uint8Array;mediaDigest:string;contentType:ReviewedMedia["contentType"];width:number;height:number;frames:number;
}>;
type Prepared={status:"prepared";value:PreparedCommentAttachment};
const preparedArtifacts=new WeakSet<PreparedCommentAttachment>();

/** Bytes may be mutated by a mistaken downstream consumer; hand workers an
 * authenticated defensive copy, never arbitrary bytes from a request body. */
export function verifiedCommentAttachmentBytes(artifact:PreparedCommentAttachment){
 if(!preparedArtifacts.has(artifact))return null;
 const copy=Buffer.from(artifact.bytes);
 return digest(copy)===artifact.mediaDigest?copy:null;
}

type Dependencies={
 /** Must grant only the caller's confirmed live session, verified email, MFA,
  * write entitlement, and exact post/parent visibility through caller RLS. */
 authorize:(scope:CommentAttachmentScope,signal:AbortSignal)=>Promise<string|null>;
 /** Must claim a real rate-limit slot; no writer or upload capability here. */
 admit:(owner:string,scope:CommentAttachmentScope,signal:AbortSignal)=>Promise<"admitted"|"limited"|"unavailable">;
 reviewText:(text:string,signal:AbortSignal)=>Promise<ModerationDecision>;
 reviewFrame:ReviewCommentFrame;
};

/**
 * Private preparation only. No response, temporary object, database row, or
 * attachment URL is emitted from this boundary. The output is not a receipt:
 * a future atomic publisher must claim the exact idempotency key/digests and
 * re-check live scope before writing or adopting bytes.
 */
export async function prepareCommentAttachment(input:unknown,deps:Dependencies,requestSignal:AbortSignal):Promise<Prepared|Rejection>{
 if(!input||typeof input!=="object"||Array.isArray(input))return {status:"invalid"};
 const data=input as Record<string,unknown>;
 if(Object.keys(data).some(key=>!["postId","parentId","requestId","text","kind","bytes"].includes(key)))return {status:"invalid"};
 const postId=id(data.postId),requestId=id(data.requestId);
 const parentId=data.parentId==null?null:id(data.parentId);
 const text=typeof data.text==="string"?data.text.trim():"";
 const kind=data.kind;
 if(!postId||!requestId||(data.parentId!=null&&!parentId)||!text||text.length>1000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||isLegacyGifOnlyReply(text)
   ||(kind!=="photo"&&kind!=="gif"&&kind!=="sticker")||!(data.bytes instanceof Uint8Array)||data.bytes.byteLength<12||data.bytes.byteLength>maxBytes)return {status:"invalid"};
 // Detach caller-owned mutable buffers before the first asynchronous check.
 const inputBytes=Buffer.from(data.bytes);
 const scope=Object.freeze({postId,parentId,requestId,submissionDigest:digest(JSON.stringify([postId,parentId,text,kind,digest(inputBytes)]))});
 const signal=AbortSignal.any([requestSignal,AbortSignal.timeout(35_000)]);
 try{
  signal.throwIfAborted();
  const owner=id(await deps.authorize(scope,signal));
  signal.throwIfAborted();
  if(!owner)return {status:"denied"};
  const admission=await deps.admit(owner,scope,signal);
  signal.throwIfAborted();
  if(admission!=="admitted")return {status:admission==="limited"?"rate-limited":"unavailable"};
  if(prohibited.test(text)||screenFeedTrust(text).blockCredentialRequest)return {status:"rejected"};
  const verdict=await deps.reviewText(text,signal);
  signal.throwIfAborted();
  if(verdict!=="clear")return {status:verdict==="flagged"?"rejected":"unavailable"};
  const reviewed=await reviewCommentMedia(kind,inputBytes,(frame,frameSignal)=>deps.reviewFrame(frame,AbortSignal.any([signal,frameSignal])));
  signal.throwIfAborted();
  if(reviewed.status!=="approved")return {status:reviewed.status};
  // Long moderation leaves time for blocks, archives, account revocation,
  // entitlement loss, expiry, or parent removal. Check the exact target again.
  const finalOwner=id(await deps.authorize(scope,signal));
  signal.throwIfAborted();
  if(finalOwner!==owner)return {status:"denied"};
  const value=Object.freeze({owner,scope,text,kind,bytes:reviewed.bytes,mediaDigest:digest(reviewed.bytes),
    contentType:reviewed.contentType,width:reviewed.width,height:reviewed.height,frames:reviewed.frames});
  preparedArtifacts.add(value);
  return {status:"prepared",value};
 }catch{
  return {status:"unavailable"};
 }
}

/** Same provider/model as existing HoopFeed text moderation; strict result and
 * no raw content or provider response is ever logged. */
export function createCommentTextReviewer(key:string|undefined,request:typeof fetch=fetch):Dependencies["reviewText"]{
 return async(text,signal)=>{
  if(!key||signal.aborted)return "unavailable";
  try{
   const response=await request("https://api.openai.com/v1/moderations",{
    method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify({model:"omni-moderation-latest",input:[{type:"text",text}]}),
    signal:AbortSignal.any([signal,AbortSignal.timeout(8_000)]),cache:"no-store",redirect:"error",
   });
   if(!response.ok||response.redirected)return "unavailable";
   const body=await response.json() as {results?:Array<{flagged?:unknown}>}|null;
   if(body?.results?.length!==1||typeof body.results[0]?.flagged!=="boolean")return "unavailable";
   return body.results[0].flagged?"flagged":"clear";
  }catch{return "unavailable";}
 };
}
