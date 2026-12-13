// Bounded JSON input for private account export endpoints. Never read an
// untrusted request body into an unbounded string or log its contents.
export async function readBoundedExportJson(request:Request,signal:AbortSignal):Promise<unknown>{
 const type=request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
 const length=request.headers.get("content-length");
 if(type!=="application/json"||(length!==null&&(!/^\d+$/.test(length)||Number(length)>1024))||signal.aborted||!request.body)throw Error("Invalid export request.");
 const reader=request.body.getReader();
 const bytes=new Uint8Array(1024);let size=0;
 const abort=()=>{void reader.cancel().catch(()=>{});};
 signal.addEventListener("abort",abort,{once:true});
 try{
  for(;;){
   if(signal.aborted)throw Error("Invalid export request.");
   const part=await reader.read();
   if(signal.aborted)throw Error("Invalid export request.");
   if(part.done)break;
   if(size+part.value.byteLength>bytes.length)throw Error("Invalid export request.");
   bytes.set(part.value,size);size+=part.value.byteLength;
  }
  if(!size||signal.aborted)throw Error("Invalid export request.");
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,size)));
 }finally{
  signal.removeEventListener("abort",abort);
  void reader.cancel().catch(()=>{});reader.releaseLock();
 }
}
