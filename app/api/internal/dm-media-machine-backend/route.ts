import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {backendCertifiedDmConfiguration,handleBackendCertifiedDmBroker} from "../../../../lib/server/dm-machine-backend-certified-broker.mjs";
import {createDmMachineBackendVersionReader} from "../../../../lib/server/dm-machine-backend-version-reader.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=30;

type ReaderScope={capability_id:string;attachment_id:string;scan_id:string};
type ClaimScope={permit_id:string;attachment_id:string;scan_id:string;path:string;version:string;expires:number};
type CompleteScope={permit_id:string;fence:string;epoch:string;sha256:string;size:number};
type Rpc=(name:string,args:Record<string,string|number>)=>Promise<unknown>;
export async function POST(request:NextRequest){
 const cfg=backendCertifiedDmConfiguration(process.env);
 if(!cfg)return NextResponse.json({state:"disabled"},{status:404,headers:{"Cache-Control":"no-store"}});
 const result=await handleBackendCertifiedDmBroker(request,process.env,(origin:string,key:string)=>createClient(origin,key,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.any([AbortSignal.timeout(5000),...(init?.signal?[init.signal]:[])])})}
 }),async(scope:ClaimScope,rpc:Rpc)=>{
  const read=createDmMachineBackendVersionReader({enabled:true,projectOrigin:cfg.origin,
   beginExact:(x:ReaderScope)=>rpc("hoop_dm_backend_read_begin",{p_permit_id:x.capability_id,p_attachment_id:x.attachment_id,p_scan_id:x.scan_id}),
   completeExact:(x:CompleteScope)=>x.sha256===cfg.fixtureSha?rpc("hoop_dm_backend_read_complete",{p_read_permit:x.permit_id,p_fence:x.fence,p_epoch:x.epoch,p_sha256:x.sha256,p_size:x.size}):Promise.resolve(null),
   retireExact:(x:ReaderScope)=>rpc("hoop_dm_backend_read_retire",{p_permit_id:x.capability_id,p_attachment_id:x.attachment_id,p_scan_id:x.scan_id}),
   fetchStorage:(url:string,init:RequestInit)=>{
    const target=new URL(url);
    const encoded=scope.path.split("/").map(encodeURIComponent).join("/");
    const exactUrls=["/storage/v1/object/info/authenticated/hoop-dm-media/","/storage/v1/object/authenticated/hoop-dm-media/"].map(prefix=>{
     const u=new URL(prefix+encoded,cfg.origin);u.searchParams.set("versionId",scope.version);return u.toString();
    });
    if(!Number.isSafeInteger(scope.expires)||Date.now()>=scope.expires||!exactUrls.includes(target.toString())||target.origin!==cfg.origin||target.username||target.password||target.hash||init?.method!=="GET")throw Error("held");
    const headers=new Headers(init.headers);headers.set("apikey",cfg.serviceKey);headers.set("Authorization","Bearer "+cfg.serviceKey);
    return fetch(target,{...init,redirect:"error",cache:"no-store",headers,signal:AbortSignal.any([AbortSignal.timeout(Math.max(1,Math.min(20000,scope.expires-Date.now()))),...(init.signal?[init.signal]:[])])});
   }
  });
  return read?await read({capability_id:scope.permit_id,attachment_id:scope.attachment_id,scan_id:scope.scan_id}):null;
 });
 return NextResponse.json(result.state,{status:result.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
