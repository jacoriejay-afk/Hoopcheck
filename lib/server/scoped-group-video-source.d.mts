import type {SupabaseClient} from "@supabase/supabase-js";
export const videoSourceBucket:string;
export function scopedVideoSourcePath(input:{directory:string;groupId:string;authorId:string;submissionId:string;mediaId:string}):string;
export function issueScopedVideoSource(input:{admin:SupabaseClient;caller:SupabaseClient;actorId:string;scope:{directory:"men"|"women";clubId:string;groupId:string};requestId:string;caption:string;byteCount:number;sha256:string;signal?:AbortSignal;env?:Record<string,string|undefined>}):Promise<{directory:"men"|"women";clubId:string;groupId:string;userId:string;requestId:string;submissionId:string;mediaId:string;byteCount:number;sha256:string;bucket:string;path:string;token:string;status:"upload_authorized";published:false}>;
