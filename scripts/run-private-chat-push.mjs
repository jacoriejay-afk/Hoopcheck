import {Buffer} from "node:buffer";
import process from "node:process";
import {pathToFileURL} from "node:url";
import {createExpoPushProvider} from "./expo-private-chat-push-provider.mjs";
import {deliverPrivateChatPush,reconcilePrivateChatPushReceipt} from "./private-chat-push-worker.mjs";
// Explicitly invoked one operation at a time. No cron, deployment or activation.
class PushPreflightError extends Error {
 constructor(code,message="Push configuration unavailable"){super(message);this.code=code;}
}
// Emit only fixed local codes, never exception text or credential-derived values.
export function pushDiagnosticCode(error){return error instanceof PushPreflightError&&["worker_held","project_url","service_key_format","service_key_role","service_key_project","expo_token_format","database_client","sender_gate","batch_limit"].includes(error.code)?error.code:"worker_failed";}
export async function runPrivateChatPush({env=process.env,mode,createClient,fetcher=fetch}={}){
 if(mode!=="preflight"&&(env.HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED!=="true"||!["send","receipt"].includes(mode)))throw new PushPreflightError("worker_held","Push worker held");
 const ref=env.HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF,url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!/^[a-z0-9]{20}$/.test(ref??"")||url!=="https://"+ref+".supabase.co")throw new PushPreflightError("project_url");
 if(typeof key!=="string"||key.length>8192)throw new PushPreflightError("service_key_format");
 let claims;
 try{const parts=key.split(".");if(parts.length!==3||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))throw Error();claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));}catch{throw new PushPreflightError("service_key_format");}
 if(claims?.role!=="service_role")throw new PushPreflightError("service_key_role");
 if(claims?.ref!==ref)throw new PushPreflightError("service_key_project");
 let provider;
 try{provider=createExpoPushProvider({accessToken:env.HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN,fetcher});}catch{throw new PushPreflightError("expo_token_format");}
 // Configuration validation only: never import the DB client, open a socket,
 // claim receipts, or pretend these local checks prove provider acceptance.
 if(mode==="preflight")return "configuration_validated_only";
 let db;
 try{const factory=createClient??(await import("@supabase/supabase-js")).createClient;
 db=await factory(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch(input,init){const u=new URL(input instanceof Request?input.url:input);if(u.origin!==url)throw Error("Unexpected worker origin");const signal=init?.signal??(input instanceof Request?input.signal:undefined);const timeout=AbortSignal.timeout(10000);return fetcher(input,{...init,redirect:"error",signal:signal?AbortSignal.any([signal,timeout]):timeout});}}});
 if(typeof db?.rpc!=="function")throw Error();}catch{throw new PushPreflightError("database_client");}
 if(mode==="send"){let ready;try{ready=await db.rpc("private_chat_push_provider_ready");}catch{throw new PushPreflightError("sender_gate","Push worker held");}if(ready?.error||ready?.data!==true)throw new PushPreflightError("sender_gate","Push worker held");return deliverPrivateChatPush(db,provider);}
 return reconcilePrivateChatPushReceipt(db,provider);
}
// Bounded host batch. Only acknowledged, terminal per-job outcomes permit
// another claim. Receipt polling is separate and never resends a message.
// Stop on provider backoff, uncertain sends, pending receipts or a lost ACK.
export async function runPrivateChatPushBatch({env=process.env,mode,...options}={}){
 const raw=env.HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS??"1";
 if(typeof raw!=="string"||! /^(?:[1-9]|1[0-9]|20)$/.test(raw))throw new PushPreflightError("batch_limit");
 if(!["send","receipt"].includes(mode))throw new PushPreflightError("worker_held","Push worker held");
 const limit=Number(raw);
 const terminal=mode==="send"?new Set(["sent","cancelled","invalid_token"]):new Set(["provider_received","provider_error","invalid_token"]);
 let processed=0;
 for(let i=0;i<limit;i++){
  const outcome=await runPrivateChatPush({...options,env,mode});
  if(!terminal.has(outcome))return {outcome,processed};
  processed++;
 }
 return {outcome:"limit_reached",processed};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const mode=process.argv[2];
  const result=mode==="preflight"||process.env.HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS===undefined?{outcome:await runPrivateChatPush({mode})}:await runPrivateChatPushBatch({mode});
  console.log(JSON.stringify(result));
  if(result.outcome==="uncertain")process.exitCode=2;
 }
 catch(error){console.error("Private chat push unavailable. Diagnostic: "+pushDiagnosticCode(error));process.exitCode=1;}
}
