import type {GroupScope,GroupMembership} from "./scoped-group-membership.mjs";
export type GroupHistoryCursor={createdAt:string;id:string};
export type ScopedFanCredits={mentions:string[];collaborator:string|null};
export const scopedFanCreditsAccepted:boolean;
export type GroupHistoryRow=GroupHistoryCursor & {authorId:string;body:string;credits?:ScopedFanCredits;mediaKind?:"photo"|"video"|"video_pending"|null};
export function requestScopedHistory(input:{enabled:boolean;scope:GroupScope;userId:string;membership:GroupMembership;kind:"posts"|"comments";postId?:string;cursor?:GroupHistoryCursor|null;limit?:number;creditsEnabled?:boolean;getSession:()=>Promise<{userId:string;token:string}|null>;rpc:(name:"fan_group_scoped_history_posts"|"fan_group_scoped_history_comments",args:Record<string,string|number|null>,token:string,signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>;signal?:AbortSignal}):Promise<{rows:GroupHistoryRow[];nextCursor:GroupHistoryCursor|null}>;
