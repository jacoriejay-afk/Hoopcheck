import { readReviewCohortEnvelope, readReviewSession, reviewApiUrl, type ReviewContext } from "../../../../lib/auth/apple-review-context.ts";

type ResponseShape = Pick<Response,"ok"|"status"|"url"|"redirected"|"json">;
type CohortRequest = (url:string, init:{method:"POST";headers:Record<string,string>;cache:"no-store";redirect:"error";credentials:"omit";signal?:AbortSignal})=>Promise<ResponseShape>;

// No persisted proof or owner/session cache. Each operation's captured bearer
// receives a short-lived proof; retries/refreshes re-prove the current session.
// Production never calls this adapter. Client-side claims check continuity only;
// the isolated issuer and current server-owned HMAC/active-session gate authorize.
export async function reviewCohortHeaders(context:ReviewContext, token:string, request:CohortRequest, signal?:AbortSignal) {
  const anchor=readReviewSession(context,token);
  if(signal?.aborted)throw Error("Review account unavailable.");
  const url=reviewApiUrl(context,"/api/mobile/review/cohort");
  const response=await request(url,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Cache-Control":"no-store"},cache:"no-store",redirect:"error",credentials:"omit",signal});
  if(signal?.aborted||!response.ok||response.redirected||response.url!==url)throw Error("Review account unavailable.");
  const result:unknown=await response.json();
  const now=Date.now();
  const current=readReviewSession(context,token,now);
  if(signal?.aborted||!result||typeof result!=="object"||Array.isArray(result)||!("owner" in result)||result.owner!==anchor.owner||
     !("session" in result)||result.session!==anchor.session||current.owner!==anchor.owner||current.session!==anchor.session||
     !("proof" in result)||typeof result.proof!=="string")throw Error("Review account unavailable.");
  readReviewCohortEnvelope(context,current,result.proof,now);
  return {"x-hoopcheck-review-cohort":result.proof};
}
