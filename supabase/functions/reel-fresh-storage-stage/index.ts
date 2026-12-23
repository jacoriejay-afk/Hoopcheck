// Dedicated protected Test-only broker. Deploy with verify_jwt=false: GitHub OIDC is verified below, not Supabase auth.
import postgres from "npm:postgres@3.4.7";
import {createRemoteJWKSet,jwtVerify} from "npm:jose@6.1.0";
const FIXTURE="b4832c4d-b67b-4f69-b242-d21052adb74e";
const PROJECT="oibsppyngtbfaitlxlvl", REPO="jacoriejay-afk/Hoopcheck", REF="refs/heads/ops/hoopreels-mux-smoke-20261215";
const WORKFLOW=REPO+"/.github/workflows/reviewed-reel-isolated-worker.yml@"+REF;
const ENVIRONMENT="hoopcheck-reel-fresh-storage-stage",AUDIENCE="urn:hoopcheck:build32:reel-fresh-storage-stage";
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,RUN=/^[1-9][0-9]{0,19}$/,SHA=/^[a-f0-9]{40}$/;
const retiredRuns=new Set(["50767546674","50769235169","50770362496"]);
const retiredIds=new Set(["efd4133f-bf5f-4d86-9ab5-f3e8b503831e","baf7eb20-660e-4cdb-8c3c-552af3e9ec62","54acd730-37b6-4cc8-8843-3a6c78204ef6","78b451d1-7414-4b8a-959f-65db19f1bb52"]);
const uid=v=>typeof v==="string"&&UUID.test(v)&&!retiredIds.has(v);
const jwks=createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"),{timeoutDuration:4000,cooldownDuration:30000,cacheMaxAge:300000});
const bodyKeys={"read-held-stage-pin":[],"claim-stage":["claim"],"open-stage-intake":["claim","ownerSession","outsiderSession"],"read-stage-current":["claim"],"read-exact-attested-stage":["claim"],"record-stage-witness":["claim","ownerSession","outsiderSession"],"stop-stage-intake":["claim","stopReceipt"],"read-stage41-cleanup-pin":[],"claim-stage41-cleanup":["claim"],"confirm-stage41-cleanup":["claim","fence"],"read-stage41-recovery-pin":[],"claim-stage41-recovery":["claim"],"confirm-stage41-recovery":["claim","fence"]};
const recoveryOps=new Set(["read-stage41-recovery-pin","claim-stage41-recovery","confirm-stage41-recovery"]);
const cleanupOps=new Set(["read-stage41-cleanup-pin","claim-stage41-cleanup","confirm-stage41-cleanup"]);
const blocked=()=>new Response('{"error":"held"}',{status:403,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
function validateClaims(c,b){
 const now=Math.floor(Date.now()/1000);
 return c.sub==="repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:"+ENVIRONMENT&&c.repository===REPO&&c.repository_id==="1398296057"&&c.repository_owner==="jacoriejay-afk"&&c.repository_owner_id==="336123767"&&c.actor==="jacoriejay-afk"&&c.actor_id==="336123767"&&c.environment===ENVIRONMENT&&c.ref===REF&&c.ref_type==="branch"&&c.event_name==="workflow_dispatch"&&c.runner_environment==="github-hosted"&&c.workflow_ref===WORKFLOW&&c.workflow_sha===b.head&&c.sha===b.head&&c.run_id===b.run&&c.run_attempt==="1"&&c.ref_protected==="true"&&Number.isSafeInteger(c.iat)&&Number.isSafeInteger(c.exp)&&c.iat>=now-120&&c.iat<=now+5&&c.exp>now&&typeof c.jti==="string"&&c.jti.length>0;
}
function validateBody(b){
 if(!b||typeof b!=="object"||Array.isArray(b)||!Object.hasOwn(bodyKeys,b.op)||b.fixture!==FIXTURE||typeof b.run!=="string"||!RUN.test(b.run)||retiredRuns.has(b.run)||typeof b.head!=="string"||!SHA.test(b.head))return false;
 const expected=["op","fixture","run","head",...bodyKeys[b.op]];
 return Object.keys(b).length===expected.length&&expected.every(k=>Object.hasOwn(b,k))&&bodyKeys[b.op].every(k=>uid(b[k]));
}
async function boundedBody(req){
 if(!req.body)throw Error("held");
 const reader=req.body.getReader(),chunks=[];let n=0;
 try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>2048)throw Error("held");chunks.push(x.value)}
 const bytes=new Uint8Array(n);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
const scope=Deno.env.get("SUPABASE_URL"),dsn=Deno.env.get("REEL_FRESH_STAGE_BROKER_DATABASE_URL");
if(scope!=="https://"+PROJECT+".supabase.co"||!dsn)throw Error("Held: isolated broker configuration");
const url=new URL(dsn);
if(url.protocol!=="postgresql:"||url.hostname!=="db."+PROJECT+".supabase.co"||url.port!=="5432"||url.username!=="hoopcheck_reel_fresh_stage_login"||!url.password||url.pathname!=="/postgres"||url.search||url.hash)throw Error("Held: isolated role connection");
const sql=postgres(dsn,{ssl:{rejectUnauthorized:true},max:1,connect_timeout:4,idle_timeout:5,max_lifetime:30,prepare:false,onnotice:()=>{}});
Deno.serve(async req=>{
 try{
  if(req.method!=="POST"||!["/reel-fresh-storage-stage","/functions/v1/reel-fresh-storage-stage"].includes(new URL(req.url).pathname)||!/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")??""))return blocked();
  const header=req.headers.get("Authorization")??"";
  if(header.length>10008||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(header))return blocked();
  const {payload}=await jwtVerify(header.slice(7),jwks,{issuer:"https://token.actions.githubusercontent.com",audience:AUDIENCE,algorithms:["RS256"],clockTolerance:5,maxTokenAge:"120s"});
  const b=await boundedBody(req);if(!validateBody(b)||!validateClaims(payload,b))return blocked();
  const result=await sql.begin(async tx=>{
   await tx.unsafe("SET LOCAL ROLE hoopcheck_reel_fresh_stage_broker");
   await tx.unsafe("SET LOCAL statement_timeout = '4s'");
   await tx.unsafe("SET LOCAL lock_timeout = '2s'");
   const rows=recoveryOps.has(b.op)
    ? await tx`SELECT hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker(${b.op}::text,${b.run}::text,${b.head}::text,${b.claim??null}::uuid,${b.fence??null}::uuid) as envelope`
    : cleanupOps.has(b.op)
    ? await tx`SELECT hoopcheck_reel_submission_private.stage41_raw_cleanup_broker(${b.op}::text,${b.run}::text,${b.head}::text,${b.claim??null}::uuid,${b.fence??null}::uuid) as envelope`
    : await tx`SELECT hoopcheck_reel_submission_private.fresh_stage_broker(${b.op}::text,${b.fixture}::uuid,${b.run}::text,${b.head}::text,${b.claim??null}::uuid,${b.ownerSession??null}::uuid,${b.outsiderSession??null}::uuid,${b.stopReceipt??null}::uuid) as envelope`;
   return rows.length===1?rows[0].envelope:null;
  });
  if(!result||result.fixture!==FIXTURE||result.project!==PROJECT||result.run!==b.run||result.head!==b.head||result.mode!==(recoveryOps.has(b.op)?"stage41-exact-cleanup-recovery-only":cleanupOps.has(b.op)?"stage41-exact-cleanup-only":"storage-only-stage")||result.providerAuthority!==false)return blocked();
  return new Response(JSON.stringify(result),{status:200,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 }catch{return blocked()}
});
