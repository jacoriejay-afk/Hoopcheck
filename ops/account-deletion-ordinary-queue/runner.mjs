// Protected Test-only ordinary queue qualification. No worker, intake or provider is enabled.
// The signed operator token is verified by Supabase, never synthesized here.
import {spawnSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

const ref="oibsppyngtbfaitlxlvl";
const origin="https://"+ref+".supabase.co";
import {preflightSql,seedSql,verifySql,cleanupSql,qualifyWithAdapter} from "./qualification-core.mjs";
export {preflightSql,seedSql,verifySql,cleanupSql};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function need(ok){if(!ok) throw Error("Exact protected ordinary queue qualification held");}
export function permitFor(env,now=Date.now()) {
 need(env.GITHUB_REPOSITORY==="jacoriejay-afk/Hoopcheck" && env.GITHUB_REF==="refs/heads/main"
  && env.GITHUB_REF_PROTECTED==="true" && env.GITHUB_EVENT_NAME==="workflow_dispatch"
  && env.GITHUB_RUN_ATTEMPT==="1" && env.GITHUB_ACTOR==="jacoriejay-afk"
  && env.GITHUB_TRIGGERING_ACTOR==="jacoriejay-afk" && env.RUNNER_ENVIRONMENT==="github-hosted"
  && env.HC_TEST_ORDINARY_QUEUE_ENABLED==="true");
 let p;try{p=JSON.parse(env.HC_TEST_ORDINARY_QUEUE_PERMIT??"")}catch{need(false);}
 const keys=["run_id","sha","fixture_id","owner_id","request_id","operator_id","expires_utc"];
 need(p && !Array.isArray(p) && Object.keys(p).length===keys.length
  && keys.every(k=>typeof p[k]==="string") && JSON.stringify(p)===env.HC_TEST_ORDINARY_QUEUE_PERMIT
  && /^[1-9][0-9]{5,}$/.test(p.run_id) && p.run_id===env.GITHUB_RUN_ID
  && /^[a-f0-9]{40}$/.test(p.sha) && p.sha===env.GITHUB_SHA
  && ["fixture_id","owner_id","request_id","operator_id"].every(k=>uuid.test(p[k]))
  && new Set([p.fixture_id,p.owner_id,p.request_id,p.operator_id]).size===4
  && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.expires_utc)
  && Date.parse(p.expires_utc)>now && Date.parse(p.expires_utc)-now<=900000);
 return Object.freeze(p);
}
function sql(env,statement){
 const db=databaseUrl(env.HC_TEST_QUALIFICATION_DATABASE_URL);
 const result=spawnSync("psql",["-X","-qAt","-v","ON_ERROR_STOP=1"],{
  input:statement,encoding:"utf8",timeout:45000,maxBuffer:1024*1024,
  env:{PATH:env.PATH,PGHOST:db.host,PGPORT:db.port,PGUSER:db.user,PGPASSWORD:db.password,
   PGDATABASE:"postgres",PGSSLMODE:"require",PGCONNECT_TIMEOUT:"10",PGAPPNAME:"hoopcheck-ordinary-queue-qualification"}
 });
 if(result.error||result.status!==0) throw Error("Protected SQL held");
 return result.stdout.trim();
}
async function api(key,path,method="GET",body,token=key){
 const res=await fetch(origin+path,{method,redirect:"error",signal:AbortSignal.timeout(20000),
  headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
  ...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!res.ok) throw Error("Protected Test API held");
 const bodyText=await res.text();
 return bodyText?JSON.parse(bodyText):null;
}
function databaseUrl(value){
 let u;try{u=new URL(value)}catch{need(false);}
 need(["postgres:","postgresql:"].includes(u.protocol) && u.pathname==="/postgres"
  && ((u.hostname==="db."+ref+".supabase.co" && decodeURIComponent(u.username)==="postgres")
   || (u.hostname.endsWith(".pooler.supabase.com") && decodeURIComponent(u.username)==="postgres."+ref))
  && !!u.password && ["","5432","6543"].includes(u.port)
  && [...u.searchParams.keys()].length<=1 && [...u.searchParams.keys()].every(k=>k==="sslmode")
  && (!u.searchParams.has("sslmode")||u.searchParams.get("sslmode")==="require"));
 return {host:u.hostname,port:u.port||"5432",user:decodeURIComponent(u.username),password:decodeURIComponent(u.password)};
}
export async function run(env){
 const p=permitFor(env);
 databaseUrl(env.HC_TEST_QUALIFICATION_DATABASE_URL);
 const key=env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY, token=env.HC_TEST_OPERATOR_ACCESS_TOKEN;
 need(typeof key==="string" && key.length>=24 && typeof token==="string" && token.split(".").length===3);
 const operator=await api(key,"/auth/v1/user","GET",undefined,token);
 need(operator?.id===p.operator_id);
 return qualifyWithAdapter(p,{
  query: statement=>sql(env,statement),
  password:()=>randomBytes(48).toString("base64url")+"!Aa9",
  request:(...args)=>api(key,...args),
  signedApprove: requestId=>api(key,"/rest/v1/rpc/approve_ordinary_account_deletion_for_queue","POST",{p_request:requestId},token),
  fixtureLookup: id=>fetch(origin+"/auth/v1/admin/users/"+id,{redirect:"error",
    signal:AbortSignal.timeout(20000),headers:{apikey:key,Authorization:"Bearer "+key}})
 });
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==3||process.argv[2]!=="--run"){console.error("Protected qualification held");process.exitCode=1;}
 else run(process.env).then(x=>console.log(x)).catch(()=>{console.error("Protected qualification held; verify exact fixture cleanup before releasing Test");process.exitCode=1;});
}

