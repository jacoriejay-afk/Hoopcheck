// Adapter for the operator's isolated Supabase client with version-aware
// Storage support. No path-only deletes, latest reads or HEAD-404 proof.
import {isolatedProjectOrigin} from "../server/isolated-worker-project.mjs";
const bucket="hoopreels-private-drafts",max=52428800;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const unavailable=()=>Error("Exact isolated Reel storage version unavailable");
const validPath=p=>typeof p==="string"&&p.endsWith(".mp4")&&p.split("/").length===2&&p.slice(0,-4).split("/").every(x=>uuid.test(x));
const uuidField=x=>typeof x==="string"&&uuid.test(x);
const version=x=>typeof x==="string"&&x.length<=256&&x.length>0&&!/\s/.test(x);
function time(value){
 if(typeof value!=="string")return null;
 const p=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:\d\d)$/.exec(value);
 if(!p)return null;
 const seconds=Date.parse(p[1]+p[3]);
 return Number.isFinite(seconds)?BigInt(seconds)*1000n+BigInt((p[2]??"").padEnd(6,"0")):null;
}
export const sameStorageTimestamp=(a,b)=>time(a)!==null&&time(a)===time(b);
function pathOnly(expected){
 if(expected?.bucket!==bucket||!validPath(expected.path))throw unavailable();
 return expected.path;
}
function binding(row,path){
 if(!row||!uuidField(row.id)||!version(row.version)||time(row.lastModified??row.updatedAt)===null||
  !Number.isSafeInteger(row.size)||row.size<1||row.size>max||row.contentType!=="video/mp4"||
  row.bucketId!==bucket||row.isDeleteMarker!==false||
  (row.archivedAt!==null&&row.archivedAt!==undefined)||
  (row.contentEncoding!==null&&row.contentEncoding!==undefined&&row.contentEncoding!=="identity")||
  (row.name!==path&&row.name!==path.split("/").at(-1)))throw unavailable();
 return {bucket,path,objectId:row.id,version:row.version,updatedAt:row.lastModified??row.updatedAt,size:row.size,mime:row.contentType};
}
function matches(a,b){
 return a.objectId===b.objectId&&a.version===b.version&&sameStorageTimestamp(a.updatedAt,b.updatedAt)&&a.size===b.size&&a.mime===b.mime;
}
async function boundedBytes(stream,size){
 if(!stream||typeof stream.getReader!=="function")throw unavailable();
 const reader=stream.getReader(),parts=[];let got=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if(!(value instanceof Uint8Array)||value.length===0||got+value.length>size){await reader.cancel();throw unavailable();}
   got+=value.length;parts.push(Buffer.from(value));
  }
 }finally{reader.releaseLock();}
 if(got!==size)throw unavailable();
 return Buffer.concat(parts,got);
}

/** No release path calls this factory. Bootstrap with a server-only SDK you
 * have independently bound to the isolated project and whose version API
 * has passed hosted acceptance. config pin here is defense in depth. */
export async function createExactPrivateReelStorage({origin,storage,approved=false}={}){
 if(origin!==isolatedProjectOrigin||approved!==true||!storage)throw unavailable();
 const config=await storage.getBucket(bucket);
 if(config?.error||config?.data?.id!==bucket||config.data.public!==false||
   !["DISABLED","ENABLED","SUSPENDED"].includes(config.data.versioningStatus??config.data.versioning_status))throw unavailable();
 const client=storage.from(bucket);
 if(["info","download","listV2","remove"].some(k=>typeof client?.[k]!=="function"))throw unavailable();
 const checkInfo=async(path,expected)=>{
  const r=await client.info(path,{versionId:expected.version});
  if(r.error)throw unavailable();
  const b=binding(r.data,path);
  if(!matches(b,expected))throw unavailable();
  return b;
 };
 const inspectExactPath=async target=>{
  const path=pathOnly(target),r=await client.listV2({prefix:path,exactMatch:true,noncurrentVersions:"include",deleteMarkers:"include",limit:2,with_delimiter:false},{cache:"no-store",signal:AbortSignal.timeout(12000)});
  const data=r?.data;
  if(r.error||data?.hasNext!==false||data.nextCursor||
   !Array.isArray(data.objects)||!Array.isArray(data.folders)||data.folders.length)return {state:"unknown"};
  if(!data.objects.length)return {state:"absent_confirmed"};
  if(data.objects.length!==1)return {state:"unknown"};
  const item=data.objects[0];
  if((item.key??item.name)!==path||!uuidField(item.id)||!version(item.version)||
   item.is_delete_marker!==false||item.archived_at!==null||time(item.updated_at)===null)return {state:"unknown"};
  return {state:"present",id:item.id,version:item.version,updated_at:item.updated_at};
 };
 return Object.freeze({exactVersions:true,inspectExactPath,
  async readExact(expected){
   const path=pathOnly(expected);
   if(!uuidField(expected.objectId)||!version(expected.version)||time(expected.updatedAt)===null||
    !Number.isSafeInteger(expected.size)||expected.size<1||expected.size>max||expected.mime!=="video/mp4")throw unavailable();
   await checkInfo(path,expected);
   const response=client.download(path,{versionId:expected.version},{cache:"no-store",signal:AbortSignal.timeout(30000)});
   if(typeof response.asStream!=="function")throw unavailable();
   const r=await response.asStream();
   if(r.error)throw unavailable();
   const bytes=await boundedBytes(r.data,expected.size);
   const observed=await checkInfo(path,expected);
   // Preserve the checked database timestamp representation; upstream checks
   // equality, and this adapter already compared its full microsecond value.
   return {bytes,binding:{...observed,updatedAt:expected.updatedAt}};
  },
  async removeExactVersion(target){
   const path=pathOnly(target);
   if(!uuidField(target.id)||!version(target.versionId)||time(target.updatedAt)===null)throw unavailable();
   const seen=await inspectExactPath({bucket,path});
   if(seen.state!=="present"||seen.id!==target.id||seen.version!==target.versionId||
    !sameStorageTimestamp(seen.updated_at,target.updatedAt))throw unavailable();
   const r=await client.remove([{path,versionId:target.versionId}]);
   if(r.error||!Array.isArray(r.data)||r.data.length!==1||r.data[0].id!==target.id||
    r.data[0].version!==target.versionId)throw unavailable();
  },
 });
}
