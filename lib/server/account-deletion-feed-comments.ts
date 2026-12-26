// Durable feed-comment erasure step for the deletion worker. The subject's
// authored HoopFeed and fan-feed comments are hard-deleted by the fenced SQL
// step; other users' replies detach under the schema's own parent rule and
// are never selected. Never activate without approved retention scope,
// verified actual-schema dependencies, write freeze and fenced worker.
import type {SupabaseClient} from "@supabase/supabase-js";
type Lease={requestId:string;ownerId:string;fence:string;policyVersion:string};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export async function checkDurableFeedCommentStep(
 admin:Pick<SupabaseClient,"rpc">,lease:Readonly<Lease>,stage:"erase"|"verify",assertCurrent:()=>Promise<void>
){
 if(!uuid.test(lease.requestId)||!uuid.test(lease.ownerId)||!uuid.test(lease.fence)||typeof lease.policyVersion!=="string"||
   !lease.policyVersion.trim()||lease.policyVersion.length>100)throw Error("Feed comment deletion scope invalid.");
 const args=Object.freeze({p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence,p_policy:lease.policyVersion});
 await assertCurrent();
 const proof=await admin.rpc(stage==="erase"?"erase_approved_deletion_feed_comments":"verify_approved_deletion_feed_comments_absent",args);
 if(proof.error||proof.data!==true)throw Error("Feed comment erasure not confirmed.");
 await assertCurrent();
 return {confirmed:true as const,receipt:"approved_feed_comments_absent"};
}
