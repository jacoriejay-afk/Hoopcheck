// Server-only gateway transport. No privileged credentials or mutation retries.
const REQUEST_BYTES=16384,RESPONSE_BYTES=524288;
export class MarketBodyError extends Error{
 constructor(status=400){super("Market request unavailable.");this.status=status;}
}
function cancelReader(reader){try{void reader.cancel().catch(()=>{});}catch{}}
function cancelBody(body){try{void body?.cancel().catch(()=>{});}catch{}}
function declaredBytes(headers,max){
 const declared=headers.get("content-length");
 if(declared===null)return;
 if(!/^[0-9]+$/.test(declared)||!Number.isSafeInteger(Number(declared)))throw new MarketBodyError();
 if(Number(declared)>max)throw new MarketBodyError(413);
}
function abortable(task,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(new MarketBodyError());return;}
  const abort=()=>reject(new MarketBodyError());
  signal.addEventListener("abort",abort,{once:true});
  Promise.resolve().then(()=>{if(signal.aborted)throw new MarketBodyError();return task();})
   .then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
 });
}
export async function readMarketRequest(request,signal){
 const encoding=request.headers.get("content-encoding");
 if(encoding!==null&&encoding.trim().toLowerCase()!=="identity"){cancelBody(request.body);throw new MarketBodyError();}
 try{declaredBytes(request.headers,REQUEST_BYTES);}catch(error){cancelBody(request.body);throw error;}
 if(!request.body||signal.aborted){cancelBody(request.body);throw new MarketBodyError();}
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let bytes=0,raw="",complete=false;
 try{
  while(true){
   const {done,value}=await abortable(()=>reader.read(),signal);
   if(signal.aborted)throw new MarketBodyError();
   if(done)break;
   if(!(value instanceof Uint8Array)||value.byteLength>REQUEST_BYTES-bytes)throw new MarketBodyError(413);
   bytes+=value.byteLength;raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();const result=JSON.parse(raw);complete=true;return result;
 }finally{
  if(!complete)cancelReader(reader);
  try{reader.releaseLock();}catch{}
 }
}
export function createMarketServerFetch(projectUrl,requestSignal,fetcher=fetch){
 const origin=new URL(projectUrl).origin;
 return async(input,init)=>{
  const target=new URL(input instanceof Request?input.url:String(input));
  if(target.origin!==origin||target.username||target.password||requestSignal.aborted)throw new MarketBodyError();
  const caller=init?.signal??(input instanceof Request?input.signal:null);
  const signal=AbortSignal.any([requestSignal,...(caller?[caller]:[])]);
  const response=await abortable(()=>fetcher(input,{...init,redirect:"error",signal}),signal);
  if(signal.aborted||response.redirected){cancelBody(response.body);throw new MarketBodyError();}
  try{declaredBytes(response.headers,RESPONSE_BYTES);}catch(error){cancelBody(response.body);throw error;}
  if(!response.body)return response;
  let bytes=0;
  const stream=response.body.pipeThrough(new TransformStream({
   transform(value,controller){
    if(signal.aborted||!(value instanceof Uint8Array)||value.byteLength>RESPONSE_BYTES-bytes)throw new MarketBodyError();
    bytes+=value.byteLength;controller.enqueue(value);
   }
  }),{signal});
  return new Response(stream,{status:response.status,statusText:response.statusText,headers:response.headers});
 };
}
