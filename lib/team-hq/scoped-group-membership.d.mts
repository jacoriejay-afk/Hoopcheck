export type GroupScope={directory:"men"|"women";clubId:string};
export type GroupMembership=GroupScope & {groupId:string;userId:string;member:boolean};
export type MembershipOperation={action:"summary"}|{action:"join"|"leave";groupId:string};
export function validScopedMembershipReceipt(value:unknown,scope:GroupScope,userId:string,groupId?:string):value is GroupMembership;
export function requestScopedMembership(input:{enabled:boolean;scope:GroupScope;userId:string;operation:MembershipOperation;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_self_summary"|"fan_group_scoped_self_mutate",args:Record<string,string>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal}):Promise<GroupMembership>;

export function scopedMembershipAuthTransition(event:string,currentOwner:string,sessionOwner:string|undefined|null):{owner:string;reset:boolean};
