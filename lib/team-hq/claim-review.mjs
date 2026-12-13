import {claimKey,mayApproveClaim} from "./claim-directory.mjs";

// The server retains final authority. Do not offer approval when required
// evidence is missing or when this directory has not been accepted.
export function claimApprovalReady(claim,scoped){
 return mayApproveClaim(claim,scoped)&&(claim.entity_type!=="team"||(
  typeof claim.organization_email==="string"&&claim.organization_email.trim().length>0&&
  typeof claim.proof_document_path==="string"&&claim.proof_document_path.trim().length>0));
}

/** A claim decision is one mutation, followed by a separately authorized
 * readback. A lost response is not permission to replay the write. */
export async function confirmClaimDecision({claim,scoped,status,note,scope,reviewedAt,assertReviewer,write,read}){
 const validStatus=status==="approved"||status==="rejected";
 const key=claim&&claimKey(claim.entity_type,claim.entity_id,claim.team_directory,scoped);
 if(!validStatus||!key||claim.status!=="pending"||status==="approved"&&!claimApprovalReady(claim,scoped)||
    typeof scope?.owner!=="string"||typeof scope?.bearer!=="string"||
    typeof reviewedAt!=="string"||!Number.isFinite(Date.parse(reviewedAt))||typeof note!=="string"||note.length>1000)throw Error("Claim decision is unavailable.");
 const patch={status,admin_note:note.trim()||null,reviewed_by:scope.owner,reviewed_at:reviewedAt};
 await assertReviewer(scope);
 // The mutation is intentionally never retried, even on transport failure.
 try{await write(patch);}catch{}
 await assertReviewer(scope);
 const row=await read();
 await assertReviewer(scope);
 if(!row||row.id!==claim.id||row.requester_id!==claim.requester_id||
    claimKey(row.entity_type,row.entity_id,row.team_directory,scoped)!==key||row.status!==status||
    row.reviewed_by!==scope.owner||Date.parse(row.reviewed_at)!==Date.parse(reviewedAt)||row.admin_note!==patch.admin_note)
  throw Error("Claim decision could not be confirmed. Refresh the queue before retrying.");
 return row;
}
