// Server-only provider adapter. Never accept reservation or cleanup proofs
// from HTTP clients. No route, grants or production activation in this increment.
import {createHash} from "node:crypto";
import {boundedJson} from "../hoopreels/mux-ingest.mjs";
export const photoSourceBucket="fan-group-scoped-media";
const max=4*1024*1024;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const extensions=Object.freeze({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"});
const fail=()=>Error("Scoped photo operation unavailable or requires reconciliation");
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
function scopeOf(raw){
 scopedPhotoPath(raw);
 if(!Number.isSafeInteger(raw.byteCount)||raw.byteCount<12||raw.byteCount>max)throw fail();
 return Object.freeze({directory:raw.directory,groupId:raw.groupId,authorId:raw.authorId,submissionId:raw.submissionId,mediaId:raw.mediaId,mime:raw.mime,byteCount:raw.byteCount});
}
export function scopedPhotoPath(s){
 if(!s||!["men","women"].includes(s.directory)||!["groupId","authorId","submissionId","mediaId"].every(k=>typeof s[k]==="string"&&uuid.test(s[k]))||!Object.hasOwn(extensions,s.mime))throw fail();
 return [s.directory,s.groupId,s.authorId,s.submissionId,s.mediaId+"."+extensions[s.mime]].join("/");
}
function matchesSignature(bytes,mime){
 if(mime==="image/jpeg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;
 if(mime==="image/png")return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 return bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP"&&bytes.readUInt32LE(4)===bytes.length-8;
}
function immutableBytes(s,input){
 if(!Buffer.isBuffer(input)||input.length!==s.byteCount)throw fail();
 const bytes=Buffer.from(input);
 if(!matchesSignature(bytes,s.mime))throw fail();
 return bytes;
}
async function privateBucket(admin){
 const r=await admin.storage.getBucket(photoSourceBucket);
 if(r.error||r.data?.id!==photoSourceBucket||r.data.public!==false)throw fail();
 return admin.storage.from(photoSourceBucket);
}
async function readVerified(storage,s,path,sha256){
 const r=await storage.download(path,{}, {cache:"no-store",signal:AbortSignal.timeout(15000)});
 if(r.error||!r.data||r.data.size!==s.byteCount||r.data.type!==s.mime)throw fail();
 const bytes=immutableBytes(s,Buffer.from(await r.data.arrayBuffer()));
 if(digest(bytes)!==sha256)throw fail();
 return bytes;
}
// Actual moderation transport; exact bytes are copied before awaits.
// Signature inspection alone is not a complete image decoder or malware scan.
export async function moderateScopedPhoto({bytes,mime,env=process.env,fetcher=fetch}){
 if(env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED!=="true"||typeof env.OPENAI_API_KEY!=="string"||!env.OPENAI_API_KEY||!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>max||!Object.hasOwn(extensions,mime)||!matchesSignature(bytes,mime))throw fail();
 const input=Buffer.from(bytes);
 const response=await fetcher("https://api.openai.com/v1/moderations",{method:"POST",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:"omni-moderation-latest",input:[{type:"image_url",image_url:{url:"data:"+mime+";base64,"+input.toString("base64")}}]}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
 const data=await boundedJson(response);
 if(!Array.isArray(data?.results)||data.results.length!==1||typeof data.results[0]?.flagged!=="boolean")throw fail();
 return {allowed:data.results[0].flagged===false,sha256:digest(input)};
}
// beginAttempt must durably consume a unique attempt and guarantee that
// cleanup cannot overtake an in-flight write. A lost PUT or receipt is never
// retried blindly. recordStaged is NOT publication authorization.
export async function stageScopedPhoto({admin,reservation,bytes,guards,env=process.env,moderator=moderateScopedPhoto}){
 if(env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED!=="true")throw fail();
 const s=scopeOf(reservation),input=immutableBytes(s,bytes),path=scopedPhotoPath(s),sha256=digest(input);
 const proof=Object.freeze({...s,bucket:photoSourceBucket,path,sha256});
 const storage=await privateBucket(admin);
 if(await guards.assertPending(proof)!==true)throw fail();
 const moderation=await moderator({bytes:Buffer.from(input),mime:s.mime,env});
 if(moderation?.allowed!==true||moderation.sha256!==sha256)throw fail();
 if(await guards.assertPending(proof)!==true||await guards.beginAttempt(proof)!==true)throw fail();
 if(await guards.assertAttempt(proof)!==true)throw fail();
 const result=await storage.upload(path,input,{contentType:s.mime,cacheControl:"0",upsert:false});
 if(result.error||result.data?.path!==path)throw fail();
 await readVerified(storage,s,path,sha256);
 if(await guards.assertAttempt(proof)!==true||await guards.recordStaged(proof)!==true)throw fail();
 return {status:"staged_verified",mediaId:s.mediaId,sha256};
}
// Read through a server proxy, not an independently reusable signed URL.
// Both authorization checks must prove current visible post/owner and viewer;
// the return contains bytes only, not the storage path or provider credential.
export async function readScopedPhoto({admin,reservation,viewerId,sha256,guards,env=process.env}){
 if(env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED!=="true"||typeof viewerId!=="string"||!uuid.test(viewerId)||typeof sha256!=="string"||!/^[a-f0-9]{64}$/.test(sha256))throw fail();
 const s=scopeOf(reservation),path=scopedPhotoPath(s),proof=Object.freeze({...s,bucket:photoSourceBucket,path,sha256,viewerId});
 if(await guards.assertReadable(proof)!==true)throw fail();
 const storage=await privateBucket(admin),bytes=await readVerified(storage,s,path,sha256);
 if(await guards.assertReadable(proof)!==true)throw fail();
 return {bytes,mime:s.mime,cacheControl:"private, no-store"};
}
// Deletion is only for a fenced, durable cleanup inventory entry. The guard
// must confirm exact object identity and write freeze, not trust the caller.
export async function cleanupScopedPhoto({admin,reservation,guards,env=process.env}){
 if(env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED!=="true")throw fail();
 const s=scopeOf(reservation),path=scopedPhotoPath(s),proof=Object.freeze({...s,bucket:photoSourceBucket,path});
 const storage=await privateBucket(admin);
 await cleanupScopedStorageObject({storage,proof,guards});
 if(await guards.recordAbsent(proof)!==true)throw fail();
 return {status:"photo_absence_verified",mediaId:s.mediaId};
}
export async function cleanupScopedStorageObject({storage,proof,guards}){
 if(await guards.assertCleanup(proof)!==true)throw fail();
 const before=await guards.readExactObject(proof);
 if(!["owned","absent"].includes(before))throw fail();
 if(before==="owned"){
  if(await guards.assertCleanup(proof)!==true)throw fail();
  const r=await storage.remove([proof.path]);
  if(r.error)throw fail();
 }
 if(await guards.assertCleanup(proof)!==true||await guards.readExactObject(proof)!=="absent"||await guards.assertCleanup(proof)!==true)throw fail();
}
