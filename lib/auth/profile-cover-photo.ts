import type { SupabaseClient } from "@supabase/supabase-js";

export const coverBucket="profile-private-covers";
export const coverLimit=750000;
let readSequence=0;
type CoverRequest=(url:string,init:{method:string;headers:Record<string,string>;cache:"no-store";redirect:"error";signal:AbortSignal;body?:FormData|string})=>Promise<Pick<Response,"ok"|"status"|"url"|"redirected"|"headers"|"arrayBuffer">>;
export async function ownCoverPhoto(client:SupabaseClient,owner:string,origin:string,key:string,operation:"read"|"save"|"remove",photo?:Blob,request:CoverRequest=fetch):Promise<string|null>{
  const project=new URL(origin);
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner)||project.protocol!=="https:"||project.username||project.password||project.pathname!=="/"||project.search||project.hash||!key)throw Error("Cover photo unavailable.");
  if(operation==="save"&&(!photo||photo.type!=="image/jpeg"||photo.size<1||photo.size>coverLimit))throw Error("Choose a JPEG photo up to 750 KB.");
  const before=await client.auth.getSession(),session=before.data.session;
  if(before.error||session?.user.id!==owner)throw Error("Your account changed. Sign in again.");
  const verified=await client.auth.getUser(session.access_token);
  if(verified.error||verified.data.user?.id!==owner)throw Error("Your account could not be verified.");
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  const headers={Authorization:"Bearer "+session.access_token,apikey:key,"Cache-Control":"no-store"};
  const path=owner+"/cover.jpg";
  const base=project.origin+"/storage/v1/object/";
  const get=base+"authenticated/"+coverBucket+"/"+path;
  async function call(target:string,method:string,body?:FormData|string,extra:Record<string,string>={}){
    const response=await request(target,{method,headers:{...headers,...extra},body,cache:"no-store",redirect:"error",signal:controller.signal});
    if(controller.signal.aborted||response.redirected||(response.url&&response.url!==target))throw Error("Cover photo request could not be confirmed.");
    return response;
  }
  async function read(expected?:Uint8Array){
    // Authenticated Storage can still revalidate a cached version of this
    // stable key after an upsert. Distinct, non-secret revisions prevent stale
    // reads on refresh and after replacement/deletion.
    const revision=Date.now().toString(36)+"-"+(++readSequence).toString(36)+"-"+Math.random().toString(36).slice(2);
    const response=await call(get+"?v="+revision,"GET");
    if(response.status===404)return null;
    const mime=response.headers.get("content-type")?.split(";")[0],length=response.headers.get("content-length"),size=Number(length);
    // Storage can wrap an S3 NoSuchKey as HTTP 400. Only its exact response
    // shape is absence; an auth, permission, or generic gateway error is not.
    if(response.status===400&&mime==="application/json"&&(length===null||(Number.isSafeInteger(size)&&size>0&&size<=1024))){
      const missing=new Uint8Array(await response.arrayBuffer());
      if(missing.length<=1024){
        try{
          const error=JSON.parse(String.fromCharCode(...missing));
          if(error?.statusCode==="404"&&error.error==="not_found"&&error.code==="NoSuchKey")return null;
        }catch{/* Malformed provider errors are not proof of removal. */}
      }
      throw Error("Cover photo could not be loaded.");
    }
    if(!response.ok||mime!=="image/jpeg"||!Number.isSafeInteger(size)||size<4||size>coverLimit)throw Error("Cover photo could not be loaded.");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length!==size||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw Error("Cover photo could not be verified.");
    if(expected&&(expected.length!==bytes.length||!expected.every((byte,i)=>byte===bytes[i])))throw Error("Cover photo change could not be confirmed.");
    let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return "data:image/jpeg;base64,"+btoa(binary);
  }
  try{
    let expected:Uint8Array|undefined;
    if(operation==="save"&&photo){
      expected=new Uint8Array(await photo.arrayBuffer());
      if(expected.length!==photo.size||controller.signal.aborted)throw Error("Cover photo change could not be confirmed.");
      const form=new FormData();form.append("cacheControl","0");form.append("",photo,"cover.jpg");
      const result=await call(base+coverBucket+"/"+path,"POST",form,{"x-upsert":"true"});
      if(!result.ok)throw Error("Cover photo upload failed.");
    }else if(operation==="remove"){
      const result=await call(base+coverBucket,"DELETE",JSON.stringify({prefixes:[path]}),{"Content-Type":"application/json"});
      if(!result.ok)throw Error("Cover photo removal could not be confirmed.");
    }
    const value=await read(expected);
    if((operation==="save"&&!value)||(operation==="remove"&&value))throw Error("Cover photo change could not be confirmed.");
    const after=await client.auth.getSession();
    if(controller.signal.aborted||after.error||after.data.session?.user.id!==owner)throw Error("Your account changed.");
    return value;
  }finally{clearTimeout(timer);}
}
