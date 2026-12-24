// This is a read-only credential and private-bucket preflight. It cannot claim
// a Reel, upload media, consume the database budget, or enable publication.
import {pathToFileURL} from "node:url";
import {verifyProductionMuxIdentity} from "../lib/hoopreels/production-mux-identity.mjs";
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
 // Same production environment + scope proof as the real worker. A Video-
 // only token cannot authorize an upload that would be stranded unmoderated.
 // Identity proves environment/scope, not the organization's billing plan.
 await verifyProductionMuxIdentity({authorizedEnvironmentId:environmentId,authorizedEnvironmentName:environmentName,
  authorization:"Basic "+Buffer.from(muxId+":"+muxSecret).toString("base64"),request,parse});
 const create=clientFactory??(await import("@supabase/supabase-js")).createClient;
 const client=create(productionOrigin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const bucket=await client.storage.getBucket("hoopfeed-private-videos");
 if(bucket.error||bucket.data?.public!==false)throw Error("Production private source bucket not confirmed");
 // This is the read-only service-role catalog contract; never print its media.
 const catalog=await client.rpc("read_durable_reel_catalog");
 if(catalog.error||!Array.isArray(catalog.data)||catalog.data.length!==0)throw Error("Durable catalog contract not confirmed");
 return "preflight_ok_no_media_processed";
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log(await preflight());}
 catch{console.error("Production Reel preflight failed; processing remains held.");process.exitCode=2;}
}
