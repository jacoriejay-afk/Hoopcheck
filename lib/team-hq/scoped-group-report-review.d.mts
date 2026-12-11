import type {GroupScope} from "./scoped-group-membership.mjs";
export type ReportMode="pending"|"escalated";
export type ReportRow={reportId:string;kind:"post"|"comment";targetId:string;parentPostId:string|null;reason:"spam"|"harassment"|"unsafe_content"|"other";createdAt:string;body:string};
export type ReportQueue=GroupScope & {groupId:string;userId:string;mode:ReportMode;reports:ReportRow[]};
export type ReportOperation={action:"queue";mode:ReportMode}|{action:"decide";groupId:string;row:ReportRow;decision:"dismissed"|"escalated_for_removal"}|{action:"remove";groupId:string;row:ReportRow};
type Base={enabled:boolean;scope:GroupScope;userId:string;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_report_queue_for_club"|"fan_group_scoped_report_decide"|"fan_group_scoped_remove_reported",args:Record<string,string|number>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal};
export function requestScopedReportReview(input:Base & {operation:Extract<ReportOperation,{action:"queue"}>}):Promise<ReportQueue>;
export function requestScopedReportReview(input:Base & {operation:Exclude<ReportOperation,{action:"queue"}>}):Promise<unknown>;
