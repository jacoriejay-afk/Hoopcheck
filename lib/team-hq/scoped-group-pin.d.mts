import type {GroupScope,GroupMembership} from "./scoped-group-membership.mjs";
import type {GroupHistoryRow} from "./scoped-group-history.mjs";
export function requestScopedPin(input:{enabled:boolean;scope:GroupScope;userId:string;membership:GroupMembership;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_get_pin",args:Record<string,string>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal}):Promise<GroupHistoryRow|null>;
