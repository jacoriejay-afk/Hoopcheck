import type {SupabaseClient} from "@supabase/supabase-js";
type Reservation={directory:"men"|"women";groupId:string;authorId:string;submissionId:string;mediaId:string;mime:string;byteCount:number};
type ReadProof=Readonly<Reservation & {bucket:string;path:string;sha256:string;viewerId:string}>;
export function readScopedPhoto(input:{admin:SupabaseClient;reservation:Reservation;viewerId:string;sha256:string;guards:{assertReadable:(proof:ReadProof)=>Promise<boolean>};env?:Record<string,string|undefined>}):Promise<{bytes:Buffer;mime:string;cacheControl:string}>;
