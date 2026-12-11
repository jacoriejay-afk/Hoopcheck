const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const types=["image/jpeg","image/png","image/webp"];
const maxBytes=4194304;
const sessionOk=(s,id)=>s?.userId===id&&typeof s.token==="string"&&s.token.length>0&&s.token.length<=8192&&!/\s/.test(s.token);
async function readBoundedPhoto(response,size,signal){
 const declared=size===null?null:Number(size);
 if(typeof response.body?.getReader!=="function"){
  // Native fetch implementations may not expose a readable stream.
  if(declared===null||declared<12||declared>maxBytes||signal.aborted)throw Error("Photo unavailable");
  return new Uint8Array(await response.arrayBuffer());
 }
 const reader=response.body.getReader(),parts=[];let total=0,finished=false;
 try{
  while(!signal.aborted){
   const {done,value}=await reader.read();
   if(signal.aborted)throw Error("Photo unavailable");
   if(done){finished=true;break;}
   if(!(value instanceof Uint8Array)||value.length>maxBytes-total||(declared!==null&&value.length>declared-total))throw Error("Photo unavailable");
   total+=value.length;parts.push(value);
  }
  if(!finished)throw Error("Photo unavailable");
  const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  return bytes;
 }finally{if(!finished)void reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function requestScopedPhotoRead({enabled,origin,scope,userId,groupId,submissionId,mode,getSession,signal,request=fetch}){
 if(enabled!==true||!scope||!["men","women"].includes(scope.directory)||![scope.clubId,userId,groupId,submissionId].every(uuid)||!["member","review"].includes(mode)||signal?.aborted)throw Error("Photo unavailable");
 const url=new URL(origin);if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")throw Error("Photo unavailable");
 url.pathname="/api/fan-groups/scoped-photo-read";for(const [k,v] of Object.entries({directory:scope.directory,clubId:scope.clubId,groupId,submissionId,mode}))url.searchParams.set(k,v);
 const c=new AbortController(),stop=()=>c.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timer=setTimeout(stop,15000);let cancel;
 try{
  const cancelled=new Promise((_,reject)=>{cancel=()=>reject(Error("Photo unavailable"));c.signal.addEventListener("abort",cancel,{once:true});if(c.signal.aborted)cancel();});
  const run=async()=>{
   const before=await getSession();if(c.signal.aborted||!sessionOk(before,userId))throw Error("Photo unavailable");
   const response=await request(url.toString(),{method:"GET",headers:{Authorization:"Bearer "+before.token},cache:"no-store",redirect:"error",signal:c.signal});
   const mime=response.headers.get("content-type"),size=response.headers.get("content-length");
   if(c.signal.aborted||response.status!==200||response.redirected||response.url!==url.toString()||!types.includes(mime)||(size!==null&&(!/^\d+$/.test(size)||Number(size)>maxBytes)))throw Error("Photo unavailable");
   const bytes=await readBoundedPhoto(response,size,c.signal);
   if(bytes.length<12||bytes.length>maxBytes||(size!==null&&Number(size)!==bytes.length))throw Error("Photo unavailable");
   const after=await getSession();if(c.signal.aborted||!sessionOk(after,userId))throw Error("Photo unavailable");
   let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   return "data:"+mime+";base64,"+btoa(binary);
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timer);if(cancel)c.signal.removeEventListener("abort",cancel);signal?.removeEventListener("abort",stop);}
}
