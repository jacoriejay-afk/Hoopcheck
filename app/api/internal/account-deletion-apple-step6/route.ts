// Exact serving-tree readiness-only overlay. No revocation/provider/worker route.
import {handleAppleStep6ProductionReadiness} from "../../../../lib/server/apple-step6-machine.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const MAX_WINDOW_MS=15*60_000,MAX_REQUEST_MS=45_000;
const held=()=>Response.json({error:"held"},{status:403,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
function canonicalUtc(value:string|undefined):number|null{
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return null;
 const ms=Date.parse(value);if(!Number.isSafeInteger(ms)||new Date(ms).toISOString()!==value)return null;return ms;
}
export async function POST(request:Request){
 try{
  if(process.env.ACCOUNT_DELETION_APPLE_READINESS_ENABLED!=="true"||process.env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED==="true")return held();
  const issued=canonicalUtc(process.env.ACCOUNT_DELETION_APPLE_READINESS_ISSUED_UTC);
  const expires=canonicalUtc(process.env.ACCOUNT_DELETION_APPLE_READINESS_EXPIRES_UTC);
  const now=Date.now();
  if(issued===null||expires===null||issued>now||expires<=now||expires<=issued||expires-issued>MAX_WINDOW_MS||request.signal.aborted)return held();
  // Deployment-local, immutable deadline. Gate every network hop, even if
  // RSA/JWKS or protected owner approval was asynchronous across expiry.
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(Math.min(MAX_REQUEST_MS,expires-now))]);
  const scopedRequest=new Request(request,{signal});
  const boundedFetch:typeof fetch=async(input,init)=>{
   if(signal.aborted||Date.now()>=expires)throw Error("held");
   return fetch(input,{...init,signal:AbortSignal.any([signal,...(init?.signal?[init.signal]:[])])});
  };
  const response=await handleAppleStep6ProductionReadiness(scopedRequest,process.env,boundedFetch);
  if(signal.aborted||Date.now()>=expires)return held();
  return response;
 }catch{return held();}
}
