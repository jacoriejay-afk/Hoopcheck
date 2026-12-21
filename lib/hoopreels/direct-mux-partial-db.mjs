// Narrow trusted isolated RPC adapter. Inject only a protected, fixed-origin
// acceptance transport; no ambient credentials, arbitrary paths or raw storage.
export function makeIsolatedDirectMuxPartialDb({invoke,reel,environment,isolation}={}) {
 if(isolation!=="isolated_reel_acceptance_only"||typeof invoke!=="function"||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reel??"")||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/.test(environment??""))
  throw new Error("Invalid isolated recovery binding");
 const scope={p_reel:reel,p_project:environment};
 const same=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&
  Object.entries(a).every(([key,value])=>Object.hasOwn(b,key)&&Object.is(b[key],value));
 const snapshot=async()=>invoke("inspect_direct_reel_mux_partial",scope);
 const action=(operation,lease,kind,plan,permit=null)=>{
  if(lease?.reel_id!==reel||lease.project_binding!==environment||lease.test_asset!==true)return null;
  return invoke("direct_reel_mux_partial_action",{...scope,p_operation:operation,p_snapshot:lease,
   p_action:kind,p_plan:plan,p_permit:permit?.id??null});
 };
 return Object.freeze({
  partialReadV1:true,partialCleanupV1:true,snapshot,
  witness:lease=>action("witness",lease,"delete_asset",null),
  confirmPriorAbsence:(lease,plan)=>action("reconcile_absence",lease,"delete_asset",plan),
  async verify(lease){return same(lease,await snapshot())===true;},
  reserve:(lease,kind,plan)=>action("reserve",lease,kind,plan),
  verifyPermit:(lease,kind,plan,permit)=>action("verify",lease,kind,plan,permit),
  finish:(lease,plan,permit)=>action("finish",lease,permit?"delete_asset":"finish_upload",plan,permit)
 });
}
