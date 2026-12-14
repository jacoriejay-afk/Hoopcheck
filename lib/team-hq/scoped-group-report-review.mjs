const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const stamp=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const sessionOk=(v,id)=>same(v?.userId,id)&&typeof v?.token==="string"&&v.token.length>0&&v.token.length<=8192&&!/\s/.test(v.token);
const rowOk=r=>exact(r,["reportId","kind","targetId","parentPostId","reason","createdAt","body"])&&uuid(r.reportId)&&uuid(r.targetId)&&["post","comment"].includes(r.kind)&&(r.kind==="post"?r.parentPostId===null:uuid(r.parentPostId))&&["spam","harassment","unsafe_content","other"].includes(r.reason)&&stamp(r.createdAt)&&typeof r.body==="string"&&r.body.length<=16000;
export async function requestScopedReportReview({enabled,scope,userId,operation,getSession,rpc,signal}){
 const queue=operation?.action==="queue"&&exact(operation,["action","mode"])&&["pending","escalated"].includes(operation.mode);
 const decide=operation?.action==="decide"&&exact(operation,["action","groupId","row","decision"])&&["dismissed","escalated_for_removal"].includes(operation.decision);
 const remove=operation?.action==="remove"&&exact(operation,["action","groupId","row"]);
 if(enabled!==true||!scope||!["men","women"].includes(scope.directory)||!uuid(scope.clubId)||!uuid(userId)||(!queue&&!decide&&!remove)||(!queue&&(!uuid(operation.groupId)||!rowOk(operation.row)))||signal?.aborted)throw Error("Report review unavailable");
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timeout=setTimeout(stop,15000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Report review not confirmed"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
   const {directory,clubId}=scope;
   const result=await rpc(queue?"fan_group_scoped_report_queue_for_club":decide?"fan_group_scoped_report_decide":"fan_group_scoped_remove_reported",{p_directory:directory,p_club:clubId,...(queue?{p_mode:operation.mode,p_limit:20}:{p_group:operation.groupId,p_kind:operation.row.kind,p_report:operation.row.reportId,...(decide?{p_decision:operation.decision}:{})})},before.token,controller.signal);
   const after=await getSession(),v=result?.data;
   const keys=["directory","clubId","groupId","userId",...(queue?["mode","reports"]:decide?["kind","reportId","decision","removed"]:["kind","targetId","parentPostId","status","removedAt","reportId"])];
   if(controller.signal.aborted||!sessionOk(after,userId)||result?.error||!exact(v,keys)||v.directory!==directory||!same(v.clubId,clubId)||!uuid(v.groupId)||!same(v.userId,userId))throw Error("Report review not confirmed");
   if(queue){if(v.mode!==operation.mode||!Array.isArray(v.reports)||v.reports.length>20||!v.reports.every(rowOk)||new Set(v.reports.map(r=>r.kind+":"+r.reportId.toLowerCase())).size!==v.reports.length)throw Error("Invalid report queue");}
   else if(!same(v.groupId,operation.groupId)||v.kind!==operation.row.kind||!same(v.reportId,operation.row.reportId)||(decide?(v.decision!==operation.decision||v.removed!==false):(v.status!=="removed"||!same(v.targetId,operation.row.targetId)||(operation.row.parentPostId===null?v.parentPostId!==null:!same(v.parentPostId,operation.row.parentPostId))||!stamp(v.removedAt))))throw Error("Report action not confirmed");
   return v;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timeout);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
