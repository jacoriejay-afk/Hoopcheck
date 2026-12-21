// Inject only reviewed fixed Test broker transaction and deployment constants.
const repo="jacoriejay-afk/Hoopcheck",actor="336123767";
const refPattern=/^refs\/heads\/[A-Za-z0-9][A-Za-z0-9/_-]{0,140}$/;
const pathPattern=/^\.github\/workflows\/[A-Za-z0-9][A-Za-z0-9_-]{0,100}\.ya?ml$/;
export function fixedMuxClosureDb({scoped,workflowPath,cleanupRef}={}){
 if(typeof scoped!=="function"||!pathPattern.test(workflowPath??"")||!refPattern.test(cleanupRef??""))throw Error("Held");
 const workflowRef=repo+"/"+workflowPath+"@"+cleanupRef;
 const readClosePin=async(reel,fence,id)=>{
  if(id?.actorId!==actor||id?.workflowRef!==workflowRef||id?.ref!==cleanupRef)return null;
  const p=await scoped(tx=>tx`select hoopcheck_reel_submission_private.read_protected_mux_close_pin(${reel}::uuid,${fence}::uuid,${id.runId}::text,${actor}::text,${id.workflowSha}::text) as value`);
  return p?Object.freeze({...p,cleanupWorkflowRef:workflowRef,cleanupRef}):null;
 };
 const action=(op,id,cf=null,proof=null)=>scoped(tx=>tx`select hoopcheck_reel_submission_private.protected_mux_close_exact(${op}::text,${id.reel}::uuid,${id.fence}::uuid,${id.runId}::text,${actor}::text,${id.workflowSha}::text,${cf}::uuid,${proof===null?null:JSON.stringify(proof)}::text::jsonb) as value`);
 const raw=(op,id,p)=>scoped(tx=>tx`select hoopcheck_reel_submission_private.protected_test_raw_cleanup(${op}::text,${id.reel}::uuid,${id.fence}::uuid,${id.runId}::text,${id.workflowSha}::text,${p?.fence??null}::uuid,${p?.id??null}::uuid,${p?.version??null}::text,${p?.updatedAt??null}::timestamptz) as value`);
 const witness=(op,id,cf,p)=>scoped(tx=>tx`select hoopcheck_reel_submission_private.protected_mux_delete_witness(${op}::text,${id.reel}::uuid,${id.fence}::uuid,${id.runId}::text,${actor}::text,${id.workflowSha}::text,${cf}::uuid,${p===null?null:JSON.stringify(p)}::text::jsonb) as value`);
 return Object.freeze({readClosePin,prepareDelete:async(id,cf,p)=>(await witness("prepare_once",id,cf,p))===true,
  observeDelete:(id,cf)=>witness("observe",id,cf,null),raw:Object.freeze({plan:id=>raw("plan",id),
  authorize:async(id,p)=>(await raw("authorize_exact",id,p))?.state==="verified_exact",
  confirm:async(id,p)=>(await raw("confirm_empty",id,p))?.state==="closed"
 }),claimMux:id=>action("claim",id),
  verifyMux:async(id,cf)=>await action("verify",id,cf)===true,
  confirmMux:async(id,cf,p)=>await action("confirm",id,cf,p)===true});
}
