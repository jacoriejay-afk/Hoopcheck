// Review-only isolated transport. No issuer, network default, service-role
// credential, CLI or activation. Trusted authorizeExact must atomically burn
// a one-use live scan/object permit and supply a provider-verifiable *scoped*
// read JWT, never an admin credential. confirmExact independently rechecks the
// current catalog and claim after the bounded GET. Neither callback is client
// input. Until those implementations and hosted signed acceptance exist, hold.
const ORIGIN="https://oibsppyngtbfaitlxlvl.supabase.co";
const ROLE="hoopcheck_dm_immutable_storage_reader";
const BUCKET="hoop-dm-media";
const MAX=104857600;
// A publishable key identifies the Test application at the gateway; the
// scoped bearer remains the only authorization. Never accept a secret or JWT here.
const publishable=/^sb_publishable_[A-Za-z0-9_-]{16,128}$/;
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const version=/^[A-Za-z0-9._:-]{1,256}$/;
const file=/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const kinds={photo:["image/jpeg","image/png","image/webp"],video:["video/mp4","video/webm","video/quicktime"],voice:["audio/mpeg","audio/mp4","audio/aac","audio/ogg","audio/webm"]};
const fields=["bucket","attachment_id","scan_id","owner_id","object_id","version","path","slot","kind","expectedSize","maxBytes","expires"];
const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
const sameScope=(a,b)=>object(a)&&fields.every(k=>a[k]===b[k]);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
function validScope(s,t){
 if(!object(s)||s.bucket!==BUCKET||!["source","rendition"].includes(s.slot)||!Object.hasOwn(kinds,s.kind)||
  ![s.attachment_id,s.scan_id,s.owner_id,s.object_id].every(x=>uuid.test(x??""))||!version.test(s.version??"")||
  !integer(s.maxBytes,1,MAX)||!integer(s.expires,t+1,t+300000)||
  (s.slot==="source"?!integer(s.expectedSize,1,s.maxBytes):s.expectedSize!==null))return false;
 if(typeof s.path!=="string"||s.path.length>256||s.path.includes(".."))return false;
 const parts=s.path.split("/");
 return parts.length===4&&uuid.test(parts[0])&&parts[1]===s.owner_id&&parts[2]===s.attachment_id&&file.test(parts[3]);
}
function claimsFor(token){
 // Shape check only. Provider signature verification is still mandatory;
 // this check is never an authorization decision and accepts no admin role.
 if(typeof token!=="string"||token.length>4096)return null;
 const p=token.split(".");
 if(p.length!==3||p.some(x=>!/^[A-Za-z0-9_-]+$/.test(x)))return null;
 try{return JSON.parse(Buffer.from(p[1],"base64url").toString("utf8"));}catch{return null;}
}
function scopedToken(token,s,permit,t){
 const c=claimsFor(token);
 return object(c)&&c.role===ROLE&&c.iss===ORIGIN+"/auth/v1"&&c.aud==="authenticated"&&
  c.jti===permit&&c.sub===s.owner_id&&integer(c.iat,0,Math.floor(t/1000))&&
  integer(c.exp,Math.floor(t/1000)+1,Math.floor(s.expires/1000))&&
  (c.exp-c.iat)<=60&&sameScope(c.dm_claim,s);
}
function catalog(p,s){
 // Catalog proof is not returned by Storage info (it omits owner_id).
 // Only trusted broker may supply it; it must be freshly read from the
 // independently bound current row and live scan, not echoed user inputs.
 return sameScope(p,s)&&p.state==="claimed"&&p.archived_at===null&&p.is_delete_marker===false&&
  p.is_versioned===false&&p.public===false&&integer(p.size,1,s.maxBytes)&&
  (s.expectedSize===null||s.expectedSize===p.size)&&kinds[s.kind].includes(p.mime)&&
  typeof p.etag==="string"&&p.etag.length>0&&p.etag.length<=256;
}
function urlFor(s,info){
 const path=s.path.split("/").map(encodeURIComponent).join("/");
 const u=new URL("/storage/v1/object/"+(info?"info/":"")+"authenticated/"+BUCKET+"/"+path,ORIGIN);
 u.searchParams.set("versionId",s.version);
 return u.toString();
}
function infoMatches(i,s,p){
 return object(i)&&i.id===s.object_id&&i.name===s.path&&i.version===s.version&&i.bucket_id===BUCKET&&
  i.archived_at===null&&i.is_delete_marker===false&&i.is_versioned===false&&
  i.size===p.size&&i.content_type===p.mime&&i.etag===p.etag&&
  (i.content_encoding===null||i.content_encoding==="identity");
}
async function bounded(response,limit){
 if(!response.body||typeof response.body.getReader!=="function")return null;
 const reader=response.body.getReader(); const chunks=[];let total=0,b;
 try{
  while(true){
   const r=await reader.read();if(r.done)break;
   if(!(r.value instanceof Uint8Array)||r.value.byteLength>limit-total)return null;
   chunks.push(Buffer.from(r.value));total+=r.value.byteLength;
  }
  b=Buffer.concat(chunks,total);return b;
 }finally{
  for(const c of chunks)c.fill(0);
  try{await reader.cancel()}catch{}
  reader.releaseLock();
 }
}
export function createIsolatedDmVersionReader({enabled=false,projectOrigin,publishableApiKey,authorizeExact,confirmExact,fetchImpl,now=Date.now}={}){
 if(enabled!==true||projectOrigin!==ORIGIN||typeof publishableApiKey!=="string"||!publishable.test(publishableApiKey)||typeof authorizeExact!=="function"||typeof confirmExact!=="function"||typeof fetchImpl!=="function")return null;
 let scan=null;const attempts=new Set();
 return async function readExact(s){
  let bytes=null,controller,timer;try{
   if(!object(s))return null;
   s=Object.freeze(Object.fromEntries(fields.map(k=>[k,s[k]])));
   const t=now();if(!validScope(s,t))return null;
   // Single scan, one source and at most one rendition authorization.
   if(scan===null)scan=s.scan_id;
   if(scan!==s.scan_id||attempts.has(s.slot))return null;
   attempts.add(s.slot);
   const grant=await authorizeExact(Object.freeze(Object.fromEntries(fields.map(k=>[k,s[k]]))));
   if(!object(grant)||!uuid.test(grant.permit_id??"")||!catalog(grant.proof,s)||
     !scopedToken(grant.bearer,s,grant.permit_id,now()))return null;
   const proof=Object.freeze({...grant.proof});
   const c=claimsFor(grant.bearer);
   const remaining=Math.min(s.expires,c.exp*1000)-now();if(remaining<=0)return null;
   controller=new AbortController();timer=setTimeout(()=>controller.abort(),remaining);
   const headers=Object.freeze({apikey:publishableApiKey,Authorization:"Bearer "+grant.bearer,"Accept-Encoding":"identity"});
   const request=async (isInfo)=>{
    if(now()>=Math.min(s.expires,c.exp*1000))throw Error("Expired DM transport");
    const u=urlFor(s,isInfo);
    const response=await fetchImpl(u,{method:"GET",headers,redirect:"error",cache:"no-store",signal:controller.signal});
    if(!response||response.status!==200||response.redirected===true||response.url!==u)throw Error("DM transport refused");
    const enc=response.headers.get("content-encoding");
    if(enc&&enc!=="identity")throw Error("DM transport refused");
    return response;
   };
   const info=await request(true);
   if(info.headers.get("content-type")?.split(";")[0]!=="application/json")return null;
   const infoBytes=await bounded(info,16384);if(!infoBytes)return null;
   let i;try{i=JSON.parse(infoBytes.toString("utf8"))}finally{infoBytes.fill(0)}
   if(!infoMatches(i,s,proof))return null;
   const body=await request(false);
   if(body.headers.get("content-type")?.split(";")[0]!==proof.mime||
      body.headers.get("etag")!==proof.etag||
      body.headers.get("content-length")!==String(proof.size)){
    try{await body.body?.cancel()}catch{}
    return null;
   }
   bytes=await bounded(body,proof.size);
   if(!bytes||bytes.length!==proof.size||now()>=Math.min(s.expires,c.exp*1000))return null;
   const readback=await confirmExact(Object.freeze({permit_id:grant.permit_id,...Object.fromEntries(fields.map(k=>[k,s[k]]))}));
   if(!catalog(readback,s)||readback.size!==proof.size||readback.mime!==proof.mime||readback.etag!==proof.etag||
     now()>=Math.min(s.expires,c.exp*1000))return null;
   const result={bucket:BUCKET,owner_id:s.owner_id,object_id:s.object_id,version:s.version,path:s.path,
    mime:proof.mime,size:proof.size,bytes};
   bytes=null;return result;
  }catch{return null}
  finally{if(timer)clearTimeout(timer);controller?.abort();bytes?.fill(0)}
 };
}
