import type {SupabaseClient} from "@supabase/supabase-js";
import type {DeletionLease} from "../server/account-deletion-orchestrator.ts";
export function cleanupStorageReel(input:{client:Pick<SupabaseClient,"rpc"|"storage">;postId:string;fence:string;deletion?:DeletionLease;assertCurrent?:()=>Promise<void>;enabled?:boolean}):Promise<"disabled"|"held"|"confirmed">;
export function cleanupDeletionStorageReels(input:{client:Pick<SupabaseClient,"rpc"|"storage">;lease:DeletionLease;assertCurrent:()=>Promise<void>}):Promise<{confirmed:true;receipt:"approved_storage_reel_media_absent"}>;
