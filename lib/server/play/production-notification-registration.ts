import "server-only";
import {createClient} from "@supabase/supabase-js";
import {authenticatePlayPush} from "./push-auth";
import {createProductionPlayNotifications,type ProductionPlayJob} from "./production-notification";
import {createPlayProductionVerificationClient,validPlayProduction} from "./production-verification";
import {createPlayTokenVault} from "./token-vault";

const root="https://hoopcheck.online/api/mobile/play/notifications";
const validKey=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/i.test(v);
export async function handleProductionPlayNotice(request:Request,action:"push"|"work"):Promise<Response>{
 const response=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
 if(request.url!==root+"/"+action)return response(404);
 const env=process.env;
 const enabled=()=>env.HOOPCHECK_PLAY_PRODUCTION_RTDN_ENABLED==="true"&&
   env.HOOPCHECK_PLAY_PRODUCTION_RUNTIME_ENABLED==="true"&&validPlayProduction(env);
 if(!enabled())return response(503);
 try{
  const {NEXT_PUBLIC_SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:secret,
   HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY:enc,HOOPCHECK_PLAY_TOKEN_INDEX_KEY:index,
   HOOPCHECK_PLAY_PRODUCTION_RTDN_EMAIL:email,HOOPCHECK_PLAY_PRODUCTION_RTDN_SUBJECT:subject,
   HOOPCHECK_PLAY_PRODUCTION_RTDN_SUBSCRIPTION:subscription,HOOPCHECK_PLAY_PRODUCTION_RTDN_WORKER_KEY:workerKey}=env;
  if(!url||!secret||!validKey(enc)||!validKey(index)||!validKey(workerKey)||workerKey!==workerKey.toLowerCase()||
    !email||!subject||!subscription)return response(503);
  const provider=createPlayProductionVerificationClient(env);
  const vault=createPlayTokenVault(enc,index);
  const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const rpc=async(name:string,args?:Record<string,unknown>)=>{
   if(!enabled())throw Error();
   const {data,error}=await db.rpc(name,args);
   if(error)throw Error();
   return data as unknown;
  };
  if(action==="work"&&!request.headers.get("authorization"))return response(401);
  const runtime=createProductionPlayNotifications({
   enabled,subscription,workerKey,now:Date.now,
   authenticate:async a=>{
    await authenticatePlayPush(a,{audience:root+"/push",email,subject},fetch);
    if(await rpc("play_production_rtdn_enabled")!==true)throw Error();
   },
   fingerprint:t=>vault.fingerprint(t,"production"),
   enqueue:async (s,m,f)=>await rpc("play_enqueue_production_notice",{p_subscription:s,p_message:m,p_fingerprint:f})===true,
   lease:async()=>{
    // A disabled database gate is not an empty, successfully processed queue.
    if(await rpc("play_production_rtdn_enabled")!==true)throw Error();
    return await rpc("play_lease_production_notice") as ProductionPlayJob|null;
   },
   accountId:provider.accountId,
   open:j=>vault.open({version:1,fingerprint:j.fingerprint,envelope:j.credentialEnvelope},j.owner,"production"),
   observe:provider.observeLifecycle,
   finish:async(j,o)=>await rpc("play_finish_production_notice",{p_id:j.id,p_lease:j.lease,p_owner:j.owner,
    p_fingerprint:j.fingerprint,p_product:j.productId,p_plan:j.basePlanId,p_state:o?.state??null,
    p_period:o?.periodEnd??null,p_auto:o?.autoRenew??null})===true
  });
  return await runtime[action](request);
 }catch{return response(503);}
}
