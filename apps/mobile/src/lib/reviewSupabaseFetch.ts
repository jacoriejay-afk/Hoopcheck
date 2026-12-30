import { readReviewSession } from "../../../../lib/auth/apple-review-context.ts";
import type { NativeRuntimeEnvironment } from "./runtimeEnvironmentCore.ts";

const unavailable=():never=>{throw Error("This data service is unavailable in the isolated review environment.");};
const uuid="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const mfaRoute=new RegExp("^/auth/v1/factors/"+uuid+"/(?:challenge|verify)$");

// The normal Supabase transport is not changed. If a future complete review
// bootstrap selects an isolated context, only ordinary login/refresh, existing
// MFA challenge, user verification, logout, active-session proof and the exact
// signed own-profile scalar may use
// this shared client until feature-specific PostgREST/Storage/RPC acceptance.
// The separate exact native Bootstrap/Apple API transports handle membership.
// No direct storage grant, upload, provider call or REST mutation can escape
// via the shared client solely because a valid Sandbox receipt was acquired.
export function createReviewSupabaseFetch(runtime:NativeRuntimeEnvironment, request:typeof fetch=fetch):typeof fetch {
 const context=runtime.review,key=runtime.supabaseKey;
 if(runtime.mode!=="apple-review" || !context || runtime.supabaseUrl!==context.database || !key)return unavailable();
 return async(input,init)=>{
  const raw=typeof input==="string"?input:input instanceof URL?input.href:input.url;
  const url=new URL(raw);
  const method=(init?.method??(input instanceof Request?input.method:"GET")).toUpperCase();
  if(url.origin!==context.database || url.username || url.password || url.hash || /%|\/\//.test(url.pathname))return unavailable();
  const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));
  const bearer=headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1]??null;
  if(headers.get("apikey")!==key)return unavailable();
  const authToken=url.pathname==="/auth/v1/token"&&method==="POST"&&
    (url.search==="?grant_type=password"||url.search==="?grant_type=refresh_token");
  const logout=url.pathname==="/auth/v1/logout"&&method==="POST"&&
    (!url.search||["?scope=local","?scope=global","?scope=others"].includes(url.search));
  const verifyUser=url.pathname==="/auth/v1/user"&&method==="GET"&&!url.search;
  const verifyMfa=mfaRoute.test(url.pathname)&&method==="POST"&&!url.search;
  const sessionProof=url.pathname==="/rest/v1/rpc/confirm_active_account_session"&&method==="POST"&&!url.search;
  const ownProfile=url.pathname==="/rest/v1/rpc/app_review_own_profile_read"&&method==="POST"&&!url.search;
  const directory=url.pathname==="/rest/v1/rpc/app_review_directory_read"&&method==="POST"&&!url.search;
  const homeTextFeed=url.pathname==="/rest/v1/rpc/app_review_home_text_feed_read"&&method==="POST"&&!url.search;
  if(authToken) {
    // SDK's password/refresh requests use the exact pinned public key;
    // reject another project's bearer before any network communication.
    if(bearer!==null && bearer!==key)return unavailable();
  }else if(logout||verifyUser||verifyMfa||sessionProof||ownProfile||directory||homeTextFeed) {
    if(!bearer)return unavailable();
    readReviewSession(context,bearer);
  }else return unavailable();
  const response=await request(input,{...init,redirect:"error",credentials:"omit"});
  if(response.redirected || response.url!==url.href)return unavailable();
  return response;
 };
}

// The realtime socket does not pass through global.fetch. A dormant review
// context must never connect until channel scope and authorization are reviewed.
// This structural transport has no dependency on a real socket constructor.
// Its constructor always fails; unreachable members satisfy the SDK contract.
export function blockedReviewRealtimeTransport() {
 return class {
  readonly CONNECTING=0; readonly OPEN=1; readonly CLOSING=2; readonly CLOSED=3;
  readonly readyState=3; readonly url=""; readonly protocol="";
  onopen:((event:Event)=>void)|null=null;
  onmessage:((event:MessageEvent)=>void)|null=null;
  onclose:((event:CloseEvent)=>void)|null=null;
  onerror:((event:Event)=>void)|null=null;
  constructor(_address:string|URL,_protocols?:string|string[]) { throw Error("Realtime is unavailable in the isolated review environment."); }
  close(_code?:number,_reason?:string):void { return unavailable(); }
  send(_data:string|ArrayBufferLike|Blob|ArrayBufferView):void { return unavailable(); }
  addEventListener(_type:string,_listener:EventListener):void { return unavailable(); }
  removeEventListener(_type:string,_listener:EventListener):void { return unavailable(); }
 };
}
