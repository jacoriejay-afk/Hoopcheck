import {reelSubmissionId,type ReelSubmission} from "./reelSubmissionReceipts.ts";

const words=["Published","Review","Processing","Paused","Rejected","Withdrawn","Unavailable"] as const;
export type StudioStatus=(typeof words)[number];
export type StudioReceipt={id:string;status:StudioStatus};
export const studioStatusLimit=24;
export const studioStatusLifetime=24*60*60*1000;
export function studioReceipt(row: ReelSubmission): StudioReceipt|null {
 if(row.state==="eligible")return null; // Existing Feed videos are not Reel submissions.
 const status:StudioStatus=row.state==="withdrawn"?"Withdrawn":row.progress==="processing"?"Processing":
 row.progress==="rejected"?"Rejected":row.progress==="unavailable"||row.progress==="revoked"?"Unavailable":
 row.progress==="approved_held"||row.progress==="publication_eligible"?"Paused":"Review";
 return {id:row.post_id,status};
}
export function studioCachedRows(input:unknown,owner:string,now=Date.now()):StudioReceipt[]{
 if(!input||typeof input!=="object")return [];
 const v=input as {owner?:unknown;time?:unknown;rows?:unknown};
 if(v.owner!==owner||typeof v.time!=="number"||!Number.isFinite(v.time)||v.time>now||now-v.time>studioStatusLifetime||
    !Array.isArray(v.rows)||v.rows.length>studioStatusLimit)return [];
 const seen=new Set<string>(), out:StudioReceipt[]=[];
 for(const row of v.rows){
  if(!row||!reelSubmissionId(row.id)||!words.includes(row.status)||seen.has(row.id.toLowerCase()))return [];
  seen.add(row.id.toLowerCase());
  out.push({id:row.id,status:row.status});
 }
 return out;
}
