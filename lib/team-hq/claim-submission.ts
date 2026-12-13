export type ClaimTarget={owner:string;entityType:"team"|"coach";entityId:string;directory:"men"|"women"|null;scoped:boolean};
export type ClaimStatus="pending"|"approved"|"rejected";
export type ClaimReceipt={id:string;entity_type:"team"|"coach";entity_id:string;requester_id:string;status:ClaimStatus;team_directory?:string|null;proof_document_path?:string|null;organization_email?:string|null};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export function confirmClaimReceipt(value:unknown,target:ClaimTarget,proof?:{path:string;email:string}):ClaimReceipt{
 if(!value||typeof value!=="object")throw Error("Claim status could not be verified.");
 const row=value as ClaimReceipt;
 if(!uuid(row.id)||!uuid(target.owner)||!uuid(target.entityId)||row.requester_id!==target.owner||row.entity_id!==target.entityId||row.entity_type!==target.entityType||target.scoped&&row.team_directory!==target.directory||!["pending","approved","rejected"].includes(row.status))throw Error("Claim status could not be verified.");
 if(proof&&(row.proof_document_path!==proof.path||row.organization_email!==proof.email||!proof.path.startsWith(target.owner+"/")))throw Error("Claim evidence receipt could not be verified.");
 return row;
}
export async function submitVerifiedClaim(input:{
 target:ClaimTarget;proof:{path:string;email:string};current:()=>Promise<void>;findActive:()=>Promise<unknown|null>;upload:()=>Promise<void>;insert:()=>Promise<unknown>;readExact:()=>Promise<unknown|null>;
}):Promise<{status:ClaimStatus;existing:boolean}>{
 const {target,proof,current}=input;
 await current();
 const existing=await input.findActive();await current();
 if(existing!==null){const row=confirmClaimReceipt(existing,target);if(row.status==="rejected")throw Error("Claim status could not be verified.");return {status:row.status,existing:true};}
 if(!proof.path.startsWith(target.owner+"/"))throw Error("Invalid evidence scope.");
 await input.upload();await current();
 // A lost response is not proof of failure. Never replay this insert.
 try{await input.insert();}catch{/* exact persisted readback below */}
 await current();
 const persisted=await input.readExact();await current();
 return {status:confirmClaimReceipt(persisted,target,proof).status,existing:false};
}
