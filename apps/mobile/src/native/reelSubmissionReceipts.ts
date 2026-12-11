export type ReelSubmission={post_id:string;caption:string;created_at:string;state:"eligible"|"pending_review"|"withdrawn"};
export type ReelSubmissionAction={action:"list"}|{action:"submit";postId:string;consent:true}|{action:"withdraw";postId:string};
export const reelSubmissionId=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const fail=()=>Error("Reel request not confirmed. Refresh before retrying.");
export function parseReelSubmissions(value:unknown):ReelSubmission[]{
 if(!Array.isArray(value)||value.length>50)throw fail();
 const seen=new Set<string>();
 return value.map(r=>{
  if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length!==4||!reelSubmissionId(r.post_id)||seen.has(r.post_id.toLowerCase())||typeof r.caption!=="string"||r.caption.length>160||typeof r.created_at!=="string"||!Number.isFinite(Date.parse(r.created_at))||typeof r.state!=="string"||!["eligible","pending_review","withdrawn"].includes(r.state))throw fail();
  seen.add(r.post_id.toLowerCase());return {post_id:r.post_id,caption:r.caption,created_at:r.created_at,state:r.state};
 });
}
export function confirmReelSubmissionReceipt(value:unknown,postId:string,state:"pending_review"|"withdrawn"):boolean{
 if(!value||typeof value!=="object"||Array.isArray(value)||!reelSubmissionId(postId))return false;
 const row=value as Record<string,unknown>;
 return Object.keys(row).length===2&&row.post_id===postId&&row.state===state;
}
