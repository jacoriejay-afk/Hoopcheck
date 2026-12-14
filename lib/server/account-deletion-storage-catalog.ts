// Server-only plan and readback for the frozen worker. No storage mutation here.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { removeApprovedAccountMedia } from "./account-deletion-cleanup.ts";
import type { DeletionLease } from "./account-deletion-orchestrator.ts";

type AbsenceAction = "absent"|"pre_auth_absent"|"final_absent"|"retire_group_media";
type StoragePlan = Parameters<typeof removeApprovedAccountMedia>[2];
type StorageGuards = Parameters<typeof removeApprovedAccountMedia>[3];
const invalid = () => Error("Approved Storage catalog not confirmed.");
const record = (v:unknown):v is Record<string,unknown> => v!==null && typeof v==="object" && !Array.isArray(v);
export function createDeletionStorageCatalog(admin:Pick<SupabaseClient,"rpc">) {
 async function query(lease:Pick<DeletionLease,"requestId"|"ownerId"|"fence">, action:"plan"|"object"|AbsenceAction,bucket?:string,path?:string) {
  const r=await admin.rpc("read_approved_deletion_storage",{
   p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence,p_action:action,
   p_bucket:bucket??null,p_path:path??null,
  }).abortSignal(AbortSignal.timeout(15000));
  if(r.error)throw invalid();
  return r.data as unknown;
 }
 async function assertAbsence(lease:Parameters<StorageGuards["assertNoRemainingMedia"]>[0],action:AbsenceAction){
  const r=await query(lease,action);
  if(!record(r)||r.requestId!==lease.requestId||r.ownerId!==lease.ownerId||
     r.policyVersion!==lease.policyVersion||r.action!==action||r.absent!==true)throw invalid();
 }
 return {
  storagePlan:async(lease:DeletionLease):Promise<StoragePlan>=>{
   const r=await query(lease,"plan");
   if(!record(r)||r.requestId!==lease.requestId||r.ownerId!==lease.ownerId||
      r.policyVersion!==lease.policyVersion||!Array.isArray(r.objects)||r.objects.length>10000)throw invalid();
   // The API deletion adapter validates every object and snapshots the plan
   // before use. No untrusted values are dispatched to Storage from this reader.
   return {requestId:lease.requestId,ownerId:lease.ownerId,policyVersion:lease.policyVersion,objects:r.objects};
  },
  readObject:async(lease:Parameters<StorageGuards["readObject"]>[0],bucket:string,path:string)=>{
   const r=await query(lease,"object",bucket,path);
   if(r===null)return null;
   if(!record(r)||r.bucket!==bucket||r.path!==path||r.ownerId!==lease.ownerId||
      typeof r.id!=="string"||(r.version!==null&&typeof r.version!=="string"))throw invalid();
   return {id:r.id,bucket,path,ownerId:lease.ownerId,version:r.version};
  },
  assertNoRemainingMedia:(lease:Parameters<StorageGuards["assertNoRemainingMedia"]>[0])=>assertAbsence(lease,"absent"),
  retireApprovedGroupMedia:(lease:DeletionLease)=>assertAbsence(lease,"retire_group_media"),
  assertPreAuthStorageAbsence:(lease:DeletionLease)=>assertAbsence(lease,"pre_auth_absent"),
  assertFinalStorageAbsence:(lease:DeletionLease)=>assertAbsence(lease,"final_absent"),
 };
}
