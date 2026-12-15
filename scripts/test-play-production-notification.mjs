import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {timingSafeEqual} from "node:crypto";
import ts from "typescript";
function load(path,imports={},runtimeProcess=process){
 const exports={};
 new Function("exports","require","process",ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,key=>{
  if(!Object.hasOwn(imports,key))throw Error(key);return imports[key];
 },runtimeProcess);
 return exports;
}
const products=load("../lib/billing/play-products.ts");
const rtdn=load("../lib/server/play/rtdn.ts",{"server-only":{},"../../billing/play-products":products});
const {createProductionPlayNotifications}=load("../lib/server/play/production-notification.ts",{"server-only":{},"node:crypto":{timingSafeEqual},"./rtdn":rtdn});
const {observeProductionPlayLifecycle}=load("../lib/billing/play-subscription.ts",{"./play-products":products});
const subscription="projects/fixture-project/subscriptions/hoopcheck-prod",key="b".repeat(64),fp="a".repeat(64);
const now=Date.parse("2026-12-14T00:00:00Z"),end="2027-01-14T00:00:00Z",owner="11111111-1111-4111-8111-111111111111";
const job={id:1,lease:owner,owner,accountId:fp,fingerprint:fp,productId:"hoopcheck.pro",basePlanId:"monthly",credentialVersion:1};
const observe={productId:"hoopcheck.pro",basePlanId:"monthly",state:"entitled",periodEnd:end,autoRenew:false};
const token="synthetic-purchase-token";
const push=()=>new Request("https://example.com",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({subscription,message:{messageId:"123",data:Buffer.from(JSON.stringify({version:"1.0",packageName:products.PLAY_PACKAGE,eventTimeMillis:String(now),subscriptionNotification:{version:"1.0",notificationType:12,purchaseToken:token}})).toString("base64")}})});
const work=(k=key)=>new Request("https://example.com",{method:"POST",headers:{authorization:"Bearer "+k}});
function ports(){
 const events=[];
 return {events,enabled:()=>true,authenticate:async()=>{},workerKey:key,subscription,now:()=>now,fingerprint:()=>fp,
 enqueue:async(...v)=>{events.push(v);return true;},lease:async()=>job,accountId:()=>fp,
 open:()=>token,observe:async()=>observe,finish:async(j,r)=>{events.push(r);return true;}};
}
test("production push authenticates first, commits only the fingerprint, and requires durable receipt",async()=>{
 const p=ports();assert.equal((await createProductionPlayNotifications(p).push(push())).status,204);
 assert.deepEqual(p.events,[[subscription,"123",fp]]);
 p.authenticate=async()=>{throw Error();};
 assert.equal((await createProductionPlayNotifications(p).push(push())).status,401);
 p.authenticate=async()=>{};p.enqueue=async()=>false;
 assert.equal((await createProductionPlayNotifications(p).push(push())).status,503);
 p.enabled=()=>false;
 assert.equal((await createProductionPlayNotifications(p).push(push())).status,503);
});
test("production worker requires its own credential, corroborated fingerprint and exact claim catalog",async()=>{
 const p=ports();
 assert.equal((await createProductionPlayNotifications(p).work(work("d".repeat(64)))).status,401);
 assert.deepEqual(p.events,[]);
 p.observe=async()=>({...observe,basePlanId:"annual"});
 assert.equal((await createProductionPlayNotifications(p).work(work())).status,503);
 assert.deepEqual(p.events,[null]);
 p.observe=async()=>observe;
 assert.equal((await createProductionPlayNotifications(p).work(work())).status,204);
 assert.deepEqual(p.events,[null,observe]);
});
test("only fresh production account-bound acknowledged lifecycle evidence is actionable",()=>{
 const fixture={externalAccountIdentifiers:{obfuscatedExternalAccountId:fp},subscriptionState:"SUBSCRIPTION_STATE_CANCELED",
 acknowledgementState:"ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",lineItems:[{productId:"hoopcheck.pro",offerDetails:{basePlanId:"monthly"},autoRenewingPlan:{},expiryTime:end}]};
 assert.deepEqual(observeProductionPlayLifecycle(fixture,fp,now),observe);
 assert.equal(observeProductionPlayLifecycle({...fixture,subscriptionState:"SUBSCRIPTION_STATE_ON_HOLD"},fp,now).state,"inactive");
 assert.equal(observeProductionPlayLifecycle({...fixture,subscriptionState:"SUBSCRIPTION_STATE_UNSPECIFIED"},fp,now),null);
 assert.equal(observeProductionPlayLifecycle({...fixture,testPurchase:{}},fp,now),null);
 assert.equal(observeProductionPlayLifecycle(fixture,"f".repeat(64),now),null);
});

test("registered production worker rejects disabled database queue and authenticates before leasing",async()=>{
 const calls=[];let dbEnabled=false;
 const env={HOOPCHECK_PLAY_PRODUCTION_RTDN_ENABLED:"true",HOOPCHECK_PLAY_PRODUCTION_RUNTIME_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:"fixture",HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY:"a".repeat(64),HOOPCHECK_PLAY_TOKEN_INDEX_KEY:"c".repeat(64),HOOPCHECK_PLAY_PRODUCTION_RTDN_WORKER_KEY:key,HOOPCHECK_PLAY_PRODUCTION_RTDN_EMAIL:"fixture@example.invalid",HOOPCHECK_PLAY_PRODUCTION_RTDN_SUBJECT:"123",HOOPCHECK_PLAY_PRODUCTION_RTDN_SUBSCRIPTION:subscription};
 const {handleProductionPlayNotice}=load("../lib/server/play/production-notification-registration.ts",{
  "server-only":{},"@supabase/supabase-js":{createClient:()=>({rpc:async(name)=>{calls.push(name);return {data:name==="play_production_rtdn_enabled"?dbEnabled:null,error:null};}})},
  "./push-auth":{authenticatePlayPush:async()=>{}}, "./production-notification":{createProductionPlayNotifications},
  "./production-verification":{validPlayProduction:()=>true,createPlayProductionVerificationClient:()=>({accountId:()=>fp,observeLifecycle:async()=>observe})},
  "./token-vault":{createPlayTokenVault:()=>({fingerprint:()=>fp,open:()=>token})}
 },{env});
 const request=k=>new Request("https://hoopcheck.online/api/mobile/play/notifications/work",{method:"POST",headers:{authorization:"Bearer "+k}});
 assert.equal((await handleProductionPlayNotice(request("d".repeat(64)),"work")).status,401);assert.deepEqual(calls,[]);
 assert.equal((await handleProductionPlayNotice(request(key),"work")).status,503);assert.deepEqual(calls,["play_production_rtdn_enabled"]);
 dbEnabled=true;calls.length=0;
 assert.equal((await handleProductionPlayNotice(request(key),"work")).status,204);assert.deepEqual(calls,["play_production_rtdn_enabled","play_lease_production_notice"]);
});

test("production notification scheduler is main-only, bounded and separately default-off",()=>{
 const yaml=readFileSync(new URL("../.github/workflows/play-production-rtdn-worker.yml",import.meta.url),"utf8");
 assert.match(yaml,/github.ref == 'refs\/heads\/main'/);
 assert.match(yaml,/vars.HOOPCHECK_PLAY_RTDN_PRODUCTION_RUN_ENABLED == 'true'/);
 assert.match(yaml,/vars.HOOPCHECK_PLAY_RTDN_PRODUCTION_SCHEDULE_ENABLED == 'true'/);
 assert.match(yaml,/environment: hoopcheck-play-rtdn-production/);
 assert.match(yaml,/secrets.PLAY_PRODUCTION_RTDN_WORKER_KEY/);
 assert.match(yaml,/https:\/\/hoopcheck\.online\/api\/mobile\/play\/notifications\/work/);
 assert.match(yaml,/for attempt in 1 2 3 4 5/);
 assert.doesNotMatch(yaml,/pull_request|--location|--retry|--verbose/);
});
