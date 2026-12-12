import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const verificationStagingEndpoint = "https://hoopcheck.online/api/native2/verification-video-stage";
export const verificationStagingBucket = "native2-verification-staging";
export const nativeVerificationSubmissionEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_VERIFICATION_VIDEO_SUBMISSION_ENABLED === "true";
type VideoType = "video/mp4" | "video/quicktime";
export function parseVerificationUploadGrant(value: unknown, owner: string, contentType: VideoType) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !UUID.test(owner)) throw Error("Invalid upload grant");
  const grant = value as Record<string, unknown>;
  if (typeof grant.reservationId !== "string" || !UUID.test(grant.reservationId) ||
      grant.bucket !== verificationStagingBucket || grant.state !== "staging_only" || grant.expiresIn !== 7200 ||
      grant.path !== owner + "/" + grant.reservationId + (contentType === "video/mp4" ? ".mp4" : ".mov") ||
      typeof grant.token !== "string" || !/^[A-Za-z0-9._-]{1,8192}$/.test(grant.token)) throw Error("Invalid upload grant");
  return {path: grant.path as string, token: grant.token};
}
// Cancellation settles the caller even when native transport ignores abort.
// A reservation may still have committed; never automatically retry it.
export function awaitVerificationOperation<T>(operation:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error("Upload unavailable"));return;}
  const cancel=()=>{signal.removeEventListener("abort",cancel);reject(Error("Upload unavailable"));};
  signal.addEventListener("abort",cancel,{once:true});
  Promise.resolve().then(()=>{
   if(signal.aborted)throw Error("Upload unavailable");
   return operation();
  }).then(value=>{
   if(signal.aborted)reject(Error("Upload unavailable"));else resolve(value);
  },reject).finally(()=>signal.removeEventListener("abort",cancel));
 });
}
export async function requestVerificationUpload(input: {owner:string;requestId:string;contentType:VideoType;size:number;consent:boolean;token:string;signal:AbortSignal}, request:NativeJsonFetch=fetch) {
  if (input.consent !== true || !UUID.test(input.owner) || !UUID.test(input.requestId) ||
      !["video/mp4","video/quicktime"].includes(input.contentType) || !Number.isSafeInteger(input.size) ||
      input.size < 1 || input.size > 50*1024*1024 || !input.token || input.token.length > 16384 || /\s/.test(input.token) || input.signal.aborted) throw Error("Upload unavailable");
  const response = await awaitVerificationOperation(()=>request(verificationStagingEndpoint,{method:"POST",headers:{Authorization:"Bearer "+input.token,"Content-Type":"application/json"},body:JSON.stringify({requestId:input.requestId,contentType:input.contentType,size:input.size,consent:true}),signal:input.signal,redirect:"error",cache:"no-store"}),input.signal);
  if (!response.ok || response.redirected || response.url !== verificationStagingEndpoint || input.signal.aborted) throw Error("Upload unavailable");
  const grant = parseVerificationUploadGrant(await awaitVerificationOperation(()=>response.json(),input.signal),input.owner,input.contentType);
  if (input.signal.aborted) throw Error("Upload unavailable");
  return grant;
}
