import type {GroupMembership} from "./scoped-group-membership.mjs";
export function validSubmissionText(v:unknown):v is string;
export type SubmissionReceipt={directory:"men"|"women";clubId:string;groupId:string;userId:string;requestId:string;submissionId:string;kind:"post"|"comment";status:"pending";parentPostId:string|null};
export function requestScopedSubmission(input:{enabled:boolean;membership:GroupMembership;kind:"post"|"comment";parentPostId?:string|null;requestId:string;body:string;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_submit_text",args:Record<string,string|null>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal}):Promise<SubmissionReceipt>;
