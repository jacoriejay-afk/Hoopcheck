import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {ACCOUNT_EXPORT_SCOPE_HEADER,COMMENT_MEDIA_EXPORT_SCOPE,PRIVATE_CHAT_EXPORT_SCOPE,validateExportResponse,type ExportAction} from "../../../../apps/mobile/src/native/accountExport";
import {readBoundedExportJson} from "../../../../lib/server/account-export-input";
import { assuranceForVerifiedUser } from "../../../../lib/auth/mfa-core";

export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Vary":"Authorization, "+ACCOUNT_EXPORT_SCOPE_HEADER};
const fail=(status:number)=>NextResponse.json({error:"Account export is unavailable."},{status,headers});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function POST(request:Request){
 const enabled=()=>process.env.ACCOUNT_EXPORT_FULFILLMENT_ENABLED==="true";
 if(process.env.ACCOUNT_EXPORT_FULFILLMENT_ENABLED!=="true")return fail(503);
 if(new URL(request.url).search||!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return fail(400);
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return fail(503);
 try{
  const deadline=AbortSignal.any([request.signal,AbortSignal.timeout(20000)]);
  let input:unknown;
  try{input=await readBoundedExportJson(request,deadline);}catch{return fail(400);}
  if(!enabled())return fail(503);
  if(!input||typeof input!=="object"||Array.isArray(input))return fail(400);
  const body=input as Record<string,unknown>;
  if(Object.keys(body).some(k=>!["action","job","after"].includes(k))||typeof body.action!=="string"||!["request","status","cancel","download"].includes(body.action)||typeof body.job!=="string"||!uuid.test(body.job))return fail(400);
  const after=body.after??0;
  if(typeof after!=="number"||!Number.isSafeInteger(after)||after<0||(body.action!=="download"&&after!==0))return fail(400);
  const scopedFetch:typeof fetch=(input,init)=>fetch(input,{...init,redirect:"error",signal:init?.signal?AbortSignal.any([init.signal,deadline]):deadline});
  const scoped=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token},fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}});
  async function verify(){
   if(deadline.aborted||!enabled())return null;
   const {data,error}=await scoped.auth.getUser(token);
   const user=data.user;
   if(deadline.aborted||!enabled()||error||!user?.email_confirmed_at||user.is_anonymous||!uuid.test(user.id))return null;
   const claims=await scoped.auth.getClaims(token);
   const jwt=claims.data?.claims;
   if(claims.error||!jwt||jwt.sub!==user.id||jwt.role!=="authenticated"||"client_id" in jwt||(jwt.is_anonymous!==undefined&&jwt.is_anonymous!==false)||assuranceForVerifiedUser(token!,user).required)return null;
   const active=await scoped.rpc("confirm_active_account_session").abortSignal(deadline);
   return enabled()&&!deadline.aborted&&!active.error&&active.data===true?user.id:null;
  }
  const owner=await verify();
  if(!owner)return fail(403);
  if(!enabled())return fail(503);
  // Keep all installed app and old browser clients on their original job
  // route. The separately gated wrapper only accepts v9-capable clients;
  // never convert an unconfirmed v9 attempt into a second legacy request.
  const v9Allowed=process.env.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED==="true"&&
   request.headers.get(ACCOUNT_EXPORT_SCOPE_HEADER)===COMMENT_MEDIA_EXPORT_SCOPE;
  const v10Requested=request.headers.get(ACCOUNT_EXPORT_SCOPE_HEADER)===PRIVATE_CHAT_EXPORT_SCOPE;
  const v10Allowed=v10Requested&&process.env.ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED==="true";
  // A requested V10 export must never be silently fulfilled as a legacy export.
  // The separately reviewed database wrapper and worker must be ready before
  // this switch is enabled.
  if(v10Requested&&!v10Allowed)return fail(503);
  const inputArgs={p_action:body.action,p_job:body.job,p_after:after};
  const result= v10Allowed
   ? await scoped.rpc("account_export_job_v10",{...inputArgs,p_supported_scope:PRIVATE_CHAT_EXPORT_SCOPE}).abortSignal(deadline)
   : v9Allowed
    ? await scoped.rpc("account_export_job_v9",{...inputArgs,p_supported_scope:COMMENT_MEDIA_EXPORT_SCOPE}).abortSignal(deadline)
    : await scoped.rpc("account_export_job",inputArgs).abortSignal(deadline);
  if(result.error||deadline.aborted)return fail(result.error?.code==="42501"?403:503);
  const parsed=validateExportResponse(result.data,body.action as ExportAction,body.job,after,Date.now(),v9Allowed,v10Allowed);
  const data=parsed.value;
  if(await verify()!==owner||deadline.aborted||(v9Allowed&&process.env.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED!=="true")||
   (v10Allowed&&process.env.ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED!=="true"))return fail(403);
  if(parsed.kind==="page"&&Date.parse(parsed.value.expires_at)<=Date.now())return fail(403);
  if(!enabled())return fail(503);
  return NextResponse.json(data,{headers});
 }catch{return fail(503);}
}
