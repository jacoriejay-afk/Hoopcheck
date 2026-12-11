import type {GroupMembership,GroupScope} from "./scoped-group-membership.mjs";
export type InboxKind="approved_for_publication"|"rejected"|"publication_recorded"|"removed"|"reply";
export type InboxEvent={submissionId:string;kind:InboxKind;createdAt:string;read:boolean};
export type InboxOperation={action:"list"}|{action:"mark";submissionId:string;kind:InboxKind};
type Scope=GroupScope & {groupId:string;userId:string};
type Base={enabled:boolean;membership:GroupMembership;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_inbox"|"fan_group_scoped_mark_inbox_read",args:Record<string,string|number>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal};
export function requestScopedInbox(input:Base & {operation:{action:"list"}}):Promise<Scope & {events:InboxEvent[]}>;
export function requestScopedInbox(input:Base & {operation:{action:"mark";submissionId:string;kind:InboxKind}}):Promise<Scope & {submissionId:string;kind:InboxKind;read:true}>;
