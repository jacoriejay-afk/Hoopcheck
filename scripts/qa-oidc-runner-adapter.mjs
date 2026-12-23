// REVIEW ONLY: protected in-memory run transport; no secret/key stored in GitHub or files.
import {randomBytes,createHash} from "node:crypto";
import {setTimeout as wait} from "node:timers/promises";
const origin="https://oibsppyngtbfaitlxlvl.supabase.co";
const bounded=(input,init={},ms=40000)=>fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(ms)});
const fail=()=>{throw Error("qa-edge-held")};
async function freshToken(aud){
 const raw=process.env.ACTIONS_ID_TOKEN_REQUEST_URL,secret=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(typeof raw!=="string"||!secret)fail();
 const u=new URL(raw);
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!(u.hostname==="token.actions.githubusercontent.com"||u.hostname.endsWith(".actions.githubusercontent.com")))fail();
 u.searchParams.set("audience",aud);
 const r=await bounded(u,{headers:{Authorization:"Bearer "+secret,Accept:"application/json"}});
 if(!r.ok||r.redirected)fail();
 const v=await r.json();if(typeof v.value!=="string"||v.value.length>10000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v.value))fail();
 return v.value;
}
export async function makeAdapter(kind,permit,run,revision){
 if(!["owner","market"].includes(kind))fail();
 const endpoint=origin+"/functions/v1/"+(kind==="owner"?"hc-owner-ops-oidc-once":"hc-market-division-oidc-once");
 const proof=randomBytes(32).toString("hex"),digest=createHash("sha256").update(proof,"utf8").digest("hex");
 let expiry=null,closed=false,localDeadline=null;
 function assertTime(mode){if(closed)fail();if(expiry!==null){const reserve=mode==="work"?90000:15000;const extension=mode==="cleanup"?120000:0;if(Date.now()>=Math.min(expiry+extension,localDeadline+extension)-reserve)fail()}}
 async function call(action,extra={}){
  assertTime(["stop","revoke","retire"].includes(action)?"cleanup":"work");
  const token=await freshToken(endpoint);
  const r=await bounded(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({permit,run,revision,proof,action,...extra})},action==="retire"?110000:40000);
  if(!r.ok||r.redirected)fail();
  const result=await r.json();if(!result||typeof result!=="object")fail();
  if(result.receipt){
   const e=Date.parse(result.receipt.expires_at);
   if(!Number.isFinite(e)||expiry!==null&&e!==expiry)fail();expiry=e;if(localDeadline===null)localDeadline=Date.now()+300000;
   if(result.receipt.state==="closed")closed=true;
  }
  return result;
 }
 const config=await call("config");if(typeof config.publishable!=="string"||!/^sb_publishable_[A-Za-z0-9_-]{20,256}$/.test(config.publishable))fail();
 // Only the digest, not the one-use proof, appears in the run log. Operator arms exact private row during fixed window.
 console.log("QA_PIN_REQUIRED",JSON.stringify({kind,permit,run,revision,digest}));
 await wait(120000);
 // One claim/create attempt only; no automated retry. The existing broker independently verifies exact digest and deadline.
 return {publishable:config.publishable,proof,call,assertTime};
}