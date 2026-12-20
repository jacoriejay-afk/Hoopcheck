import { createHash } from "node:crypto";

const model="omni-moderation-latest";
import {isolatedProjectRef, isolatedWorkerBindingMatches} from "./isolated-worker-project.mjs";
const provider="https://api.openai.com/v1/moderations";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest=/^[a-f0-9]{64}$/;

function plainText(body){
 return typeof body==="string"&&body.trim().length>0&&Buffer.byteLength(body,"utf8")<=4_000&&
  !/[\x00-\x08\x0b\x0c\x0d\x0e-\x1f\x7f<>]/.test(body)&&
  !/(?:[a-z][a-z\d+.-]*:\/\/|www\.|\[[^\]]*\]\(|\S@\S|(?:\d[\s().+-]*){7})/i.test(body);
}
function validClaim(row){
 return Boolean(row&&uuid.test(row.post_id)&&uuid.test(row.lease_id)&&digest.test(row.content_digest)&&
  typeof row.body==="string"&&Buffer.byteLength(row.body,"utf8")<=4_000&&createHash("sha256").update(row.body,"utf8").digest("hex")===row.content_digest);
}
async function json(response){
 if(!response.ok||response.redirected||!response.body||!response.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw Error("Moderation service unavailable.");
 const reader=response.body.getReader();const chunks=[];let size=0;
 try{
  while(true){
   const part=await reader.read();if(part.done)break;
   size+=part.value.length;if(size>96_000){void reader.cancel().catch(()=>{});throw Error("Moderation response too large.");}
   chunks.push(part.value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }finally{reader.releaseLock();}
}
const signal=()=>AbortSignal.timeout(10_000);
function request(headers,body){return {method:"POST",redirect:"error",cache:"no-store",credentials:"omit",signal:signal(),headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)};}

/** Default-off, isolated-only client for an independently opted-in text queue.
 * The SQL functions, not this runner, own locking, final scope and audit. */
export async function runHoopGroupsTextModeration(env=process.env,fetcher=fetch){
 const receipt={state:"disabled",claimed:0,approved:0,flagged:0,stale:0,held:0};
 if(env.HOOPGROUPS_ISOLATED_AUTO_MODERATION_ENABLED!=="true")return receipt;
 const origin=env.SUPABASE_URL?.replace(/\/$/,"");
 if(env.HOOPGROUPS_AUTO_MODERATION_EXPECTED_PROJECT_REF!==isolatedProjectRef||
  !isolatedWorkerBindingMatches(origin,env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF,env.SUPABASE_SERVICE_ROLE_KEY)||!env.OPENAI_API_KEY)throw Error("Isolated HoopGroups moderation bindings are missing.");
 const dbHeaders={apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:"Bearer "+env.SUPABASE_SERVICE_ROLE_KEY};
 const rpc=(method,body)=>fetcher(origin+"/rest/v1/rpc/"+method,request(dbHeaders,body)).then(json);
 const rows=await rpc("claim_hoop_group_text_scan",{p_limit:5});
 if(!Array.isArray(rows)||rows.length>5||rows.some(row=>!validClaim(row))||
  new Set(rows.map(row=>row.post_id)).size!==rows.length||new Set(rows.map(row=>row.lease_id)).size!==rows.length)throw Error("HoopGroups returned an invalid moderation claim batch.");
 receipt.state="checked";receipt.claimed=rows.length;
 for(const row of rows){
  if(!plainText(row.body)){receipt.held++;continue;}
  try{
   const outcome=await fetcher(provider,request({Authorization:"Bearer "+env.OPENAI_API_KEY},{model,input:row.body})).then(json);
   if(typeof outcome?.model!=="string"||!/^omni-moderation-(?:latest|[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(outcome.model)||!Array.isArray(outcome.results)||outcome.results.length!==1||typeof outcome.results[0]?.flagged!=="boolean")throw Error("Invalid moderation outcome.");
   const result=await rpc("decide_hoop_group_text_scan",{p_post_id:row.post_id,p_lease_id:row.lease_id,p_content_digest:row.content_digest,p_decision:outcome.results[0].flagged?"flagged":"approved",p_model:outcome.model});
   const decision=outcome.results[0].flagged?"flagged":"approved";
   if(result!=="stale"&&result!==decision)throw Error("Unconfirmed group moderation decision.");
   receipt[result]++;
  }catch{
   // Do not emit user text, RPC arguments, provider details or raw errors.
   // This claim stays pending until the server-side retry policy handles it.
   receipt.held++;
  }
 }
 return receipt;
}
