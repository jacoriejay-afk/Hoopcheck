import type {GroupScope,GroupMembership} from "./scoped-group-membership.mjs";
import type {GroupHistoryRow} from "./scoped-group-history.mjs";
export function requestScopedPin(input:{enabled:boolean;scope:GroupScope;userId:string;membership:GroupMembership;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_get_pin",args:Record<string,string>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal}):Promise<GroupHistoryRow|null>;

export type PinManagementQueue=GroupScope & {groupId:string;userId:string;posts:GroupHistoryRow[];pinnedPostId:string|null;pinVersion:string|null};
export type PinManagementOperation={action:"queue";cursor:{id:string;createdAt:string}|null}|{action:"pin"|"unpin";groupId:string;postId:string;pinVersion:string|null};
type PinManagementBase={enabled:boolean;scope:GroupScope;userId:string;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_pin_queue"|"fan_group_scoped_change_pin",args:Record<string,string|null>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal};
export function requestScopedPinManagement(input:PinManagementBase & {operation:Extract<PinManagementOperation,{action:"queue"}>}):Promise<PinManagementQueue>;
export function requestScopedPinManagement(input:PinManagementBase & {operation:Exclude<PinManagementOperation,{action:"queue"}>}):Promise<unknown>;
