import {pathToFileURL} from "node:url";
// Preflight checks credentials and metadata only. It never claims a Reel,
// uploads media, consumes the processing allowance, or enables publication.
// Processing modes are refused outright (see scan): production processing
// runs only through scripts/run-production-reel-worker.mjs, whose gate set
// includes the budget approval, the application-level monthly spend cap
// and the pilot fence that this script cannot enforce.
import {run} from "./run-reviewed-reel-worker.mjs";
import {setTimeout as wait} from "node:timers/promises";
import {boundedJson} from "../lib/hoopreels/mux-ingest.mjs";
export const productionOrigin="https://ucbdceaieyenljcwlhnj.supabase.co";
const muxIdentityUrl="https://api.mux.com/system/v1/whoami";
const expectedMuxId="82rt25",expectedMuxName="Production";
const configured=value=>typeof value==="string"&&value.length>0&&value.length<16384&&!/\s/.test(value);
const label=value=>typeof value==="string"&&value.trim()===value&&value.length>0&&value.length<160;
const missing=value=>value==null||value==="";
const statusDenied=value=>[401,403,"401","403"].includes(value);
const supabaseDenied=(error,status)=>
 statusDenied(status)||statusDenied(error?.status)||statusDenied(error?.statusCode)||
 ["42501","PGRST301","PGRST302","PGRST303"].includes(error?.code);

// Only errors created here may select a diagnostic. Never log a provider's
// message, body, identifiers, stack, URL, or even a provider-supplied code.
const diagnostics=new WeakMap();
function hold(code){
 const error=new Error(code);
 diagnostics.set(error,code);
 throw error;
}
export const pilotFailureCode=error=>diagnostics.get(error)??"PILOT_OPERATION_HELD";

export async function preflight({env=process.env,request=fetch,clientFactory,parse=boundedJson}={}){
 if(env.HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED!=="true"||env.NEXT_PUBLIC_SUPABASE_URL!==productionOrigin)
  hold("PREFLIGHT_ENV_INVALID");
 const key=env.SUPABASE_SERVICE_ROLE_KEY,muxId=env.MUX_TOKEN_ID,muxSecret=env.MUX_TOKEN_SECRET;
 const environmentId=env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID,environmentName=env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME;
 if(!configured(environmentId)||!label(environmentName))hold("PREFLIGHT_ENV_INVALID");
 if(environmentId!==expectedMuxId||environmentName!==expectedMuxName)hold("MUX_ENVIRONMENT_MISMATCH");
 if([key,muxId,muxSecret].some(missing))hold("PRODUCTION_SECRET_MISSING");
 if(![key,muxId,muxSecret].every(configured))hold("PRODUCTION_SECRET_INVALID");

 let identity;
 try{
  identity=await request(muxIdentityUrl,{
   method:"GET",headers:{Authorization:"Basic "+Buffer.from(muxId+":"+muxSecret).toString("base64"),Accept:"application/json"},
   redirect:"error",signal:AbortSignal.timeout(10000)
  });
 }catch{hold("MUX_IDENTITY_UNVERIFIED");}
 if(identity?.redirected||(identity?.url&&identity.url!==muxIdentityUrl))hold("MUX_IDENTITY_UNVERIFIED");
 if(statusDenied(identity?.status))hold("MUX_AUTH_FAILED");
 if(!identity?.ok)hold("MUX_IDENTITY_UNVERIFIED");
 let data;
 try{({data}=await parse(identity));}
 catch{hold("MUX_IDENTITY_UNVERIFIED");}
 if(!data||typeof data!=="object"||Array.isArray(data))hold("MUX_IDENTITY_UNVERIFIED");
 if(data.organization_name!=="HoopCheck"||data.environment_id!==environmentId||
    data.environment_name!==environmentName||data.environment_type!=="production")
  hold("MUX_ENVIRONMENT_MISMATCH");
 if(!Array.isArray(data.permissions)||!data.permissions.includes("video:read")||!data.permissions.includes("video:write"))
  hold("MUX_VIDEO_PERMISSIONS_INVALID");
 if(!["robots:read","robots:write"].every(permission=>data.permissions.includes(permission)))
  hold("MUX_ROBOTS_PERMISSIONS_INVALID");

 const create=clientFactory??(await import("@supabase/supabase-js")).createClient;
 const client=create(productionOrigin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 let bucket;
 try{bucket=await client.storage.getBucket("hoopfeed-private-videos");}
 catch(error){hold(supabaseDenied(error)?"SUPABASE_SERVICE_ROLE_AUTH_FAILED":"PRIVATE_VIDEO_BUCKET_UNVERIFIED");}
 if(supabaseDenied(bucket?.error,bucket?.status))hold("SUPABASE_SERVICE_ROLE_AUTH_FAILED");
 if(!bucket||bucket.error||bucket.data?.public!==false)hold("PRIVATE_VIDEO_BUCKET_UNVERIFIED");

 // Existing read-only, service-role-only contract: a pilot preflight expects
 // an empty durable catalog. Do not emit any records or their identifiers.
 let catalog;
 try{catalog=await client.rpc("read_durable_reel_catalog");}
 catch(error){hold(supabaseDenied(error)?"SUPABASE_SERVICE_ROLE_AUTH_FAILED":"DURABLE_REEL_CATALOG_UNVERIFIED");}
 if(supabaseDenied(catalog?.error,catalog?.status))hold("SUPABASE_SERVICE_ROLE_AUTH_FAILED");
 if(!catalog||catalog.error||!Array.isArray(catalog.data)||catalog.data.length!==0)
  hold("DURABLE_REEL_CATALOG_UNVERIFIED");
 return "preflight_ok_no_media_processed";
}

export async function scan(env,verify=preflight,worker=run,pause=wait){
 if(env.GITHUB_REF!=="refs/heads/main")hold("PREFLIGHT_ENV_INVALID");
 if(!configured(env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID)||!label(env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME))
  hold("PREFLIGHT_ENV_INVALID");
 if(env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID!==expectedMuxId||env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME!==expectedMuxName)
  hold("MUX_ENVIRONMENT_MISMATCH");
 await verify({env});
 if(env.MODE==="check")return "preflight_ok";
 // Fail closed: this preflight script must never process production media.
 // It historically drove the generic reviewed runner (run-reviewed-reel-
 // worker.mjs) against the production origin gated only by preflight plus
 // HOOPREELS_PILOT_PROCESSING_APPROVED — with no budget-approval gate, no
 // application-level monthly spend cap and no pilot fence. The generic
 // runner's contract cannot reuse the production worker's gate module
 // (production-reviewed-worker.mjs enforces a different, production-pinned
 // configuration surface and spend-ledger contract), so processing modes
 // are refused here outright. Production processing runs only through the
 // production worker: scripts/run-production-reel-worker.mjs.
 hold("PILOT_PROCESSING_REDIRECTED_TO_PRODUCTION_WORKER");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log(await scan(process.env));}
 catch(error){
  console.error("Pilot held ["+pilotFailureCode(error)+"]. Inspect durable state before continuing. Do not repeat upload.");
  process.exitCode=2;
 }
}
