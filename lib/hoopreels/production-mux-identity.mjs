// Production Mux identity proof for the production Reel worker. Operator
// configuration only: the expected environment identity comes from the
// protected environment variables, never from a database row or a web client.
// Mirror of verifyIsolatedDirectMuxIdentity, inverted: this accepts only the
// approved production environment and refuses the HoopCheck Test environment.
import {boundedJson} from "./mux-ingest.mjs";
const fail=()=>Error("Production Mux identity unavailable");
const plain=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
export async function verifyProductionMuxIdentity({authorizedEnvironmentId,authorizedEnvironmentName,authorization,requireRobots=true,request=fetch,parse=boundedJson}={}){
 if(typeof authorizedEnvironmentId!=="string"||!/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/.test(authorizedEnvironmentId)||
  typeof authorizedEnvironmentName!=="string"||authorizedEnvironmentName.trim()!==authorizedEnvironmentName||
  authorizedEnvironmentName.length<1||authorizedEnvironmentName.length>=160||authorizedEnvironmentName==="HoopCheck Test"||
  typeof authorization!=="string"||!/^Basic [A-Za-z0-9+/]+=*$/.test(authorization)||typeof request!=="function"||typeof requireRobots!=="boolean")throw fail();
 const url="https://api.mux.com/system/v1/whoami";
 let response;
 try{
  response=await request(url,{method:"GET",redirect:"error",cache:"no-store",
   signal:AbortSignal.timeout(10000),headers:{Authorization:authorization,Accept:"application/json"}});
 }catch{throw fail();}
 if(!response?.ok||response.redirected||(response.url&&response.url!==url))throw fail();
 let payload;
 try{payload=await parse(response);}catch{throw fail();}
 const checked=payload?.data;
 if(!plain(checked)||checked.organization_name!=="HoopCheck"||
  checked.environment_name!==authorizedEnvironmentName||checked.environment_type!=="production"||
  checked.environment_id!==authorizedEnvironmentId||!Array.isArray(checked.permissions)||
  !(requireRobots?["video:read","video:write","robots:read","robots:write"]:["video:read","video:write"]).every(p=>checked.permissions.includes(p)))throw fail();
 return checked.environment_id;
}
