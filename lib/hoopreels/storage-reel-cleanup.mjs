// Exact private Reel output removal. No Mux, arbitrary path or blind retry.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const bucket="hoopfeed-private-videos";
const names=["thumbnail.jpg","video.mp4"];
const fail=()=>Error("Storage Reel cleanup requires reconciliation");
const missing=e=>(Number(e?.status)===404&&["404","NoSuchKey","not_found"].includes(String(e?.statusCode)))||
 (Number(e?.status)===400&&String(e?.statusCode)==="404"&&e?.message==="Object not found");
const version=v=>typeof v==="string"&&v.length>0&&v.length<=1024&&!/\s/.test(v);
export async function cleanupStorageReel({client,postId,fence,deletion,assertCurrent=async()=>{},enabled=false}={}){
 if(enabled!==true)return "disabled";
 if(!uuid.test(postId??"")||!uuid.test(fence??"")||typeof assertCurrent!=="function")throw fail();
 if(deletion&&(!uuid.test(deletion.requestId??"")||!uuid.test(deletion.ownerId??"")||!uuid.test(deletion.fence??"")||typeof deletion.policyVersion!=="string"||!deletion.policyVersion||deletion.policyVersion.length>100))throw fail();
 const auth=deletion?{p_request:deletion.requestId,p_deletion_fence:deletion.fence,p_policy:deletion.policyVersion}:{p_request:null,p_deletion_fence:null,p_policy:null};
 const call=async(action,filename=null)=>{
  await assertCurrent();const r=await client.rpc("storage_reel_cleanup",{p_action:action,p_post:postId,p_fence:fence,p_filename:filename,...auth});await assertCurrent();
  if(!r||r.error)throw fail();return r.data;
 };
 const checkBucket=async()=>{
  await assertCurrent();const r=await client.storage.getBucket(bucket);await assertCurrent();
  if(r?.error||r?.data?.id!==bucket||r.data.public!==false||(r.data.versioningStatus??r.data.versioning_status)!=="DISABLED")throw fail();
 };
 await checkBucket();const claim=await call("claim");
 if(claim==="confirmed")return "confirmed";
 if(!claim||claim.postId!==postId||claim.fence!==fence||!uuid.test(claim.ownerId??"")||deletion&&claim.ownerId!==deletion.ownerId||
 !Array.isArray(claim.objects)||claim.objects.length!==2||claim.objects.map(x=>x?.filename).sort().join(",")!==names.join(","))return "held";
 const prefix="reel-processed/"+claim.ownerId+"/"+postId+"/"+fence;
 const storage=client.storage.from(bucket);
 for(const e of claim.objects){
  if(!["claimed","issued","confirmed"].includes(e.state)||!((e.objectId===null&&e.version===null)||(uuid.test(e.objectId??"")&&version(e.version))))throw fail();
  const path=prefix+"/"+e.filename;
  const inspect=async()=>{
   await checkBucket();const a=await call("inspect",e.filename);
   if(!a||!["present","absent"].includes(a.catalogState)||!["claimed","issued","confirmed"].includes(a.state))return null;
   const info=await storage.info(path);
   const list=await storage.list(prefix,{search:e.filename,limit:100,offset:0,sortBy:{column:"name",order:"asc"}});
   if(list?.error||!Array.isArray(list?.data)||list.data.length>=100)return null;
   const matches=list.data.filter(x=>x?.name===e.filename);
   const b=await call("inspect",e.filename);
   if(!b||a.catalogState!==b.catalogState||a.state!==b.state)return null;
   if(b.catalogState==="absent"&&missing(info?.error)&&matches.length===0)return {state:b.state,presence:"absent"};
   const i=info?.data;
   if(b.catalogState==="present"&&!info?.error&&i?.bucketId===bucket&&[path,e.filename].includes(i.name)&&i.id===e.objectId&&i.version===e.version&&matches.length===1&&matches[0].id===e.objectId)return {state:b.state,presence:"present"};
   return null;
  };
  const before=await inspect();if(!before)return "held";
  if(before.presence==="present"){
   if(before.state!=="claimed"||await call("issue",e.filename)!==true)return "held";
   const armed=await inspect();if(!armed||armed.state!=="issued")return "held";
   if(armed.presence==="present"){
    await assertCurrent();
    // A lost response is never permission for a second effect; only later
    // exact independent absence may settle the durable issued receipt.
    try{await storage.remove([path]);}catch{}
   }
  }
  if((await inspect())?.presence!=="absent"||await call("settle",e.filename)!==true)return "held";
 }
 return await call("finish")==="confirmed"?"confirmed":"held";
}
export async function cleanupDeletionStorageReels({client,lease,assertCurrent}){
 if(!lease||!uuid.test(lease.ownerId??"")||typeof assertCurrent!=="function")throw fail();
 const list=async()=>{
  await assertCurrent();const r=await client.rpc("storage_reel_deletion_list",{p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence,p_policy:lease.policyVersion});await assertCurrent();
  if(r?.error||!Array.isArray(r?.data)||r.data.length>10||!r.data.every(x=>uuid.test(x?.postId??"")&&uuid.test(x?.fence??""))||new Set(r.data.map(x=>x.postId)).size!==r.data.length)throw fail();
  return r.data;
 };
 for(const row of await list())if(await cleanupStorageReel({client,postId:row.postId,fence:row.fence,deletion:lease,assertCurrent,enabled:true})!=="confirmed")throw fail();
 if((await list()).length)throw fail();
 return {confirmed:true,receipt:"approved_storage_reel_media_absent"};
}
