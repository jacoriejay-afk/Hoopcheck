import {pathToFileURL} from "node:url";
// This is a read-only credential and private-bucket preflight. It cannot claim
// a Reel, upload media, consume the database budget, or enable publication.
import {run} from "./run-reviewed-reel-worker.mjs";
import {setTimeout as wait} from "node:timers/promises";
import {boundedJson} from "../lib/hoopreels/mux-ingest.mjs";
export const productionOrigin="https://ucbdceaieyenljcwlhnj.supabase.co";
const configured=(value)=>typeof value==="string"&&value.length>0&&value.length<16384&&!/\s/.test(value);
const label=(value)=>typeof value==="string"&&value.trim()===value&&value.length>0&&value.length<160;
export async function preflight({env=process.env,request=fetch,clientFactory,parse=boundedJson}={}){
 if(env.HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED!=="true"||env.NEXT_PUBLIC_SUPABASE_URL!==productionOrigin)
  throw Error("Production Reel preflight not authorized");
 const key=env.SUPABASE_SERVICE_ROLE_KEY,muxId=env.MUX_TOKEN_ID,muxSecret=env.MUX_TOKEN_SECRET;
 const environmentId=env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID,environmentName=env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME;
 if(![key,muxId,muxSecret,environmentId].every(configured)||!label(environmentName)||environmentName==="HoopCheck Test")
  throw Error("Production Reel credentials not configured");
 const identity=await request("https://api.mux.com/system/v1/whoami",{
  method:"GET",headers:{Authorization:"Basic "+Buffer.from(muxId+":"+muxSecret).toString("base64"),Accept:"application/json"},
  redirect:"error",signal:AbortSignal.timeout(10000)
 });
 if(!identity.ok||identity.redirected||(identity.url&&identity.url!=="https://api.mux.com/system/v1/whoami"))throw Error("Production Mux identity unavailable");
 const {data}=await parse(identity);
 if(data?.organization_name!=="HoopCheck"||data.environment_id!==environmentId||
    data.environment_name!==environmentName||data.environment_type!=="production"||
    !Array.isArray(data.permissions)||!data.permissions.includes("video:read")||!data.permissions.includes("video:write"))
  throw Error("Expected production Mux environment and Video permissions not confirmed");
 const create=clientFactory??(await import("@supabase/supabase-js")).createClient;
 const client=create(productionOrigin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const bucket=await client.storage.getBucket("hoopfeed-private-videos");
 if(bucket.error||bucket.data?.public!==false)throw Error("Production private source bucket not confirmed");
 // This is the read-only service-role catalog contract; never print its media.
 const catalog=await client.rpc("read_durable_reel_catalog");
 if(catalog.error||!Array.isArray(catalog.data)||catalog.data.length!==0)throw Error("Durable catalog contract not confirmed");
 return "preflight_ok_no_media_processed";
}

export async function scan(env,verify=preflight,worker=run,pause=wait){
 if(env.GITHUB_REF!=="refs/heads/main"||env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID!=="82rt25"||
    env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME!=="Production")throw Error("Wrong environment");
 await verify({env});
 if(env.MODE==="check")return "preflight_ok";
 const postId=env.POST_ID;
 if(!["upload","moderation"].includes(env.MODE)||!(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/).test(postId)||
    env.HOOPREELS_PILOT_PROCESSING_APPROVED!=="true")throw Error("Held");
 const config={...env,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:productionOrigin,
  HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",
  HOOPREELS_ISOLATED_AUTO_PUBLISH:"false"};
 const step=mode=>worker({env:config,mode,postId});
 if(env.MODE==="upload"&&await step("upload")!=="transferred")throw Error("Held");
 for(let i=0;i<40;i++){
  const state=await step("moderation");
  if(["human_review","flagged"].includes(state))return state;
  if(!["processing","moderation_submitted","transferred"].includes(state))throw Error("Check durable state");
  await pause(15000);
 }
 throw Error("Polling expired");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log(await scan(process.env));}
 catch{console.error("Pilot held. Inspect durable state before continuing. Do not repeat upload.");process.exitCode=2;}
}
