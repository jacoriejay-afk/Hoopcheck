import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {admission,keyContract,reserveFailure} from "./admission.mjs";
const REF="oibsppyngtbfaitlxlvl",now=Math.floor(Date.now()/1000),enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),jwt=(role,claims={},head={})=>enc({alg:"HS256",...head})+"."+enc({iss:"supabase",ref:REF,role,exp:now+3600,...claims})+".AAAA";
const service=jwt("service_role"),anon=jwt("anon");
const e={GITHUB_REPOSITORY_ID:"1398296057",GITHUB_ACTOR_ID:"336123767",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_REF:"refs/heads/main",GITHUB_RUN_ID:"1000",GITHUB_SHA:"1".repeat(40),V5_QUALIFICATION_PROJECT_REF:REF,NEXT_PUBLIC_SUPABASE_URL:"https://"+REF+".supabase.co",V5_DIAGNOSTIC_ONLY:"true",ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY:service,V5_QUALIFICATION_ANON_KEY:anon};
const pass={context:"pass",flags:"pass",service:"pass",anon:"pass",unexpected:"pass"};
assert.deepEqual(admission(e,{diagnostic:true}),pass);
for(const [key,expected] of [[undefined,"shape"],["sb_secret_synthetic","shape"],[jwt("service_role",{}, {alg:"none"}),"algorithm"],[jwt("service_role",{iss:"bad"}),"issuer"],[jwt("service_role",{ref:"wrong"}),"project"],[jwt("anon"),"role"],[jwt("service_role",{exp:now-1}),"expiry"]])assert.equal(keyContract(key,"service_role"),expected);
for(const [change,field] of [[{GITHUB_ACTOR_ID:"wrong"},"context"],[{GITHUB_REF:"refs/heads/other"},"context"],[{GITHUB_RUN_ATTEMPT:"2"},"context"],[{V5_QUALIFICATION_ENABLED:"true"},"flags"],[{V5_QUALIFICATION_PERMIT:"anything"},"flags"],[{V5_QUALIFICATION_ORDINARY_MEDIA_FLAG:"false"},"flags"],[{STRIPE_SECRET_KEY:"sentinel-very-private"},"unexpected"]])assert.equal(admission({...e,...change},{diagnostic:true})[field],"held");
assert.equal(admission(e).flags,"held"); // Diagnostic mode cannot enter qualification.
assert.equal(admission({...e,V5_DIAGNOSTIC_ONLY:"",V5_QUALIFICATION_ENABLED:"true",V5_QUALIFICATION_PERMIT:"aaaaaaaa-aaaa-4aaa-8aaa-000000000902"}).flags,"pass");
for(const [status,code,result] of [[404,"PGRST202","route"],[401,"bad","authorization"],[403,"42501","authorization"],[409,"55P03","busy"],[408,"57014","timeout"],[400,"23505","database"],[0,"","transport"],[500,"private-untrusted-message","other"]])assert.equal(reserveFailure(status,code),result);
const workflow=readFileSync(new URL("../../.github/workflows/account-export-v5-key-diagnostic.yml",import.meta.url),"utf8");
assert.match(workflow,/environment: hoopcheck-privacy-isolated/);assert.match(workflow,/group: account-export-private-isolated/);assert.match(workflow,/vars\.HOOPCHECK_ACCOUNT_EXPORT_V5_QUALIFICATION_ENABLED == ''/);assert.doesNotMatch(workflow,/npm ci|runner\.mjs|inputs:|schedule:/);
const script=readFileSync(new URL("./diagnostic.mjs",import.meta.url),"utf8");
assert.doesNotMatch(script,/fetch\(|createClient|\.rpc\(|https?:\/\//);
let fetches=0;globalThis.fetch=async()=>{fetches++;throw Error("network forbidden")};
Object.assign(process.env,e);
let output=[];const old=console.log;console.log=(...args)=>output.push(args.join(" "));
try{await import("./diagnostic.mjs");}finally{console.log=old;}
assert.equal(fetches,0);assert.equal(process.exitCode??0,0);assert.deepEqual(output,["V5 diagnostic "+JSON.stringify(pass)]);assert.ok(!output.join("").includes(service)&&!output.join("").includes(anon));
Object.assign(process.env,{ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY:"sb_secret_synthetic-private-sentinel"});
output=[];console.log=(...args)=>output.push(args.join(" "));
try{await import("./diagnostic.mjs?held");}finally{console.log=old;}
assert.equal(fetches,0);assert.equal(process.exitCode,1);assert.deepEqual(output,["V5 diagnostic "+JSON.stringify({...pass,service:"shape"})]);assert.ok(!output.join("").includes("synthetic-private-sentinel"));process.exitCode=0;
console.log("PASS fixed-enum diagnostic no network or secret output; all key/context/flag/reserve classifications");
