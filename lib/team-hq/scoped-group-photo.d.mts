import type {GroupMembership,GroupScope} from "./scoped-group-membership.mjs";
export function validScopedPhotoFile(file:unknown):boolean;
export type PhotoReceipt=GroupScope & {ok:true;groupId:string;userId:string;requestId:string;submissionId:string;mediaId:string;status:"staged_verified";published:false};
export function requestScopedPhoto<T extends {type:string;size:number}>(input:{enabled:boolean;membership:GroupMembership;requestId:string;caption:string;file:T;getSession:()=>Promise<{userId:string;token:string}|null>;send:(input:GroupScope & {groupId:string;requestId:string;caption:string;file:T;token:string;signal:AbortSignal})=>Promise<unknown>;signal?:AbortSignal}):Promise<PhotoReceipt>;
