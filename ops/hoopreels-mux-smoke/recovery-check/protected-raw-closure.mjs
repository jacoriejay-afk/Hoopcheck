const bucket="hoopreels-private-drafts";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const stamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}(?:Z|\+00:00)$/;
const refuses=()=>Error("Protected exact raw cleanup held; no new deletion request");
const typed=(v,re)=>typeof v==="string"&&re.test(v);
/** Internal only. db capability belongs to one verified cleanup identity;
 * transport is the existing Test-only, bucket-bound version API. No URL or
 * user-supplied Storage metadata crosses this boundary. */
export function createProtectedRawClosure({db,storage,stillCurrent}={}){
 if(![db?.plan,db?.authorize,db?.confirm,storage?.getBucket,storage?.from,stillCurrent].every(f=>typeof f==="function"))throw refuses();
 const alive=async bind=>{if(await stillCurrent(bind)!==true)throw refuses();};
 return async bind=>{
  try{
   await alive(bind);
   const p=await db.plan(bind);
   if(!p||![p.owner,p.draft,p.fence,p.storage_id,p.version].every(v=>typed(v,uuid))||
       p.path!==p.owner+"/"+p.draft+".mp4"||!typed(p.updated_at,stamp)||!Number.isFinite(Date.parse(p.updated_at)))throw refuses();
   const exact=Object.freeze({fence:p.fence,id:p.storage_id,version:p.version,updatedAt:p.updated_at});
   const metadata=await storage.getBucket(bucket);
   if(metadata?.error||metadata?.data?.id!==bucket||metadata.data.public!==false||
      (metadata.data.versioning_status??metadata.data.versioningStatus)!=="ENABLED")throw refuses();
   const client=storage.from(bucket);
   const see=async()=>{
    await alive(bind);
    const out=await client.listV2({prefix:p.path,exactMatch:true,noncurrentVersions:"include",deleteMarkers:"include",limit:2,with_delimiter:false},
      {signal:AbortSignal.timeout(10000)});
    const d=out?.data;
    if(out?.error||d?.hasNext!==false||d.nextCursor||!Array.isArray(d.objects)||!Array.isArray(d.folders)||d.folders.length)throw refuses();
    if(d.objects.length===0)return "absent";
    if(d.objects.length!==1)throw refuses();
    const o=d.objects[0];
    if((o.key??o.name)!==p.path||o.id!==p.storage_id||o.version!==p.version||o.archived_at!==null||
     o.is_delete_marker!==false||typeof o.updated_at!=="string"||Date.parse(o.updated_at)!==Date.parse(exact.updatedAt))throw refuses();
    // Wire dates can be millisecond-rounded. Comparison is never the only
    // authority: authorize() requires exact full DB version + microseconds.
    return "exact";
   };
   const observed=await see();
   if(observed==="exact"){
    await alive(bind);
    if(await db.authorize(bind,exact)!==true)throw refuses();
    if(await see()!=="exact")throw refuses();
    const deletion=await client.remove([{path:p.path,versionId:exact.version}]);
    if(deletion?.error||!Array.isArray(deletion?.data)||deletion.data.length!==1||
       deletion.data[0].id!==exact.id||deletion.data[0].version!==exact.version)throw refuses();
    if(await see()!=="absent")throw refuses();
   }
   await alive(bind);
   // DB refuses confirm until prior durable authorization, so empty-first
   // cannot silently treat an unknown object as deleted. It can reconcile a
   // prior lost delete response without sending a second delete.
   return await db.confirm(bind,exact)===true;
  }catch{return false;}
 };
}
