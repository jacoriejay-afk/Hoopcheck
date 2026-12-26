import "server-only";
import {createHmac,randomUUID} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {reviewAdmission,reviewCohortFor,requireReviewRequestProof,requireReviewSessionLease,type ReviewAdmission} from "./review-admission";
import type {ReviewSession} from "../../auth/apple-review-context";

type Operation="intent"|"record";
type Ticket=Readonly<{id:string;operation:Operation}>;
const deny=():never=>{throw Error("The isolated review operation is unavailable.");};
export type ReviewWrites=Readonly<{
 begin(operation:Operation):Promise<Ticket>;
 commit(ticket:Ticket,receipt:unknown):Promise<unknown>;
 verify():Promise<void>;
}>;

// The capability stays on the server and never leaves the request. The
// signed client (not service role) performs both RPCs; the server MAC binds
// program-verified receipt bytes to the exact one-use database ticket.
export function reviewWrites(scoped:Pick<SupabaseClient,"rpc">,admission:ReviewAdmission,request:Request,anchor:ReviewSession):ReviewWrites {
 const captured=requireReviewRequestProof(admission,request,anchor);
 const current=()=>{
  if(request.signal.aborted)return deny();
  const next=reviewAdmission(process.env);
  if(!next)return deny();
  const cohort=reviewCohortFor(next,process.env);
  const proof=requireReviewRequestProof(admission,request,anchor);
  if(proof.generation!==captured.generation||proof.expiresAt!==captured.expiresAt||proof.owner!==captured.owner||proof.session!==captured.session)return deny();
  return cohort;
 };
 const tickets=new WeakSet<Ticket>();
 return Object.freeze({
  async begin(operation:Operation) {
   current();
   const id=randomUUID(),ticket=Object.freeze({id,operation});
   const result=await scoped.rpc("app_review_begin_apple_operation",{p_ticket:id,p_operation:operation,p_generation:captured.generation,p_expires_at_ms:captured.expiresAt});
   if(result.error||result.data!==true)return deny();
   current();tickets.add(ticket);return ticket;
  },
  async commit(ticket:Ticket,receipt:unknown) {
   if(!tickets.delete(ticket))return deny();
   const cohort=current();
   const payload=JSON.stringify([1,ticket.id,captured.owner,captured.session,captured.generation,captured.expiresAt,ticket.operation,receipt]);
   if(Buffer.byteLength(payload)>65536)return deny();
   const mac=createHmac("sha256",cohort.key).update("hoopcheck/apple-review/operation/v1\0").update(payload).digest("hex");
   const result=await scoped.rpc("app_review_commit_apple_operation",{p_ticket:ticket.id,p_payload:payload,p_mac:mac});
   if(result.error||result.data===null||result.data===undefined)return deny();
   current();
   return result.data;
  },
  async verify(){current();await requireReviewSessionLease(scoped,admission,request,anchor);current();}
 });
}

// Never let a privileged background/notification call fall back to the
// ordinary writer in an explicitly configured Review deployment.
export function requireReviewWriter(writer:ReviewWrites|undefined):ReviewWrites|undefined {
 if(reviewAdmission(process.env)&&!writer)return deny();
 if(writer&&!reviewAdmission(process.env))return deny();
 return writer;
}
