import {qualifyWithAdapter} from "../qualification-core.mjs";
import {TEST_ORIGIN,FUNCTION_PATH,validPins} from "./public-contract.mjs";
export {TEST_ORIGIN,FUNCTION_PATH,validPins};
// Never emit configuration values. These fixed labels distinguish setup failures
// while preserving the exact Test endpoint and database restrictions.
const connectStages=new Set(["connect_env_read","connect_api_origin","connect_service_key",
 "connect_db_missing","connect_db_url","connect_db_target","connect_db_options","connect_driver"]);
function heldConnect(stage){throw Error(stage);}
export function checkedConnectionConfig(read){
 const env=name=>{try{return read(name);}catch{heldConnect("connect_env_read");}};
 if(env("SUPABASE_URL")!==TEST_ORIGIN)heldConnect("connect_api_origin");
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 if(typeof key!=="string"||key.length<24)heldConnect("connect_service_key");
 const dbUrl=env("SUPABASE_DB_URL");
 if(typeof dbUrl!=="string"||!dbUrl)heldConnect("connect_db_missing");
 let u;try{u=new URL(dbUrl);}catch{heldConnect("connect_db_url");}
 let target=false;
 try{target=["postgres:","postgresql:"].includes(u.protocol)&&u.pathname==="/postgres"&&!!u.password&&
  ((u.hostname==="db.oibsppyngtbfaitlxlvl.supabase.co"&&decodeURIComponent(u.username)==="postgres")||
   (u.hostname.endsWith(".pooler.supabase.com")&&decodeURIComponent(u.username)==="postgres.oibsppyngtbfaitlxlvl"))&&
  ["","5432","6543"].includes(u.port);}catch{}
 if(!target)heldConnect("connect_db_target");
 if(![...u.searchParams.keys()].every(k=>k==="sslmode")||
  (u.searchParams.has("sslmode")&&!["require","verify-full"].includes(u.searchParams.get("sslmode"))))
  heldConnect("connect_db_options");
 return {key,dbUrl};
}
const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fixture=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function need(value){if(!value) throw Error("Qualification held");}
export function verifiedOperator(token,user,now=Date.now()){
 // Only call after GoTrue has verified this exact bearer. This decoder is not
 // an authentication mechanism. SQL checks current role and live session, and
 // the existing signed approval RPC independently validates the actual token.
 const parts=token.split(".");
 need(parts.length===3 && parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)));
 let c;try{c=JSON.parse(atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")))}catch{need(false);}
 const epoch=now/1000;
 need(user?.id===c.sub && uid.test(c.sub) && uid.test(c.session_id) &&
  user.role==="authenticated" && c.role==="authenticated" &&
  c.iss===TEST_ORIGIN+"/auth/v1" && (c.is_anonymous===undefined||c.is_anonymous===false) && !Object.hasOwn(c,"client_id") &&
  Number.isFinite(c.exp) && c.exp>epoch && ["aal1","aal2"].includes(c.aal));
 const timestamps=Array.isArray(c.amr)?c.amr.filter(x=>["password","oauth"].includes(x?.method)
  && Number.isInteger(x.timestamp) && x.timestamp>=epoch-300 && x.timestamp<=epoch+5).map(x=>x.timestamp):[];
 need(timestamps.length>0);
 return Object.freeze({operatorId:c.sub,sessionId:c.session_id,aal:c.aal,authAt:Math.max(...timestamps)});
}
export function checkedPermit(p,operator,pins,now=Date.now()){
 need(p && p.operator_id===operator.operatorId && p.claimed_session_id===operator.sessionId &&
  p.sha===pins.sourceSha && p.browser_origin===pins.browserOrigin &&
  p.state==="running" && /^[1-9][0-9]{5,}$/.test(p.run_id) &&
  [p.fixture_id,p.owner_id,p.request_id].every(x=>fixture.test(x)) &&
  new Set([p.fixture_id,p.owner_id,p.request_id,p.operator_id]).size===4 &&
  Number.isFinite(Date.parse(p.expires_utc)) && Date.parse(p.expires_utc)>now &&
  Date.parse(p.expires_utc)-now<=300000);
 // All interpolated SQL identifiers/marker fields are derived solely from the
 // private, locked, validated permit, never the HTTP payload.
 return Object.freeze({run_id:p.run_id,sha:p.sha,fixture_id:p.fixture_id,
  owner_id:p.owner_id,request_id:p.request_id,operator_id:p.operator_id,expires_utc:p.expires_utc,
  session_id:operator.sessionId,browser_origin:p.browser_origin});
}
function reply(origin,status,body){
 const headers={"Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin",
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
 if(origin)Object.assign(headers,{"Access-Control-Allow-Origin":origin,
  "Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type"});
 return new Response(body===null?null:JSON.stringify(body),{status,headers});
}
// Only fixed stage names are emitted. Never log exceptions, tokens, IDs or payloads.
function reportHeld(stage){console.warn("ordinary_queue_qualification_held",stage);}
export function signedHandler(pins,connect,now=Date.now,report=reportHeld){
 return async function handle(req){
  const origin=req.headers.get("Origin");
  if(!validPins(pins)||origin!==pins.browserOrigin||![FUNCTION_PATH,"/ordinary-queue-signed-qualification"].includes(new URL(req.url).pathname))
   return reply(null,404,{status:"held"});
  if(req.method==="OPTIONS")return reply(origin,204,null);
  if(req.method!=="POST")return reply(origin,405,{status:"held"});
  const auth=req.headers.get("Authorization")??"";
  if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>16000)
   return reply(origin,401,{status:"held"});
  if(req.headers.get("Content-Type")?.split(";")[0]!=="application/json")
   return reply(origin,400,{status:"held"});
  // No IDs, credentials, destinations, scope or requested SQL in the body.
  let bytes="";
  try{
   const reader=req.body?.getReader();
   if(!reader)return reply(origin,400,{status:"held"});
   const decoder=new TextDecoder("utf-8",{fatal:true});
   let total=0;
   while(true){const chunk=await reader.read();if(chunk.done)break;
    total+=chunk.value.byteLength;
    if(total>20){await reader.cancel();return reply(origin,400,{status:"held"});}
    bytes+=decoder.decode(chunk.value,{stream:true});
   }
   bytes+=decoder.decode();
  }catch{return reply(origin,400,{status:"held"});}
  if(bytes!=='{"action":"qualify"}')return reply(origin,400,{status:"held"});
  let runtime, permit, claimedRow, actor, stage="connect";
  const note=stage=>{try{report(stage)}catch{}};
  try{
   runtime=await connect();
   const token=auth.slice(7);
   stage="verify_bearer";
   const user=await runtime.verifyBearer(token);
   stage="verify_operator";
   actor=verifiedOperator(token,user,now());
   // The adapter atomically checks exact Test cluster, live operator + MFA + fresh
   // session, exclusive one-use permit and expiry before changing state.
   stage="claim";
   const row=await runtime.claim(actor,pins);
   if(!row){note("claim_denied");return reply(origin,403,{status:"held"});}
   claimedRow=row;stage="validate_permit";permit=checkedPermit(row,actor,pins,now());
   stage="qualification";
   const adapter=runtime.qualification(token);
   await qualifyWithAdapter(permit,adapter);
   stage="verify_absence";
   await runtime.verifyAbsence(permit);
   stage="finish";
   await runtime.finish(permit,actor,"cleaned");
   claimedRow=null;
   return reply(origin,200,{status:"qualified_and_cleaned"});
  }catch(error){
   note(stage==="connect" && error instanceof Error && connectStages.has(error.message)?error.message:stage);
   // A lost response or unexpected error never licenses a second run. Leave a
   // durable held/running marker and require exact recovery outside this route.
   if(claimedRow&&actor&&runtime)try{await runtime.holdClaim(claimedRow,actor,pins)}catch{note("hold_claim_failed")}
   return reply(origin,409,{status:"held"});
  }finally{
   if(runtime)try{await runtime.close()}catch{}
  }
 };
}
