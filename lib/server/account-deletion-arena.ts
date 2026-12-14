import type {SupabaseClient} from "@supabase/supabase-js";
import type {DeletionLease} from "./account-deletion-orchestrator";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const count=(n:unknown)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
// Deliberately separate from the full step-8 effect. The caller must compose
// it with other approved sub-operations and independently verify all receipts.
export async function eraseApprovedUnverifiedAttendance(admin:SupabaseClient,lease:DeletionLease,assertFrozen:(lease:DeletionLease)=>Promise<void>){
 if(!uuid.test(lease.requestId)||!uuid.test(lease.ownerId)||!uuid.test(lease.fence)||!lease.policyVersion)throw Error("Deletion scope invalid.");
 const args={p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence};
 const boundary=async()=>{
  if(process.env.ACCOUNT_DELETION_WORKER_ENABLED!=="true"||process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED!=="true")throw Error("Attendance erasure disabled.");
  await assertFrozen(lease);
  const r=await admin.rpc("assert_account_deletion_worker",args);
  if(r.error||r.data!==true||process.env.ACCOUNT_DELETION_WORKER_ENABLED!=="true"||process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED!=="true")throw Error("Deletion lease unavailable.");
 };
 await boundary();
 const copies=await admin.rpc("scrub_approved_deletion_exports",args);
 if(copies.error||copies.data?.ok!==true||!count(copies.data.removed_jobs))throw Error("Export cleanup not confirmed.");
 await boundary();
 const erasure=await admin.rpc("erase_approved_deletion_arena_unverified",args);
 if(erasure.error||erasure.data?.ok!==true||!count(erasure.data.removed_records)||!count(erasure.data.removed_quota_rows)||erasure.data.removed_quota_rows>2||erasure.data.venue_attendance_included!==false)throw Error("Attendance erasure not confirmed.");
 await boundary();
 return {confirmed:true as const,receipt:"arena_unverified_erasure_verified",fullStep8Complete:false as const};
}

 // Separate venue gate: an unverified receipt is never sufficient for venue erasure.
export async function eraseApprovedVenueAttendance(admin:SupabaseClient,lease:DeletionLease,assertFrozen:(lease:DeletionLease)=>Promise<void>){
 if(!uuid.test(lease.requestId)||!uuid.test(lease.ownerId)||!uuid.test(lease.fence)||!lease.policyVersion)throw Error("Deletion scope invalid.");
 const args={p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence};
 const enabled=()=>process.env.ACCOUNT_DELETION_WORKER_ENABLED==="true"&&process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED==="true"&&process.env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED==="true";
 const boundary=async()=>{if(!enabled())throw Error("Venue erasure disabled.");await assertFrozen(lease);const r=await admin.rpc("assert_account_deletion_worker",args);if(r.error||r.data!==true||!enabled())throw Error("Deletion lease unavailable.");};
 await boundary();
 await eraseApprovedUnverifiedAttendance(admin,lease,assertFrozen);
 await boundary();
 const result=await admin.rpc("erase_approved_deletion_arena_venue",args);
 if(result.error||result.data?.ok!==true||result.data.replay_registry_preserved!==true||!["removed_checkins","removed_attestations","removed_decisions","cleared_reviewer_links"].every(key=>count(result.data[key])))throw Error("Venue erasure not confirmed.");
 await boundary();
 return {confirmed:true as const,receipt:"arena_attendance_erasure_verified",fullStep8Complete:false as const};
}
