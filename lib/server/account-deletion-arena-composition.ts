// REVIEW ONLY. Compose Arena's accepted partial erasure into the existing
// account-deletion effect boundary; never register a live worker here.
import type {SupabaseClient} from "@supabase/supabase-js";
import type {DeletionEffects,DeletionLease} from "./account-deletion-orchestrator";
import {eraseApprovedVenueAttendance} from "./account-deletion-arena.ts";
const enabled=()=>process.env.ACCOUNT_DELETION_WORKER_ENABLED==="true"&&process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED==="true"&&process.env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED==="true";
const step="remove_or_anonymize_user_data" as const;
const verifyStep="verify_erasure" as const;
// Other relational categories must already have a separately reviewed effect.
// This wrapper cannot invent or certify that effect; explicit approval and
// complete effects registration remain release gates.
export function composeArenaDeletionEffects(admin:SupabaseClient,base:DeletionEffects,assertFrozen:(lease:DeletionLease)=>Promise<void>,approvedPolicyVersion:string):DeletionEffects{
 if(!approvedPolicyVersion.trim()||approvedPolicyVersion.length>100||typeof base[step]!=="function"||typeof base[verifyStep]!=="function")throw Error("Approved deletion effects required.");
 const registered=Object.freeze({...base});
 const boundary=async(lease:DeletionLease)=>{
  if(!enabled()||lease.policyVersion!==approvedPolicyVersion)throw Error("Arena deletion scope unavailable.");
  await assertFrozen(lease);
  const result=await admin.rpc("assert_account_deletion_worker",{p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence});
  if(result.error||result.data!==true||!enabled())throw Error("Deletion lease unavailable.");
 };
 const validate=(receipt:{confirmed:true;receipt:string})=>{
  if(receipt?.confirmed!==true||typeof receipt.receipt!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(receipt.receipt)||receipt.receipt.startsWith("arena_"))throw Error("Non-Arena deletion effect not confirmed.");
 };
 return {...registered,
  [step]:async(lease,key)=>{
   if(key!==lease.requestId+":"+step)throw Error("Deletion key invalid.");
   await boundary(lease);
   const arena=await eraseApprovedVenueAttendance(admin,lease,assertFrozen);
   if(arena.confirmed!==true||arena.receipt!=="arena_attendance_erasure_verified"||arena.fullStep8Complete!==false)throw Error("Arena erasure not confirmed.");
   await boundary(lease);
   const other=await registered[step](lease,key);
   validate(other);
   await boundary(lease);
   return {confirmed:true,receipt:"arena_and_approved_relational_erasure_verified"};
  },
  [verifyStep]:async(lease,key)=>{
   if(key!==lease.requestId+":"+verifyStep)throw Error("Deletion key invalid.");
   await boundary(lease);
   const r=await admin.rpc("verify_approved_deletion_arena_absence",{p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence});
   if(r.error||r.data!==true)throw Error("Arena erasure absence not confirmed.");
   await boundary(lease);
   const other=await registered[verifyStep](lease,key);
   validate(other);
   await boundary(lease);
   return {confirmed:true,receipt:"arena_and_approved_account_absence_verified"};
  }
 };
}
