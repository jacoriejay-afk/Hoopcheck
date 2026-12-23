// Review-only, exact Stage41 recovery transport. Never used by production.
// Caller must supply native exact pinned tuple verified by restricted broker.
const held=()=>Error("Held exact Stage41 Storage shape");
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const shape=(o,keys)=>Object.fromEntries(keys.map(k=>[k,!object(o)||!Object.hasOwn(o,k)?"absent":o[k]===null?"null":Array.isArray(o[k])?"array":typeof o[k]]));
function micros(v){
 if(typeof v!=="string")return null;
 const m=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:\d\d)$/.exec(v);
 if(!m)return null;
 const ms=Date.parse(m[1]+m[3]);if(!Number.isFinite(ms))return null;
 return {us:BigInt(ms)*1000n+BigInt((m[2]??"").padEnd(6,"0")),precision:(m[2]??"").length};
}
function timeComparison(v,n){
 const a=micros(v),b=micros(n);
 if(!a||!b)return "invalid";
 if(a.us===b.us)return "exact";
 // Upstream list-v2 response passes JS Dates through JSON: at most
 // millisecond precision. Accept ONLY exact truncation (never general tolerance),
 // after unique full path/id/version/size/mime/native-owner check.
 if(a.precision===3&&b.precision>3&&a.us===b.us-b.us%1000n)return "millisecond-truncation";
 return "mismatch";
}
function sizeMatches(v,n){return v===n||v===String(n);}
function optionalOwner(o,p){
 // Official list/info projections do not always include owner; native broker
 // AND actual equality of exact path/ID/version re-establish ownership.
 return [o.owner_id,o.owner].every(v=>v===undefined||v===null||v===p.owner);
}
function inspectVersionList(v,p,note){
 const item=Array.isArray(v?.objects)&&v.objects.length===1?v.objects[0]:null;
 const meta=item?.metadata;
 const time=timeComparison(item?.updated_at,p.updatedAt);
 const checks={
  shape:shape(v,["objects","folders","hasNext","nextCursor","nextCursorKey"]),
  counts:{objects:Array.isArray(v?.objects)?v.objects.length:null,folders:Array.isArray(v?.folders)?v.folders.length:null},
  itemShape:shape(item,["name","key","id","version","updated_at","archived_at","is_delete_marker","is_versioned","owner_id","owner","metadata"]),
  metadataShape:shape(meta,["size","mimetype"]),
  pageComplete:v?.hasNext===false&&!v?.nextCursor&&!v?.nextCursorKey,
  fullName:item?.name===p.path,
  keyMissingOrExactBasename:item?.key===undefined||item?.key===p.path.split("/").at(-1),
  exactId:item?.id===p.objectId,exactVersion:item?.version===p.version,
  current:item?.archived_at===null,notMarker:item?.is_delete_marker===false,
  versioned:item?.is_versioned===true,ownerCompatible:object(item)&&optionalOwner(item,p),
  sizeMatches:sizeMatches(meta?.size,p.rawBytes),mimeMatches:meta?.mimetype==="video/mp4",timestampComparison:time
 };
 note(Object.freeze({state:"stage41_storage_list_shape",...checks}));
 if(!checks.pageComplete||!Array.isArray(v.objects)||!Array.isArray(v.folders)||v.folders.length!==0)return {state:"unknown"};
 if(v.objects.length===0)return {state:"absent_confirmed"};
 if(v.objects.length!==1||!checks.fullName||!checks.keyMissingOrExactBasename||!checks.exactId||!checks.exactVersion||!checks.current||!checks.notMarker||!checks.versioned||!checks.ownerCompatible||!checks.sizeMatches||!checks.mimeMatches||!["exact","millisecond-truncation"].includes(time))return {state:"unknown"};
 // NEVER return the provider's truncated timestamp to the native planner.
 return {state:"present",id:p.objectId,version:p.version,updated_at:p.updatedAt};
}
async function stage41MetadataInfo(client,p,note){
 const r=await client.info(p.path,{versionId:p.version}),v=r?.data;
 const time=timeComparison(v?.lastModified??v?.updatedAt,p.updatedAt);
 const checks={shape:shape(v,["name","id","version","bucketId","size","contentType","lastModified","updatedAt","archivedAt","isDeleteMarker","contentEncoding","owner","owner_id"]),
 name:v?.name===p.path||v?.name===p.path.split("/").at(-1),
 id:v?.id===p.objectId,version:v?.version===p.version,bucket:v?.bucketId===p.bucket,
 bytes:v?.size===p.rawBytes,mime:v?.contentType==="video/mp4",current:v?.archivedAt===null||v?.archivedAt===undefined,
 notMarker:v?.isDeleteMarker===false,uncompressed:v?.contentEncoding===undefined||v?.contentEncoding===null||v?.contentEncoding==="identity",
 ownerCompatible:object(v)&&optionalOwner(v,p),timestampComparison:time};
 note(Object.freeze({state:"stage41_storage_info_shape",...checks}));
 if(r?.error||!checks.name||!checks.id||!checks.version||!checks.bucket||!checks.bytes||!checks.mime||!checks.current||!checks.notMarker||!checks.uncompressed||!checks.ownerCompatible||!["exact","millisecond-truncation"].includes(time))throw held();
}
// Exact private Storage transport only; no direct SQL catalog deletion, raw
// object bytes, Mux, uploads, HEAD-404 proof or path-only delete fallback.
async function createStage41BoundStorage({transport,pin,note=()=>{}}){
 const p=Object.freeze({...pin,bucket:"hoopreels-private-drafts",rawBytes:2504});
 if(!object(pin)||p.path!==p.owner+"/"+p.draft+".mp4"||!micros(p.updatedAt))throw held();
 const config=await transport.getBucket(p.bucket);
 if(config?.error||config?.data?.id!==p.bucket||config.data.public!==false||(config.data.versioningStatus??config.data.versioning_status)!=="ENABLED")throw held();
 const client=transport.from(p.bucket);
 let removed=false,deleteAttempted=false;
 const sameTarget=k=>k?.bucket===p.bucket&&k.path===p.path;
 async function inspectExactPath(k){
  if(!sameTarget(k))throw held();
  const r=await client.listV2({prefix:p.path,exactMatch:true,noncurrentVersions:"include",deleteMarkers:"include",limit:2,with_delimiter:false},{cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(r.error)throw held();
  const s=inspectVersionList(r.data,p,note);
  if(s.state==="absent_confirmed"&&!removed)throw held();
  return s;
 }
 return Object.freeze({exactVersions:true,inspectExactPath,
  async verifyPresentMetadata(k){if(!sameTarget(k))throw held();await stage41MetadataInfo(client,p,note);},
  async removeExactVersion(k){
   if(!sameTarget(k)||k.id!==p.objectId||k.versionId!==p.version||timeComparison(k.updatedAt,p.updatedAt)!=="exact"||deleteAttempted)throw held();
   const s=await inspectExactPath(k);if(s.state!=="present")throw held();
   await stage41MetadataInfo(client,p,note);
   deleteAttempted=true;
   const r=await client.remove([{path:p.path,versionId:p.version}]);
   if(r.error||!Array.isArray(r.data)||r.data.length!==1||r.data[0].id!==p.objectId||r.data[0].version!==p.version)throw held();
   removed=true;
  }
 });
}
export {createStage41BoundStorage,inspectVersionList,timeComparison};
