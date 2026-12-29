// REVIEW ONLY. Compose Arena's accepted partial erasure into the existing
// account-deletion effect boundary; never register a live worker here.
import type {SupabaseClient} from "@supabase/supabase-js";
import type {DeletionEffects,DeletionLease} from "./account-deletion-orchestrator";
import {eraseApprovedVenueAttendance} from "./account-deletion-arena.ts";
const mode=()=>{
 if(process.env.ACCOUNT_DELETION_WORKER_ENABLED!=="true")return null;
 const unverified=process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED==="true";
 const venue=process.env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED==="true";
 const zero=process.env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED==="true";
 if(zero)return process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED==="true"&&!unverified&&!venue?"zero" as const:null;
 return unverified&&venue?"full" as const:null;
};
type ArenaMode=NonNullable<ReturnType<typeof mode>>;
const step="remove_or_anonymize_user_data" as const;
const verifyStep="verify_erasure" as const;
// Other relational categories must already have a separately reviewed effect.
// This wrapper cannot invent or certify that effect; explicit approval and
// complete effects registration remain release gates.
export function composeArenaDeletionEffects(admin:SupabaseClient,base:DeletionEffects,assertFrozen:(lease:DeletionLease)=>Promise<void>,approvedPolicyVersion:string):DeletionEffects{
 if(!approvedPolicyVersion.trim()||approvedPolicyVersion.length>100||typeof base[step]!=="function"||typeof base[verifyStep]!=="function")throw Error("Approved deletion effects required.");
 const registered=Object.freeze({...base});
 const boundary=async(lease:DeletionLease,expected:ArenaMode)=>{
  if(mode()!==expected||lease.policyVersion!==approvedPolicyVersion)throw Error("Arena deletion scope unavailable.");
  await assertFrozen(lease);
  const result=await admin.rpc("assert_account_deletion_worker",{p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence});
  if(result.error||result.data!==true||mode()!==expected)throw Error("Deletion lease unavailable.");
 };
 const zeroProof=async(lease:DeletionLease)=>{
  const result=await admin.rpc("deletion_ordinary_zero_arena_guard",{p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence,p_policy:lease.policyVersion});
  if(result.error||result.data!==true||mode()!=="zero")throw Error("Ordinary Arena zero-data proof unavailable.");
 };
 const validate=(receipt:{confirmed:true;receipt:string})=>{
  if(receipt?.confirmed!==true||typeof receipt.receipt!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(receipt.receipt)||receipt.receipt.startsWith("arena_"))throw Error("Non-Arena deletion effect not confirmed.");
 };
 return {...registered,
  [step]:async(lease,key)=>{
   if(key!==lease.requestId+":"+step)throw Error("Deletion key invalid.");
   const expected=mode();if(expected===null)throw Error("Arena deletion scope unavailable.");
   await boundary(lease,expected);
   if(expected==="zero")await zeroProof(lease);
   else {
    const arena=await eraseApprovedVenueAttendance(admin,lease,assertFrozen);
    if(arena.confirmed!==true||arena.receipt!=="arena_attendance_erasure_verified"||arena.fullStep8Complete!==false)throw Error("Arena erasure not confirmed.");
   }
   await boundary(lease,expected);
   const other=await registered[step](lease,key);
   validate(other);
   await boundary(lease,expected);
   if(expected==="zero"){await zeroProof(lease);await boundary(lease,expected);}
   return {confirmed:true,receipt:"arena_and_approved_relational_erasure_verified"};
  },
  [verifyStep]:async(lease,key)=>{
   if(key!==lease.requestId+":"+verifyStep)throw Error("Deletion key invalid.");
   const expected=mode();if(expected===null)throw Error("Arena deletion scope unavailable.");
   await boundary(lease,expected);
   if(expected==="zero")await zeroProof(lease);
   else {
    const r=await admin.rpc("verify_approved_deletion_arena_absence",{p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence});
    if(r.error||r.data!==true)throw Error("Arena erasure absence not confirmed.");
   }
   await boundary(lease,expected);
   const other=await registered[verifyStep](lease,key);
   validate(other);
   await boundary(lease,expected);
   if(expected==="zero"){await zeroProof(lease);await boundary(lease,expected);}
   return {confirmed:true,receipt:"arena_and_approved_account_absence_verified"};
  }
 };
}
