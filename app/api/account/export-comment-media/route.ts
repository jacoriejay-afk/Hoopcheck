import {createClient} from "@supabase/supabase-js";
import {ACCOUNT_EXPORT_SCOPE_HEADER,COMMENT_MEDIA_EXPORT_SCOPE} from "../../../../apps/mobile/src/native/accountExport";
import {assuranceForVerifiedUser} from "../../../../lib/auth/mfa-core";
import {readBoundedExportJson} from "../../../../lib/server/account-export-input";
import {exportWorkerOrigin} from "../../../../lib/server/account-export-worker-guard.mjs";
import {readInlineCommentExportReview} from "../../../../lib/server/comment-media-inline-export-review";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Vary":"Authorization, "+ACCOUNT_EXPORT_SCOPE_HEADER};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const mime={"image/jpeg":"jpg","image/png":"png","image/gif":"gif"} as const;
const fail=(status:number)=>Response.json({error:"Export media unavailable."},{status,headers});
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);

function manifest(value:unknown,job:string,after:string|null){
 if(!record(value)||value.version!=="inline-comment-media-v1"||value.job_id!==job||value.complete!==false
 ||!Array.isArray(value.items)||value.items.length>50)throw Error("Export media unavailable.");
 let last=after;
 const items=value.items.map((row:unknown)=>{
  if(!record(row)||typeof row.id!=="string"||!uuid.test(row.id)||(last!==null&&row.id<=last)
   ||typeof row.media_type!=="string"||!Object.hasOwn(mime,row.media_type)
   ||typeof row.bytes!=="number"||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>2097152)throw Error("Export media unavailable.");
  last=row.id;
  return {id:row.id,media_type:row.media_type,bytes:row.bytes};
 });
 if(value.next_after!==null&&(typeof value.next_after!=="string"||value.next_after!==last||items.length!==50))throw Error("Export media unavailable.");
 return {version:"inline-comment-media-v1",job_id:job,complete:false,items,next_after:value.next_after};
}

export async function POST(request:Request){
 const enabled=()=>process.env.ACCOUNT_EXPORT_FULFILLMENT_ENABLED==="true"&&process.env.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED==="true";
 if(!enabled())return fail(503);
 if(request.headers.get(ACCOUNT_EXPORT_SCOPE_HEADER)!==COMMENT_MEDIA_EXPORT_SCOPE)return fail(403);
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
 if(!token)return fail(401);
 if(new URL(request.url).search||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return fail(400);
 const projectRef=process.env.ACCOUNT_EXPORT_EXPECTED_PROJECT_REF;
 const source=exportWorkerOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL,projectRef),key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!source||!key)return fail(503);
 try{
  const deadline=AbortSignal.any([request.signal,AbortSignal.timeout(30000)]);
  let value:unknown;
  try{value=await readBoundedExportJson(request,deadline);}catch{return fail(400);}
  if(!record(value)||typeof value.job!=="string"||!uuid.test(value.job))return fail(400);
  const body=value,job=value.job;
  if(body.action!=="manifest"&&body.action!=="download")return fail(400);
  if(body.action==="manifest"&&(Object.keys(body).some(k=>!["action","job","after"].includes(k))
   ||(body.after!==undefined&&body.after!==null&&(typeof body.after!=="string"||!uuid.test(body.after)))))return fail(400);
  if(body.action==="download"&&(Object.keys(body).some(k=>!["action","job","item"].includes(k))
   ||typeof body.item!=="string"||!uuid.test(body.item)))return fail(400);

  const scopedFetch:typeof fetch=(input,init)=>{
   const target=new URL(input instanceof Request?input.url:input);
   if(target.origin!==source||target.username||target.password||target.hash||!enabled()||
      process.env.ACCOUNT_EXPORT_EXPECTED_PROJECT_REF!==projectRef||
      exportWorkerOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL,projectRef)!==source||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!==key)throw Error("Export project unavailable.");
   return fetch(input,{...init,redirect:"error",cache:"no-store",signal:init?.signal?AbortSignal.any([init.signal,deadline]):deadline});
  };
  const scoped=createClient(source,key,{global:{headers:{Authorization:"Bearer "+token},fetch:scopedFetch},
   auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  async function owner(){
   if(deadline.aborted||!enabled())return null;
   const {data,error}=await scoped.auth.getUser(token);
   const user=data.user;
   if(deadline.aborted||!enabled()||error||!user?.email_confirmed_at||user.is_anonymous||!uuid.test(user.id))return null;
   const claims=await scoped.auth.getClaims(token);
   const jwt=claims.data?.claims;
   if(claims.error||!jwt||jwt.sub!==user.id||jwt.role!=="authenticated"||"client_id" in jwt
    ||(jwt.is_anonymous!==undefined&&jwt.is_anonymous!==false))return null;
   const assurance=assuranceForVerifiedUser(token!,user);
   if(assurance.required||assurance.expiresAt<=Date.now())return null;
   const active=await scoped.rpc("confirm_active_account_session").abortSignal(deadline);
   return enabled()&&!deadline.aborted&&!active.error&&active.data===true?user.id:null;
  }
  const uid=await owner();
  if(!uid)return fail(403);
  if(body.action==="manifest"){
   const after=typeof body.after==="string"?body.after:null;
   const result=await scoped.rpc("account_export_inline_comment_manifest",{p_job:job,p_after:after}).abortSignal(deadline);
   if(result.error||deadline.aborted)return fail(result.error?.code==="42501"?403:503);
   const data=manifest(result.data,job,after);
   if(await owner()!==uid||deadline.aborted||!enabled())return fail(403);
   return Response.json(data,{headers});
  }
  const item=body.item as string;
  let denied=false;
  try{
   const out=await readInlineCommentExportReview({ownerId:uid,jobId:job,itemId:item},async()=>{
    const result=await scoped.rpc("account_export_inline_comment_download",{p_job:job,p_item:item}).abortSignal(deadline);
    if(result.error){denied=result.error.code==="42501";throw Error("Export media unavailable.");}
    return result.data;
   },async()=>{const matches=await owner()===uid;if(!matches)denied=true;return matches;},deadline);
   if(deadline.aborted||!enabled())return fail(403);
   const extension=mime[out.mediaType as keyof typeof mime];
   return new Response(new Uint8Array(out.bytes),{headers:{...headers,"Content-Type":out.mediaType,
    "Content-Disposition":'attachment; filename="hoopcheck-comment-'+item+"."+extension+'"',
    "Content-Length":String(out.bytes.byteLength)}});
  }catch{return fail(denied?403:503);}
 }catch{return fail(503);}
}
