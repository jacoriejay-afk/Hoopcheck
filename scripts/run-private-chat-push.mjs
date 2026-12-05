import {pathToFileURL} from "node:url";
import {createExpoPushProvider} from "./expo-private-chat-push-provider.mjs";
import {deliverPrivateChatPush,reconcilePrivateChatPushReceipt} from "./private-chat-push-worker.mjs";
// Explicitly invoked one operation at a time. No cron, deployment or activation.
export async function runPrivateChatPush({env=process.env,mode,createClient,fetcher=fetch}={}){
 if(env.HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED!=="true"||!["send","receipt"].includes(mode))throw Error("Push worker held");
 const ref=env.HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF,url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!/^[a-z0-9]{20}$/.test(ref??"")||url!=="https://"+ref+".supabase.co"||typeof key!=="string"||key.length>8192)throw Error("Push configuration unavailable");
 try{const parts=key.split(".");if(parts.length!==3||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))throw Error();const c=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));if(c.role!=="service_role"||c.ref!==ref)throw Error();}catch{throw Error("Push configuration unavailable");}
 const provider=createExpoPushProvider({accessToken:env.HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN,fetcher});
 const factory=createClient??(await import("@supabase/supabase-js")).createClient;
 const db=await factory(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch(input,init){const u=new URL(input instanceof Request?input.url:input);if(u.origin!==url)throw Error("Unexpected worker origin");const signal=init?.signal??(input instanceof Request?input.signal:undefined);const timeout=AbortSignal.timeout(10000);return fetcher(input,{...init,redirect:"error",signal:signal?AbortSignal.any([signal,timeout]):timeout});}}});
 if(mode==="send"){const ready=await db.rpc("private_chat_push_provider_ready");if(ready.error||ready.data!==true)throw Error("Push worker held");return deliverPrivateChatPush(db,provider);}
 return reconcilePrivateChatPushReceipt(db,provider);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const outcome=await runPrivateChatPush({mode:process.argv[2]});console.log(JSON.stringify({outcome}));}
 catch{console.error("Private chat push unavailable. Check accepted worker configuration and redacted evidence.");process.exitCode=1;}
}
