import {reelEditorText} from "../../../../lib/mobile-copy/reel-editor-copy.ts";
export const reelProgressLabels={
 eligible:"Eligible to submit",
 awaiting_review:"Awaiting source review",
 processing:"Processing video",
 moderating:"Automated moderation",
 human_review:"Awaiting human review",
 approved_held:"Approved · publication on hold",
 publication_eligible:"Approved for catalog · playback subject to availability",
 rejected:"Not approved",
 revoked:"Approval revoked",
 unavailable:"Source or access no longer available",
 withdrawn:"Withdrawn",
} as const;
export type ReelProgress=keyof typeof reelProgressLabels;
export type ReelSubmission={post_id:string;caption:string;created_at:string;state:"eligible"|"pending_review"|"withdrawn";progress?:ReelProgress};
export function reelProgressLabel(row:ReelSubmission,language="en"){
 const progress=row.progress??(row.state==="pending_review"?"awaiting_review":row.state);
 return reelEditorText(language,`progress_${progress}`);
}
export type ReelSubmissionAction={action:"list"}|{action:"get";postId:string}|{action:"submit";postId:string;consent:true;targeted?:true;coverMs?:number}|{action:"withdraw";postId:string;targeted?:true};
export const reelSubmissionId=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const fail=()=>Error("Reel request not confirmed. Refresh before retrying.");
export function parseReelSubmissions(value:unknown):ReelSubmission[]{
 if(!Array.isArray(value)||value.length>50)throw fail();
 const seen=new Set<string>();
 return value.map(r=>{
  if(!r||typeof r!=="object"||Array.isArray(r)||![4,5].includes(Object.keys(r).length)||!reelSubmissionId(r.post_id)||seen.has(r.post_id.toLowerCase())||typeof r.caption!=="string"||r.caption.length>160||typeof r.created_at!=="string"||!Number.isFinite(Date.parse(r.created_at))||typeof r.state!=="string"||!["eligible","pending_review","withdrawn"].includes(r.state))throw fail();
  const keys=Object.keys(r);
  if(keys.some(key=>!["post_id","caption","created_at","state","progress"].includes(key)))throw fail();
  if("progress" in r&&(typeof r.progress!=="string"||!Object.hasOwn(reelProgressLabels,r.progress)||
   (r.state==="eligible"&&r.progress!=="eligible")||(r.state==="withdrawn"&&r.progress!=="withdrawn")||
   (r.state==="pending_review"&&["eligible","withdrawn"].includes(r.progress))))throw fail();
  seen.add(r.post_id.toLowerCase());return {post_id:r.post_id,caption:r.caption,created_at:r.created_at,state:r.state,...("progress" in r?{progress:r.progress}:{})};
 });
}
export function confirmReelSubmissionReceipt(value:unknown,postId:string,state:"pending_review"|"withdrawn"):boolean{
 if(!value||typeof value!=="object"||Array.isArray(value)||!reelSubmissionId(postId))return false;
 const row=value as Record<string,unknown>;
 return Object.keys(row).length===2&&row.post_id===postId&&row.state===state;
}
/** Local-only drafts must not dispatch a Feed source mutation. An exact
 * details route may only submit the specific source it opened; the RPC still
 * performs owner, consent, and source eligibility verification. */
export function canSubmitReelSource(input:{
 legacyDraftOnly:boolean; managementOnly:boolean; consent:boolean; canCreate:boolean;
 postId:string; selected:string|null; target:string|null;
}):boolean{
 return !input.legacyDraftOnly&&input.consent&&input.canCreate&&reelSubmissionId(input.postId)&&
  (!input.managementOnly||(input.selected===input.postId&&input.target===input.selected));
}
/** Navigation selects a public post ID only; the caller-bound RPC decides eligibility. */
export const reelSourceHint=(value:unknown):string|null=>reelSubmissionId(value)?value.toLowerCase():null;
export function canLinkReelSource(enabled:boolean,canWrite:boolean,role:unknown,owner:unknown,post:{id:unknown;author_id:unknown;expires_at?:unknown;shared_post_id?:unknown;post_kind?:unknown;video_url?:unknown}):boolean{
 return enabled&&canWrite&&role==="player"&&reelSubmissionId(owner)&&reelSubmissionId(post.id)&&post.author_id===owner&&post.expires_at===null&&!post.shared_post_id&&post.post_kind!=="story"&&typeof post.video_url==="string"&&new RegExp("^hoopfeed-private-videos/"+owner+"/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](mp4|mov|webm)$").test(post.video_url);
}
export function parseExactReelSource(value:unknown,postId:string):ReelSubmission[]{
 const rows=parseReelSubmissions(value);
 if(!reelSubmissionId(postId)||rows.length>1||rows.some(row=>row.post_id!==postId))throw fail();
 return rows;
}
/** Browser metadata is a preflight hint only; the reviewed worker verifies the actual bytes. */
export function reelSourceDurationValid(seconds:unknown):boolean{
 return typeof seconds==="number"&&Number.isFinite(seconds)&&seconds>0&&seconds<=60;
}

/** Branded export duration includes the mandatory end card; the worker still validates the actual bytes. */
export function hoopCamReelSourceEligible(receipt:{durationSeconds:unknown;sizeBytes:unknown;contentType:unknown;watermarkApplied:unknown;endCardApplied:unknown}):boolean{
 return reelSourceDurationValid(receipt.durationSeconds)&&typeof receipt.sizeBytes==="number"&&Number.isSafeInteger(receipt.sizeBytes)&&receipt.sizeBytes>0&&receipt.sizeBytes<=50*1024*1024&&receipt.contentType==="video/mp4"&&receipt.watermarkApplied===true&&receipt.endCardApplied===true;
}

/** Only transport failures can have committed a mutation without an ACK.
 * Permission errors and malformed receipts never take this recovery path. */
export class ReelMutationTransportUncertain extends Error {}
export async function reelMutationAcknowledgement(mutate:()=>Promise<unknown>):Promise<{uncertain:false;ack:unknown}|{uncertain:true;ack:undefined}>{
 try{return {uncertain:false,ack:await mutate()};}
 catch(error){if(!(error instanceof ReelMutationTransportUncertain))throw error;return {uncertain:true,ack:undefined};}
}

/** A private view of explicitly approved owner submissions, not a playable or public catalog.
 * The caller must supply the current, owner-authorized list response. Legacy
 * submissions without explicit progress never count as approved highlights. */
export function approvedHighlightCollection(rows: readonly ReelSubmission[]): ReelSubmission[] {
 return rows.filter(row => row.state === "pending_review" &&
  (row.progress === "approved_held" || row.progress === "publication_eligible"));
}
