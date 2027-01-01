import {createHash} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {exportWorkerOrigin} from "../../../../lib/server/account-export-worker-guard.mjs";
import {readBoundedOriginalResponse,singleMediaLimit} from "../../../../lib/server/account-export-media";
import {privateGroupMediaId,readPrivateGroupMedia,validPrivateGroupMediaMagic} from "../../../../lib/server/private-group-media";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Authorization","X-Content-Type-Options":"nosniff"};
const fail=(status:number)=>Response.json({error:"Private group media unavailable."},{status,headers});
const enabled=()=>process.env.HOOPCHAT_PRIVATE_GROUP_MEDIA_ENABLED==="true";

export async function GET(request:Request){
 if(!enabled())return fail(404);
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
 if(!token)return fail(401);
 const params=new URL(request.url).searchParams;
 const group=params.get("group"),id=params.get("id");
 if(!group||!id||!privateGroupMediaId.test(group)||!privateGroupMediaId.test(id)||[...params].length!==2)return fail(400);
 const url=exportWorkerOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.HOOPCHAT_GROUP_MEDIA_EXPECTED_PROJECT_REF);
 const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 const signal=AbortSignal.any([request.signal,AbortSignal.timeout(20000)]);
 const scopedFetch:typeof fetch=(input,init)=>fetch(input,{...init,redirect:"error",signal:init?.signal?AbortSignal.any([init.signal,signal]):signal});
 try{
  const scoped=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token},fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}});
  const auth=await scoped.auth.getUser(token);
  if(auth.error||!auth.data.user?.email_confirmed_at||auth.data.user.is_anonymous||signal.aborted)return fail(403);
  const resolve=async()=>{
   if(!enabled()||signal.aborted)return null;
   const r=await scoped.rpc("hoopchat_resolve_private_group_media",{p_group:group,p_media:id}).abortSignal(signal);
   return r.error?null:r.data;
  };
  const media=await readPrivateGroupMedia(id,signal,resolve,(path,fetchSignal)=>{
   const destination=new URL(url);
   destination.pathname="/storage/v1/object/authenticated/hoopchat-group-private/"+path.split("/").map(encodeURIComponent).join("/");
   return scopedFetch(destination,{signal:fetchSignal,headers:{Authorization:"Bearer "+service,apikey:service,"Accept-Encoding":"identity"},cache:"no-store"});
  },enabled);
  return new Response(media.file,{headers:{...headers,"Content-Type":media.mime,"Content-Disposition":'attachment; filename="'+media.name+'"',"Content-Length":String(media.file.size),"Content-Security-Policy":"sandbox"}});
 }catch{return fail(404);}
}

// Attach media to a message authored by the verified caller. Verify file
// identity without sending private content to a classifier.
export async function POST(request:Request){
 if(!enabled())return fail(404);
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
 if(!token)return fail(401);
 const params=new URL(request.url).searchParams;
 const group=params.get("group"),message=params.get("message"),id=params.get("id");
 const mime=request.headers.get("content-type");
 const suffix=mime==="image/jpeg"?"jpg":mime==="audio/mp4"?"m4a":mime==="application/pdf"?"pdf":null;
 const length=request.headers.get("x-hoopcheck-media-bytes");
 if(!group||!message||!id||![group,message,id].every(x=>privateGroupMediaId.test(x))||
  [...params].length!==3||!suffix||!mime||!length||!/^[1-9][0-9]{0,6}$/.test(length)||Number(length)>singleMediaLimit||!request.body)return fail(400);
 const url=exportWorkerOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.HOOPCHAT_GROUP_MEDIA_EXPECTED_PROJECT_REF);
 const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 const signal=AbortSignal.any([request.signal,AbortSignal.timeout(20000)]);
 const scopedFetch:typeof fetch=(input,init)=>fetch(input,{...init,redirect:"error",signal:init?.signal?AbortSignal.any([init.signal,signal]):signal});
 try{
  const scoped=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token},fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}});
  const auth=await scoped.auth.getUser(token);
  const owner=auth.data.user?.id;
  if(auth.error||!owner||!privateGroupMediaId.test(owner)||!auth.data.user?.email_confirmed_at||auth.data.user.is_anonymous||signal.aborted)return fail(403);
  const file=await readBoundedOriginalResponse(new Response(request.body,{headers:{"Content-Length":length}}),Number(length),signal);
  const data=new Uint8Array(await file.arrayBuffer());
  if(!validPrivateGroupMediaMagic(data,mime)||signal.aborted||!enabled())return fail(400);
  const expected=owner+"/"+id+"."+suffix;
  const reserve=async()=>{
   if(!enabled()||signal.aborted)return false;
   const r=await scoped.rpc("hoopchat_reserve_private_group_media",
    {p_group:group,p_message:message,p_media:id,p_mime:mime,p_bytes:Number(length)}).abortSignal(signal);
   return !r.error&&r.data?.id===id&&r.data?.path===expected;
  };
  if(!await reserve()||signal.aborted||!enabled())return fail(403);
  const target=new URL(url);
  const storagePath="/hoopchat-group-private/"+expected.split("/").map(encodeURIComponent).join("/");
  target.pathname="/storage/v1/object"+storagePath;
  const stored=await scopedFetch(target,{method:"POST",headers:{Authorization:"Bearer "+token,apikey:key,"Content-Type":mime,"x-upsert":"false"},body:file,cache:"no-store"});
  const mayAlreadyExist=stored.status===409||stored.status===400;
  await stored.body?.cancel().catch(()=>{});
  if(!stored.ok&&!mayAlreadyExist)return fail(503);
  if(signal.aborted||!enabled())return fail(503);
  const identity=await createClient(url,service,{global:{fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}})
   .rpc("hoopchat_private_group_media_object",{p_media:id}).abortSignal(signal);
  if(identity.error||!identity.data?.id||typeof identity.data.version!=="string")return fail(409);
  target.pathname="/storage/v1/object/authenticated"+storagePath;
  const copy=await scopedFetch(target,{headers:{Authorization:"Bearer "+service,apikey:service,"Accept-Encoding":"identity"},cache:"no-store"});
  const readback=await readBoundedOriginalResponse(copy,Number(length),signal);
  const verified=new Uint8Array(await readback.arrayBuffer());
  if(verified.some((byte,index)=>byte!==data[index])||!await reserve()||signal.aborted||!enabled())return fail(409);
  const digest=createHash("sha256").update(verified).digest("hex");
  const finalized=await createClient(url,service,{global:{fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false}})
   .rpc("hoopchat_finalize_private_group_media",{p_media:id,p_object:identity.data.id,p_version:identity.data.version,p_digest:digest}).abortSignal(signal);
  if(finalized.error||finalized.data!==true)return fail(409);
  // Older installed clients recognize only the historical receipt value.
  // The media is already verified and finalized in either response.
  const receipt=request.headers.get("x-hoopcheck-media-receipt")==="available-v1"?"available":"pending_review";
  return Response.json({id,message,group,state:receipt},{status:201,headers});
 }catch{return fail(503);}
}
