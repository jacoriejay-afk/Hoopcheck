// REVIEW ONLY. No application or workflow imports this file.
// Runs only after separate exact synthetic cleanup approval and source absence
// proof. It cannot delete a user, create an account, or rotate project keys.
import {randomBytes} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from "./comment-media-v9-jwks";
import {keyContract} from "../../ops/account-export-v5-qualification/admission.mjs";
import {assuranceForVerifiedUser} from "../auth/mfa-core";
const ORIGIN="https://oibsppyngtbfaitlxlvl.supabase.co";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type Actor=Readonly<{id:string;session:string;token:string}>;
type Scope=Readonly<{permit:string;run:string;revision:string;catalogSha:string;owner:Actor;observer:Actor}>;
export async function lockExactV9SyntheticActors(s:Scope,signal:AbortSignal){
 const e=process.env;
 if(e.HOOPCHECK_ACCOUNT_EXPORT_V9_CLEANUP!=="true"||e.GITHUB_ACTIONS!=="true"||e.GITHUB_REPOSITORY_ID!=="1398296057"||e.GITHUB_ACTOR_ID!=="336123767"||
    e.GITHUB_EVENT_NAME!=="workflow_dispatch"||e.GITHUB_RUN_ATTEMPT!=="1"||e.GITHUB_REF!=="refs/heads/main"||
    e.GITHUB_RUN_ID!==s.run||e.GITHUB_SHA!==s.revision||e.NEXT_PUBLIC_SUPABASE_URL!==ORIGIN||
    e.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED==="true"||e.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED==="true"||
    !!e.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED||!!e.V5_QUALIFICATION_ENABLED||!!e.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED||
    ![s.permit,s.owner.id,s.owner.session,s.observer.id,s.observer.session].every(x=>uuid.test(x))||
    s.owner.id===s.observer.id||s.owner.session===s.observer.session||s.owner.token===s.observer.token||
    !/^[0-9a-f]{64}$/.test(s.catalogSha)||![s.owner.token,s.observer.token].every(x=>/^[A-Za-z0-9_.-]{1,8192}$/.test(x))||
    keyContract(e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,"service_role")!=="pass"||keyContract(e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,"anon")!=="pass")return "held" as const;
 const deadline=AbortSignal.any([signal,AbortSignal.timeout(40_000)]);
 const service=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY!,anon=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
 const actorIds=new Set([s.owner.id,s.observer.id]),tokens=new Set([s.owner.token,s.observer.token]);
 const request:typeof fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input),method=(init?.method??"GET").toUpperCase(),auth=new Headers(init?.headers).get("authorization");
  if(url.origin!==ORIGIN||url.username||url.password||url.hash||e.HOOPCHECK_ACCOUNT_EXPORT_V9_CLEANUP!=="true"||e.NEXT_PUBLIC_SUPABASE_URL!==ORIGIN)throw Error("Cleanup held");
  if(url.pathname==="/rest/v1/rpc/v9_qualification_cleanup_exact"){
    if(method!=="POST"||url.search||auth!=="Bearer "+service||typeof init?.body!=="string")throw Error("Cleanup held");
    const b=JSON.parse(init.body);if(b.p_permit!==s.permit||b.p_run!==s.run||b.p_revision!==s.revision||b.p_catalog_sha!==s.catalogSha||!["authorize-lockdown","prune-seal"].includes(b.p_action))throw Error("Cleanup held");
  }else if(url.pathname===V9_JWKS_PATH){
    if(!auth||!tokens.has(auth.slice(7))||!exactV9JwksRequest(url,method,new Headers(init?.headers),anon,auth.slice(7)))throw Error("Cleanup held");
  }else if(url.pathname==="/auth/v1/user"){
    if(method!=="GET"||url.search||!auth||!tokens.has(auth.slice(7)))throw Error("Cleanup held");
  }else if(url.pathname==="/auth/v1/logout"){
    if(method!=="POST"||url.search!=="?scope=global"||!auth||!tokens.has(auth.slice(7)))throw Error("Cleanup held");
  }else if(url.pathname.startsWith("/auth/v1/admin/users/")){
    const id=url.pathname.slice("/auth/v1/admin/users/".length);
    if(method!=="PUT"||url.search||!actorIds.has(id)||auth!=="Bearer "+service||typeof init?.body!=="string")throw Error("Cleanup held");
    const b=JSON.parse(init.body);if(Object.keys(b).sort().join(",")!=="ban_duration,password"||b.ban_duration!=="8760h"||typeof b.password!=="string"||b.password.length<40)throw Error("Cleanup held");
  }else throw Error("Cleanup held");
  const r=await fetch(input,{...init,redirect:"error",cache:"no-store",signal:init?.signal?AbortSignal.any([init.signal,deadline]):deadline});
  if(r.redirected||(r.url&&new URL(r.url).origin!==ORIGIN))throw Error("Cleanup held");return url.pathname===V9_JWKS_PATH?await checkV9JwksResponse(r):r;
 };
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:request}};
 const admin=createClient(ORIGIN,service,opts);
 const args={p_permit:s.permit,p_run:s.run,p_revision:s.revision,p_catalog_sha:s.catalogSha};
 const verify=async(a:Actor,email:string)=>{
  if(!pinnedV9ActorToken(a.token,a.id,a.session))return false;
  const c=createClient(ORIGIN,anon,{...opts,global:{fetch:request,headers:{Authorization:"Bearer "+a.token}}});
  const out=await c.auth.getUser(a.token),u=out.data.user;
  if(out.error||!u?.email_confirmed_at||u.id!==a.id||u.email!==email||u.is_anonymous||assuranceForVerifiedUser(a.token,u).required)return false;
  const kr=await c.auth.getClaims(a.token),jwt=kr.data?.claims;
  return !kr.error&&jwt?.sub===a.id&&jwt?.role==="authenticated"&&jwt?.session_id===a.session&&!("client_id" in jwt)&&!jwt.is_anonymous;
 };
 try{
  if(!await verify(s.owner,"export-v9-"+s.permit+"@example.invalid")||!await verify(s.observer,"export-v9-observer-"+s.permit+"@example.invalid"))return "held" as const;
  const ready=await admin.rpc("v9_qualification_cleanup_exact",{...args,p_action:"authorize-lockdown"}).abortSignal(deadline);
  if(ready.error||ready.data!=="lockdown-ready")return "held" as const;
  for(const actor of [s.owner,s.observer]){
   const logout=await admin.auth.admin.signOut(actor.token,"global");if(logout.error)return "held" as const;
   const changed=await admin.auth.admin.updateUserById(actor.id,{password:randomBytes(32).toString("base64url")+"!Aa1",ban_duration:"8760h"});
   if(changed.error||changed.data.user?.id!==actor.id)return "held" as const;
  }
  const terminal=await admin.rpc("v9_qualification_cleanup_exact",{...args,p_action:"prune-seal"}).abortSignal(deadline);
  if(terminal.error||!["sealed-attested","sealed-unqualified"].includes(terminal.data))return "actors-locked-natural-expiry-held" as const;
  return terminal.data as "sealed-attested"|"sealed-unqualified";
 }catch{return "held" as const;}
}
