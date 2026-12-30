import {createHash,createPublicKey,publicEncrypt,randomBytes,constants} from "node:crypto";
import {readFileSync} from "node:fs";
const fixture="7d189404-6628-4981-9c6a-b69ef8e03880";
const email="delivered+"+fixture+"@resend.dev";
const origin="https://ucbdceaieyenljcwlhnj.supabase.co";
const stage=process.argv[2];
const fail=(code)=>{console.error("D5_SETUP_HELD "+code);process.exit(1);};
const e=process.env;
const now=Date.now();
let permit;
try{permit=JSON.parse(e.HC_D5_PRODUCTION_FIXTURE_SETUP_RUN_PERMIT??"");}catch{fail("invalid_permit");}
const keys=["run_id","sha","fixture_id","expires_utc"];
if(!permit||Object.keys(permit).length!==keys.length||keys.some(k=>typeof permit[k]!=="string")||
  e.GITHUB_REPOSITORY!=="jacoriejay-afk/Hoopcheck"||e.GITHUB_REF!=="refs/heads/main"||
  e.GITHUB_EVENT_NAME!=="workflow_dispatch"||e.GITHUB_RUN_ATTEMPT!=="1"||e.GITHUB_ACTOR!=="jacoriejay-afk"||
  e.HC_ORDINARY_PRODUCTION_RUN_ENABLED==="true"||e.NEXT_PUBLIC_SUPABASE_URL!==origin||
  permit.run_id!==e.GITHUB_RUN_ID||permit.sha!==e.GITHUB_SHA||permit.fixture_id!==fixture||
  !/^\d+$/.test(permit.run_id)||!/^[a-f0-9]{40}$/.test(permit.sha)||
  !Number.isFinite(Date.parse(permit.expires_utc))||Date.parse(permit.expires_utc)<=now||Date.parse(permit.expires_utc)>now+15*60*1000)fail("scope_mismatch");
const publicKey=createPublicKey(readFileSync(new URL("./recipient-public.pem",import.meta.url),"utf8"));
if(publicKey.asymmetricKeyType!=="rsa"||createHash("sha256").update(publicKey.export({type:"spki",format:"der"})).digest("hex")!=="7ecabe54840fcf53d21bdde30c077c73ae8dcea200780b683fa3bab9d8a1792a")fail("recipient_key");
if(stage==="preflight"){console.log("D5_SETUP_PREFLIGHT_PASS");process.exit(0);}
if(stage!=="create")fail("invalid_stage");
const key=e.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY;
if(typeof key!=="string"||key.length<24)fail("missing_admin_key");
const password=randomBytes(32).toString("base64url")+"!Aa9";
let response;
try{
 response=await fetch(origin+"/auth/v1/admin/users",{
  method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),
  headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},
  body:JSON.stringify({email,password,email_confirm:true,app_metadata:{d5_production_fixture:fixture,d5_setup_run:permit.run_id,d5_setup_sha:permit.sha}})
 });
}catch{fail("admin_transport_indeterminate");}
if(!response.ok)fail("admin_http_"+response.status);
let result;
try{result=await response.json();}catch{fail("admin_response_indeterminate");}
const u=result.user??result;
if(u.email!==email||typeof u.id!=="string"||!/^[a-f0-9-]{36}$/.test(u.id)||u.role!=="authenticated"||
  u.app_metadata?.provider!=="email"||u.app_metadata?.d5_production_fixture!==fixture||
  u.app_metadata?.d5_setup_run!==permit.run_id||u.app_metadata?.d5_setup_sha!==permit.sha||!u.email_confirmed_at)fail("admin_response_scope");
const envelope=publicEncrypt({key:publicKey,oaepHash:"sha256",padding:constants.RSA_PKCS1_OAEP_PADDING},
  Buffer.from(JSON.stringify({fixture_id:fixture,owner_id:u.id,password})));
console.log("D5_SETUP_CREATED "+u.id);
console.log("D5_SETUP_ENVELOPE "+envelope.toString("base64"));
