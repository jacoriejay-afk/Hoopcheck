// Review-only read-only fixture; no network, database/global env or provider mutations.

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const id=/^[A-Za-z0-9_-]{8,120}$/;
const robot=/^rjob_[A-Za-z0-9_-]{3,115}$/;
const statuses=new Set(["pending","processing","completed","errored","cancelled"]);
const terminalUp=new Set(["cancelled","timed_out","errored"]);
const valid=(v,p=id)=>typeof v==="string"&&p.test(v);
const hold=()=>({state:"held_requires_reconciliation"});

export async function partialPlan({binding,lease,db,mux}={}) {
  // Trusted, independently configured binding; a returned DB row cannot choose its own environment.
  if(!binding||!valid(binding.reel,uuid)||!valid(binding.environment,/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/)||
    !lease||lease.reel_id!==binding.reel||lease.project_binding!==binding.environment||lease.test_asset!==true||
    lease.source_kind!=="direct_draft"||lease.withdrawn!==true||lease.no_new_work!==true||
    lease.excluded_from_catalog!==true||lease.operator_quiescent!==true||
    ![lease.owner_id,lease.draft_id,lease.fence].every(x=>valid(x,uuid))||
    !["creating","transferring","transferred","moderation_creating"].includes(lease.state)||
    db?.partialReadV1!==true||mux?.readOnlyV1!==true||mux.projectBinding!==binding.environment)return hold();
  const l=Object.freeze({...lease}), ref="hc-reel-direct:"+binding.reel;
  if(l.moderation_id!==null ||
    (l.state==="creating"?l.upload_id!==null:!valid(l.upload_id)) ||
    (l.state==="moderation_creating"?!(valid(l.asset_id)&&valid(l.playback_id)):
      !(l.asset_id===null&&l.playback_id===null))) return hold();

  const read=async (method,...args)=>{
    if(await db.verify(l)!==true)throw Error("stale");
    const x=await mux[method](...args);
    if(await db.verify(l)!==true)throw Error("stale");
    return x;
  };
  const found=async()=>{
    // The transport must return a sanitized, complete bounded snapshot and
    // never emit upload URLs. No passthrough selector is documented by Mux.
    const x=await read("listTestUploads",ref);
    if(x?.environment!==binding.environment||x.complete!==true||
      !Array.isArray(x.matches)||x.matches.length!==1)throw Error("unproved inventory");
    const u=x.matches[0];
    if(!u||!valid(u.id)||u.passthrough!==ref||u.test!==true)throw Error("wrong subject");
    return u.id;
  };
  try{
    let uploadId=l.upload_id;
    if(l.state==="creating"){
      const first=await found(),second=await found();
      if(first!==second)return hold();
      uploadId=first;
    }
    const u=await read("getUpload",uploadId), st=u?.new_asset_settings;
    if(u?.id!==uploadId||st?.passthrough!==ref||st.test!==true||
      (u.test!==undefined&&u.test!==true)||
      !Array.isArray(st.playback_policies)||st.playback_policies.length!==1||
      st.playback_policies[0]!=="signed")return hold();
    if(u.asset_id==null){
      if(l.asset_id!==null||!(u.status==="waiting"||terminalUp.has(u.status)))return hold();
      return Object.freeze({state:u.status==="waiting"?"cancel_exact_upload_then_recheck":"verify_no_linked_asset",
        uploadId,status:u.status});
    }
    if(l.state==="creating"||u.status!=="asset_created"||!valid(u.asset_id)||
       (l.asset_id!==null&&u.asset_id!==l.asset_id))return hold();
    const a=await read("getAsset",u.asset_id);
    if(a?.id!==u.asset_id||a.upload_id!==uploadId||a.passthrough!==ref||
       a.test!==true||!["ready","errored"].includes(a.status)||
       !Array.isArray(a.playback_ids)||a.playback_ids.length>1||
       a.playback_ids.some(p=>!valid(p?.id)||p.policy!=="signed"||
          (l.playback_id!==null&&p.id!==l.playback_id)))return hold();
    const inventory=async()=>{
      const i=await read("listAllAssetJobs",a.id);
      if(i?.asset_id!==a.id||i.complete!==true||!Array.isArray(i.jobs)||
          i.jobs.length>1||i.jobs.some(j=>!valid(j?.id,robot)||j.workflow!=="moderate"||!statuses.has(j.status)))
        throw Error("unproved inventory");
      return i.jobs;
    };
    const jobs=await inventory();
    if(l.state!=="moderation_creating"){
      if(jobs.length!==0)return hold(); // no POST was authorized in these states
      return Object.freeze({state:"delete_exact_asset_after_recheck",uploadId,assetId:a.id,jobId:null});
    }
    if(jobs.length!==1)return hold(); // in-flight or unobservable POST is not absence
    const j=await read("getModeration",jobs[0].id), q=j?.parameters;
    if(j?.id!==jobs[0].id||j.workflow!=="moderate"||j.status!==jobs[0].status||
       q?.asset_id!==a.id||q.sampling_interval!==5||q.max_samples!==3||
       q.include_transcript!==true||q.thresholds?.sexual!==0.3||q.thresholds?.violence!==0.4||q.on_flagged?.action!=="delete_playback_ids")return hold();
    const settled=await inventory();
    if(settled.length!==1||settled[0].id!==j.id||settled[0].status!==j.status)return hold();
    return Object.freeze({state:["pending","processing"].includes(j.status)?"cancel_exact_job_then_recheck":"delete_exact_asset_after_recheck",
      uploadId,assetId:a.id,jobId:j.id,jobStatus:j.status});
  }catch{return hold();}
}