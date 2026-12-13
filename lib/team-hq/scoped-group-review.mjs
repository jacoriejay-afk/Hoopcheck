const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sessionOk=(v,id)=>same(v?.userId,id)&&typeof v?.token==="string"&&v.token.length>0&&v.token.length<=8192&&!/\s/.test(v.token);
const rowOk=(r,userId)=>(exact(r,["id","authorId","kind","parentPostId","body","createdAt"])||exact(r,[...["id","authorId","kind","parentPostId","body","createdAt"],"mediaKind"])&&[null,"photo","video","video_pending"].includes(r.mediaKind))&&uuid(r.id)&&uuid(r.authorId)&&!same(r.authorId,userId)&&["post","comment"].includes(r.kind)&&(r.kind==="comment"?uuid(r.parentPostId):r.parentPostId===null)&&typeof r.body==="string"&&r.body.length<=4000&&r.body.trim().length>0&&typeof r.createdAt==="string"&&Number.isFinite(Date.parse(r.createdAt));
export async function requestScopedReview({enabled,scope,userId,operation,getSession,rpc,signal}){
 const publicationQueue=operation?.action==="publicationQueue"&&exact(operation,["action"]);
 const queue=(operation?.action==="queue"&&exact(operation,["action"]))||publicationQueue;
 const decide=operation?.action==="decide"&&exact(operation,["action","groupId","submissionId","decision"])&&uuid(operation.groupId)&&uuid(operation.submissionId)&&["approved_for_publication","rejected"].includes(operation.decision);
 const publish=operation?.action==="publish"&&exact(operation,["action","groupId","submissionId"])&&uuid(operation.groupId)&&uuid(operation.submissionId);
 if(enabled!==true||!scope||!["men","women"].includes(scope.directory)||!uuid(scope.clubId)||!uuid(userId)||(!queue&&!decide&&!publish)||signal?.aborted)throw Error("Review unavailable");
 const {directory,clubId}=scope,controller=new AbortController(),stop=()=>controller.abort();
 signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timeout=setTimeout(stop,15000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Review not confirmed"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
   const result=await rpc(publicationQueue?"fan_group_scoped_publication_queue_for_club":queue?"fan_group_scoped_review_queue_for_club":publish?"fan_group_scoped_publish_text":"fan_group_scoped_review_decide",{p_directory:directory,p_club:clubId,...(queue?{p_limit:20}:{p_group:operation.groupId,p_submission:operation.submissionId,...(publish?{}:{p_decision:operation.decision})})},before.token,controller.signal);
   const after=await getSession(),v=result?.data;
   if(controller.signal.aborted||!sessionOk(after,userId)||result?.error||!exact(v,["directory","clubId","groupId","userId",...(queue?["submissions"]:publish?["submissionId","status","publishedAt"]:["submissionId","decision","published"])])||v.directory!==directory||!same(v.clubId,clubId)||!uuid(v.groupId)||!same(v.userId,userId))throw Error("Review not confirmed");
   if(queue){
    if(!Array.isArray(v.submissions)||v.submissions.length>20||!v.submissions.every(r=>rowOk(r,userId))||new Set(v.submissions.map(r=>r.id.toLowerCase())).size!==v.submissions.length)throw Error("Invalid review queue");
   }else if(!same(v.groupId,operation.groupId)||!same(v.submissionId,operation.submissionId)||(publish?(v.status!=="publication_recorded"||typeof v.publishedAt!=="string"||!Number.isFinite(Date.parse(v.publishedAt))):(v.decision!==operation.decision||v.published!==false)))throw Error("Review not confirmed");
   return v;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timeout);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
