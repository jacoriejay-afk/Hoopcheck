import "server-only";
import {createPrivateKey,timingSafeEqual} from "node:crypto";
import {AppStoreServerAPIClient,Environment} from "@apple/app-store-server-library";
import {APPLE_APP_ID,APPLE_BUNDLE_ID} from "../../billing/apple-products";
import {appleConfiguration,appleServices,appleTrustRoots} from "./proofs";

export function probeDiagnostic(env:NodeJS.ProcessEnv=process.env){
 if(env.APPLE_IAP_NOTIFICATION_PROBE_ENABLED!=="true")return "probe_disabled";
 if(env.APPLE_IAP_ENABLED==="true")return "billing_already_enabled";
 if(env.VERCEL_ENV!=="production")return "wrong_deployment";
 if(env.APPLE_IAP_ENVIRONMENT!=="Production")return "wrong_environment";
 if(env.NEXT_PUBLIC_SUPABASE_URL!=="https://ucbdceaieyenljcwlhnj.supabase.co"&&env.NEXT_PUBLIC_SUPABASE_URL!=="https://ucbdceaieyenljcwlhnj.supabase.co/")return "wrong_database";
 return null;
}
export function probeEnabled(env:NodeJS.ProcessEnv=process.env){return probeDiagnostic(env)===null;}
export function probeAuthorized(header:string|null,env:NodeJS.ProcessEnv=process.env){
 const secret=env.LIVE_SCORES_CRON_SECRET;
 if(!secret||secret.length<16)return false;
 const a=Buffer.from(header??""),b=Buffer.from("Bearer "+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export class ProbeError extends Error{
 constructor(public readonly code:string){super(code);}
}
function probeConfiguration(){
 const diagnostic=probeDiagnostic();
 if(diagnostic)throw new ProbeError(diagnostic);
 try{return appleConfiguration({...process.env,APPLE_IAP_ENABLED:"true"});}
 catch{
  // Only the authenticated operator sees fixed diagnostic codes. Never return
  // an environment value, raw OpenSSL error, token or signing material.
  const keyID=process.env.APPLE_IAP_KEY_ID??"";
  const issuerID=process.env.APPLE_IAP_ISSUER_ID??"";
  const key=process.env.APPLE_IAP_PRIVATE_KEY?.replace(/\\n/g,"\n")??"";
  if(!keyID)throw new ProbeError("apple_key_id_missing");
  if(!/^[A-Z0-9]{10}$/.test(keyID))throw new ProbeError("apple_key_id_format");
  if(!issuerID)throw new ProbeError("apple_issuer_missing");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(issuerID))throw new ProbeError("apple_issuer_format");
  if(!key)throw new ProbeError("apple_private_key_missing");
  if(key.length>8192)throw new ProbeError("apple_private_key_format");
  let parsed:ReturnType<typeof createPrivateKey>;
  try{parsed=createPrivateKey(key);}catch{throw new ProbeError("apple_private_key_format");}
  if(parsed.asymmetricKeyType!=="ec"||parsed.asymmetricKeyDetails?.namedCurve!=="prime256v1")throw new ProbeError("apple_private_key_curve");
  throw new ProbeError("apple_configuration");
 }
}
export function checkProbeConfiguration(){
 const config=probeConfiguration();
 try{appleTrustRoots();}catch{throw new ProbeError("apple_trust");}
 return config;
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
async function deadline<T>(work:Promise<T>,ms:number,code:string):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([work,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new ProbeError(code)),ms);})]);}
 finally{if(timer)clearTimeout(timer);}
}
function requestFailure(error:unknown):ProbeError{
 if(error instanceof ProbeError)return error;
 const status=typeof error==="object"&&error!==null&&"httpStatusCode" in error?error.httpStatusCode:undefined;
 return new ProbeError(status===401?"apple_request_unauthorized":status===403?"apple_request_forbidden":status===429?"apple_request_rate_limited":"apple_request_failed");
}
export async function runNotificationProbe(){
 const config=checkProbeConfiguration();
 const client=new AppStoreServerAPIClient(config.key,config.keyID,config.issuerID,APPLE_BUNDLE_ID,config.environment);
 let token:unknown;
 try{token=(await deadline(client.requestTestNotification(),8000,"apple_request_timeout")).testNotificationToken;}
 catch(error){throw requestFailure(error);}
 if(typeof token!=="string"||!token||token.length>4096)throw new ProbeError("apple_token_missing");
 // One test request. Three bounded status polls and at most one signed proof
 // verification. Budget: 8 + 3*6 + 2*3 + 20 = 52 seconds, before overhead.
 for(let i=0;i<3;i++){
  if(i>0)await new Promise(resolve=>setTimeout(resolve,3000));
  if(!probeEnabled())throw new ProbeError("probe_disabled");
  let status:Awaited<ReturnType<typeof client.getTestNotificationStatus>>;
  try{status=await deadline(client.getTestNotificationStatus(token),6000,"apple_delivery_unconfirmed");}
  catch{continue;}
  if(status.sendAttempts?.some(a=>a.sendAttemptResult==="SUCCESS")){
   try{if(await deadline(verifyProbeNotification(status.signedPayload),20000,"apple_signature_unconfirmed"))return;}
   catch{/* Do not return signed payload or raw verification error. */}
   throw new ProbeError("apple_signature_unconfirmed");
  }
 }
 throw new ProbeError("apple_delivery_unconfirmed");
}
