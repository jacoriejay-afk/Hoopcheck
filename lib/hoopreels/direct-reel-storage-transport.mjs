// Dedicated isolated operator transport for Supabase's documented version API.
// Keep the shared web/mobile SDK pinned. Never substitute a latest read or an
// unversioned delete if the hosted project rejects these operations.
import {isolatedProjectOrigin,isolatedWorkerBindingMatches} from "../server/isolated-worker-project.mjs";
import {boundedJson} from "./mux-ingest.mjs";
const bucket="hoopreels-private-drafts";
const pathPattern=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.mp4$/;
const bad=()=>Error("Isolated exact-version Storage transport unavailable");
const matchVersion=v=>typeof v==="string"&&v.length>0&&v.length<=256&&/^[A-Za-z0-9._-]+$/.test(v);
const checkPath=p=>{if(typeof p!=="string"||!pathPattern.test(p))throw bad();return p;};
const snakeToCamel=(v,map)=>Object.fromEntries(map.filter(([snake])=>Object.hasOwn(v,snake)).map(([snake,camel])=>[camel,v[snake]]));
export function createIsolatedReelStorageTransport({origin,approvedRef,key,fetcher=fetch}={}){
 if(origin!==isolatedProjectOrigin||!isolatedWorkerBindingMatches(origin,approvedRef,key))throw bad();
 const request=async(path,method="GET",body,signal=AbortSignal.timeout(12000))=>{
  const url=new URL("/storage/v1/"+path,origin);
  if(url.origin!==origin)throw bad();
  return fetcher(url,{method,headers:{apikey:key,Authorization:"Bearer "+key,"Accept-Encoding":"identity",
   ...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),
   cache:"no-store",redirect:"error",signal});
 };
 const json=async(path,method,body,signal)=>{
  try{return {data:await boundedJson(await request(path,method,body,signal))};}
  catch{throw bad();}
 };
 const suffix=(path,versionId)=>{
  if(!matchVersion(versionId))throw bad();
  return bucket+"/"+checkPath(path)+"?"+new URLSearchParams({versionId});
 };
 return Object.freeze({
  getBucket(name){if(name!==bucket)throw bad();return json("bucket/"+bucket);},
  from(name){
   if(name!==bucket)throw bad();
   return Object.freeze({
    async info(path,opts){
     const r=await json("object/info/"+suffix(path,opts?.versionId));
     if(!r.data||typeof r.data!=="object"||Array.isArray(r.data))throw bad();
     return {data:{...r.data,...snakeToCamel(r.data,[["bucket_id","bucketId"],["last_modified","lastModified"],
      ["updated_at","updatedAt"],["content_type","contentType"],["content_encoding","contentEncoding"],["archived_at","archivedAt"],["is_delete_marker","isDeleteMarker"]])}};
    },
    listV2(input,opts){
     if(!input||input.exactMatch!==true||input.noncurrentVersions!=="include"||input.deleteMarkers!=="include"||
      input.with_delimiter!==false||input.limit!==2)throw bad();
     checkPath(input.prefix);
     return json("object/list-v2/"+bucket,"POST",input,opts?.signal);
    },
    download(path,options,opts){
     const link="object/"+suffix(path,options?.versionId);
     return {async asStream(){
      const r=await request(link,"GET",undefined,opts?.signal);
      if(!r.ok||r.status!==200||r.redirected||!r.body||r.headers.get("content-type")?.split(";")[0]!=="video/mp4"||
       ![null,"identity"].includes(r.headers.get("content-encoding"))){
       await r.body?.cancel().catch(()=>{});throw bad();
      }
      return {data:r.body};
     }};
    },
    remove(entries){
     if(!Array.isArray(entries)||entries.length!==1||!matchVersion(entries[0]?.versionId))throw bad();
     const {path,versionId}=entries[0];
     return json("object/"+bucket,"DELETE",{prefixes:[{path:checkPath(path),versionId}]});
    },
   });
  },
 });
}
