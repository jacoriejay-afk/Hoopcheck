type ClaimIdentity={id:string;entity_type:unknown;entity_id:unknown;team_directory?:unknown;requester_id:string;status:unknown;organization_email?:unknown;proof_document_path?:unknown};
type Scope={owner:string;bearer:string};
type Patch={status:"approved"|"rejected";admin_note:string|null;reviewed_by:string;reviewed_at:string};
export function claimApprovalReady(claim:ClaimIdentity|null,scoped:boolean):boolean;
export function confirmClaimDecision<T extends ClaimIdentity&{reviewed_by:string|null;reviewed_at:string|null;admin_note:string|null}>(args:{claim:ClaimIdentity;scoped:boolean;status:"approved"|"rejected";note:string;scope:Scope;reviewedAt:string;assertReviewer:(scope:Scope)=>Promise<void>;write:(patch:Patch)=>PromiseLike<unknown>;read:()=>PromiseLike<T|null>}):Promise<T>;
