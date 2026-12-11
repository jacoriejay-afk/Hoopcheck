import type {GroupMembership,GroupScope} from "./scoped-group-membership.mjs";
export type ReportReason="spam"|"harassment"|"unsafe_content"|"other";
export const reportReasons:readonly ReportReason[];
export type ReportReceipt=GroupScope & {groupId:string;userId:string;postId:string;commentId?:string;reportId:string;status:"recorded"};
export function requestScopedReport(input:{enabled:boolean;membership:GroupMembership;postId:string;commentId?:string|null;reason:ReportReason;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_report_post"|"fan_group_scoped_report_comment",args:Record<string,string>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal}):Promise<ReportReceipt>;
