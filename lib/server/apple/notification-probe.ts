import "server-only";
import {timingSafeEqual} from "node:crypto";
import {AppStoreServerAPIClient,Environment} from "@apple/app-store-server-library";
import {APPLE_APP_ID,APPLE_BUNDLE_ID} from "../../billing/apple-products";
import {appleConfiguration,appleServices} from "./proofs";

export function probeEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.APPLE_IAP_NOTIFICATION_PROBE_ENABLED==="true" &&
 env.APPLE_IAP_ENABLED!=="true" && env.VERCEL_ENV==="production" &&
 env.APPLE_IAP_ENVIRONMENT==="Production" &&
 env.NEXT_PUBLIC_SUPABASE_URL==="https://ucbdceaieyenljcwlhnj.supabase.co";
}
export function probeAuthorized(header:string|null,env:NodeJS.ProcessEnv=process.env){
 const secret=env.LIVE_SCORES_CRON_SECRET;
 if(!secret||secret.length<16)return false;
 const a=Buffer.from(header??""),b=Buffer.from("Bearer "+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
function probeConfiguration(){
 if(!probeEnabled())throw Error("disabled");
 return appleConfiguration({...process.env,APPLE_IAP_ENABLED:"true"});
}
// Separate signed TEST-only path. No membership or notification ledger writes.
export async function verifyProbeNotification(signed:unknown){
 const config=probeConfiguration();
 const notice=await appleServices(config).verifyNotification(signed);
 return probeEnabled()&&notice.notificationType==="TEST"&&
 notice.data?.environment===Environment.PRODUCTION&&
 notice.data?.bundleId===APPLE_BUNDLE_ID&&notice.data?.appAppleId===APPLE_APP_ID&&
 !notice.data.signedTransactionInfo&&!notice.data.signedRenewalInfo;
}
async function deadline<T>(work:Promise<T>):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([work,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("deadline")),15000);})]);}
 finally{if(timer)clearTimeout(timer);}
}
export async function runNotificationProbe(){
 const config=probeConfiguration();
 const client=new AppStoreServerAPIClient(config.key,config.keyID,config.issuerID,APPLE_BUNDLE_ID,config.environment);
 const result=await deadline(client.requestTestNotification());
 const token=result.testNotificationToken;
 if(typeof token!=="string"||!token||token.length>4096)throw Error("missing token");
 // One test request, bounded status polling only. No token or payload is returned.
 for(let i=0;i<3;i++){
  if(!probeEnabled())throw Error("disabled");
  if(i>0)await new Promise(resolve=>setTimeout(resolve,3000));
  try{
   const status=await deadline(client.getTestNotificationStatus(token));
   if(status.sendAttempts?.some(a=>a.sendAttemptResult==="SUCCESS")&&
    await verifyProbeNotification(status.signedPayload))return true;
  }catch{/* Apple may not have recorded the delivery yet. */}
 }
 return false;
}
