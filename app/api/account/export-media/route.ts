import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {readBoundedExportJson} from "../../../../lib/server/account-export-input";
import {assuranceForVerifiedUser} from "../../../../lib/auth/mfa-core";
import {readApprovedOriginalMedia,readApprovedOriginalRange,readBoundedOriginalResponse,singleMediaLimit,strongMediaEtag} from "../../../../lib/server/account-export-media";
import {exportWorkerOrigin} from "../../../../lib/server/account-export-worker-guard.mjs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Vary":"Authorization"};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fail=(status:number)=>NextResponse.json({error:"Export media unavailable."},{status,headers});
export async function POST(request:Request){
 const enabled=()=>process.env.ACCOUNT_EXPORT_FULFILLMENT_ENABLED==="true"&&process.env.ACCOUNT_EXPORT_MEDIA_ENABLED==="true";
 if(!enabled())return fail(503);
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
 if(!token)return fail(401);
 if(new URL(request.url).search||!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return fail(400);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return fail(503);
 try{
  const deadline=AbortSignal.any([request.signal,AbortSignal.timeout(60000)]);
  let value:unknown;
  try{value=await readBoundedExportJson(request,deadline);}catch{return fail(400);}
  if(!enabled())return fail(503);
  if(!value||typeof value!=="object"||Array.isArray(value))return fail(400);
  const body=value as Record<string,unknown>;
  if(typeof body.job!=="string"||!uuid.test(body.job)||!["manifest","download","chunk"].includes(String(body.action)))return fail(400);
  if(body.action==="manifest"&&(Object.keys(body).some(k=>!["action","job","after"].includes(k))||(body.after!==undefined&&body.after!==null&&(typeof body.after!=="string"||!uuid.test(body.after)))))return fail(400);
  if(body.action==="download"&&(Object.keys(body).some(k=>!["action","job","item"].includes(k))||typeof body.item!=="string"||!uuid.test(body.item)))return fail(400);
  if(body.action==="chunk"&&(process.env.ACCOUNT_EXPORT_MEDIA_RANGE_ENABLED!=="true"||Object.keys(body).some(k=>!["action","job","item","offset","etag"].includes(k))||typeof body.item!=="string"||!uuid.test(body.item)||typeof body.offset!=="number"||!Number.isSafeInteger(body.offset)||body.offset<0||!(body.etag===null||strongMediaEtag(body.etag))))return fail(400);
  const scopedFetch:typeof fetch=(input,init)=>fetch(input,{...init,redirect:"error",signal:init?.signal?AbortSignal.any([init.signal,deadline]):deadline});
  const scoped=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token},fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}});
  const activeMode=()=>enabled()&&(body.action!=="chunk"||process.env.ACCOUNT_EXPORT_MEDIA_RANGE_ENABLED==="true");
  async function owner(){
   if(deadline.aborted||!activeMode())return null;
   const {data,error}=await scoped.auth.getUser(token);
   const user=data.user;
   if(deadline.aborted||!activeMode()||error||!user?.email_confirmed_at||user.is_anonymous||!uuid.test(user.id))return null;
   const claims=await scoped.auth.getClaims(token);
   const jwt=claims.data?.claims;
   if(claims.error||!jwt||jwt.sub!==user.id||jwt.role!=="authenticated"||"client_id" in jwt||(jwt.is_anonymous!==undefined&&jwt.is_anonymous!==false)||assuranceForVerifiedUser(token!,user).required)return null;
   const active=await scoped.rpc("confirm_active_account_session").abortSignal(deadline);
   return activeMode()&&!deadline.aborted&&!active.error&&active.data===true?user.id:null;
  }
  const uid=await owner();
  if(!uid)return fail(403);
  if(body.action==="manifest"){
   if(!activeMode())return fail(503);
   const result=await scoped.rpc("account_export_media_manifest",{p_job:body.job,p_after:body.after??null}).abortSignal(deadline);
   if(result.error||deadline.aborted)return fail(result.error?.code==="42501"?403:503);
   const d=result.data;
   if(!d||d.id!==body.job||d.complete!==false||!["pending_inventory","prepared"].includes(d.state)||!Array.isArray(d.items)||d.items.length>50||d.items.some((item:unknown)=>!item||typeof item!=="object"||!("id" in item)||typeof item.id!=="string"||!uuid.test(item.id)||!("bytes" in item)||typeof item.bytes!=="number"||!Number.isSafeInteger(item.bytes)||item.bytes<1||item.bytes>134217728))return fail(503);
   const items=d.items.map((item:{id:string;bytes:number})=>({id:item.id,bytes:item.bytes}));
   if(new Set(items.map((item:{id:string})=>item.id)).size!==items.length||!(d.next_after===null||d.next_after===items.at(-1)?.id&&items.length===50))return fail(503);
   const pending=d.pending_count??0,denied=d.denied_count??0;
   if(!Number.isSafeInteger(pending)||pending<0||!Number.isSafeInteger(denied)||denied<0)return fail(503);
   if(await owner()!==uid||deadline.aborted)return fail(403);
   return NextResponse.json({id:body.job,complete:false,state:d.state,items,next_after:d.next_after,pending_count:pending,denied_count:denied},{headers});
  }
  const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const source=exportWorkerOrigin(url,process.env.ACCOUNT_EXPORT_EXPECTED_PROJECT_REF);
  if(!serviceKey||!source)return fail(503);
  const admin=createClient(source,serviceKey,{global:{fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}});
  const read=(locator:{bucket:string;path:string},signal:AbortSignal,headers:Record<string,string>={})=>{
   if(!activeMode()||signal.aborted)throw Error("Media unavailable.");
   const target=new URL(source);
   target.pathname="/storage/v1/object/authenticated/"+encodeURIComponent(locator.bucket)+"/"+locator.path.split("/").map(encodeURIComponent).join("/");
   return scopedFetch(target.toString(),{headers:{Authorization:"Bearer "+serviceKey,apikey:serviceKey,"Accept-Encoding":"identity",...headers},signal,cache:"no-store"});
  };
  const id=body.item as string,job=body.job;
  const resolve=async()=>{
   if(!activeMode())throw Error("Media unavailable.");
   const result=await admin.rpc("resolve_account_export_media",{p_owner:uid,p_job:job,p_item:id}).abortSignal(deadline);
   if(result.error)throw Error("Media unavailable.");
   return result.data;
  };
  if(body.action==="chunk"){
   const part=await readApprovedOriginalRange(id,body.offset as number,body.etag as string|null,resolve,(locator,start,end,etag,signal)=>
    read(locator,signal,{Range:`bytes=${start}-${end}`,...(etag?{"If-Match":etag}:{})}),async()=>await owner()===uid,deadline);
   if(deadline.aborted||!activeMode())return fail(403);
   return new Response(part.buffer.buffer as ArrayBuffer,{status:206,headers:{...headers,"Content-Type":"application/octet-stream","Content-Length":String(part.buffer.byteLength),"Content-Range":`bytes ${part.start}-${part.end}/${part.total}`,ETag:part.etag}});
  }
  const bytes=await readApprovedOriginalMedia(id,resolve,async(locator,signal)=>{
   if(locator.bytes>singleMediaLimit)throw Error("Media unavailable; bounded range delivery required.");
   return readBoundedOriginalResponse(await read(locator,signal),locator.bytes,signal);
  },async()=>await owner()===uid,deadline);
  if(deadline.aborted||!activeMode())return fail(403);
  return new Response(bytes,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="hoopcheck-original-'+id+'.bin"',"Content-Length":String(bytes.size)}});
 }catch{return fail(503);}
}
