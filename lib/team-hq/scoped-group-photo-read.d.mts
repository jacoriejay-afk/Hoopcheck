import type {GroupScope} from "./scoped-group-membership.mjs";
export function requestScopedPhotoRead(input:{enabled:boolean;origin:string;scope:GroupScope;userId:string;groupId:string;submissionId:string;mode:"member"|"review";getSession:()=>Promise<{userId:string;token:string}|null>;signal?:AbortSignal;request?:typeof fetch}):Promise<string>;
