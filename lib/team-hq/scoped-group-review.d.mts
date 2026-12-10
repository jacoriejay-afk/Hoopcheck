import type {GroupScope} from "./scoped-group-membership.mjs";
export type ReviewDecision="approved_for_publication"|"rejected";
export type ReviewRow={id:string;authorId:string;kind:"post"|"comment";parentPostId:string|null;body:string;createdAt:string};
export type ReviewQueue=GroupScope & {groupId:string;userId:string;submissions:ReviewRow[]};
export type ReviewReceipt=GroupScope & {groupId:string;userId:string;submissionId:string;decision:ReviewDecision;published:false};
type Base={enabled:boolean;scope:GroupScope;userId:string;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_review_queue_for_club"|"fan_group_scoped_review_decide",args:Record<string,string|number>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal};
export function requestScopedReview(input:Base & {operation:{action:"queue"}}):Promise<ReviewQueue>;
export function requestScopedReview(input:Base & {operation:{action:"decide";groupId:string;submissionId:string;decision:ReviewDecision}}):Promise<ReviewReceipt>;
