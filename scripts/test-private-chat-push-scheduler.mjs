import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createPrivateChatScheduler} from "../supabase/functions/private-chat-push-scheduler/handler.mjs";
const project="oibsppyngtbfaitlxlvl",secret="a".repeat(64),ts="1798260000";
const env={HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:project,HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_SECRET:secret,HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_ENABLED:"true",SUPABASE_URL:"https://"+project+".supabase.co"};
const signed=(timestamp=ts,ref=project,key=secret,mode="both")=>createHmac("sha256",key).update("v1:"+ref+":"+mode+":"+timestamp).digest("hex");
const req=(signature=signed(),timestamp=ts,method="POST",mode="both")=>new Request("https://local.invalid/private-chat-push-scheduler",{method,headers:{"x-hoopcheck-timestamp":timestamp,"x-hoopcheck-mode":mode,"x-hoopcheck-signature":signature}});
function fixture(extra={},outcome="idle"){
 const calls=[];const handler=createPrivateChatScheduler({env:{...env,...extra},now:()=>Number(ts)*1000,runBatch:async input=>{calls.push(input);return {outcome,processed:0};}});
 return {calls,handler};
}
test("hold, foreign project, wrong signature, stale request and method all fail before any delivery",async()=>{
 for(const [extra,request,status] of [[{HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_ENABLED:"false"},req(),503],[{SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},req(),503],[{},req(signed(ts,"ucbdceaieyenljcwlhnj")),401],[{},req("b".repeat(64)),401],[{},req(signed("1798259800"),"1798259800"),401],[{},req(signed(),ts,"GET"),405]]){
  const f=fixture(extra);assert.equal((await f.handler(request)).status,status);assert.equal(f.calls.length,0);
 }
});
test("authenticated wake uses same send and receipt worker with fixed bounded modes",async()=>{
 const f=fixture();const response=await f.handler(req());assert.equal(response.status,200);
 assert.deepEqual(f.calls.map(c=>[c.mode,c.env.HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS]),[["receipt","1"],["send","2"]]);
 assert.equal(f.calls[0].env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_URL);
});
test("uncertain send stops without automatic replay or receipt",async()=>{
 const f=fixture({},"uncertain");assert.equal((await f.handler(req(signed(ts,project,secret,"send"),ts,"POST","send"))).status,502);assert.equal(f.calls.length,1);
});

test("signed receipt-only wake never attempts a send; mode substitution is rejected",async()=>{
 const f=fixture();const sig=signed(ts,project,secret,"receipt");assert.equal((await f.handler(req(sig,ts,"POST","send"))).status,401);assert.equal(f.calls.length,0);
 assert.equal((await f.handler(req(sig,ts,"POST","receipt"))).status,200);assert.deepEqual(f.calls.map(c=>c.mode),["receipt"]);
});

import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const cronSource=readFileSync(new URL("../supabase/candidates/private_chat_push_edge_cron_isolated_review_only.sql",import.meta.url),"utf8");
const schedule=cronSource.match(/SELECT cron\.schedule\('hoopcheck-private-chat-push-edge-isolated-v1','\* \* \* \* \*',\$job\$[\s\S]*?\$job\$\);/);
test("candidate is a single rollback-only signed cron statement",()=>{
 assert.ok(schedule);
 assert.equal(cronSource.split("$job$").length,3);
 assert.equal((cronSource.match(/ROLLBACK;/g)??[]).length,1);
 assert.match(cronSource,/ROLLBACK;\s*$/);
 assert.match(schedule[0],/decrypted_secret ~ '\^\[0-9a-f\]\{64\}\$'/);
 assert.match(schedule[0],/'x-hoopcheck-mode',mode/);
 assert.match(schedule[0],/mode\|\|':'\|\|ts/);
 assert.match(schedule[0],/hoopcheck_push_private\.eligible\(d\.notice_id,d\.device_id,d\.device_revision\)/);
});
test("exact cron job runs against fake HTTP transport in disposable CI PostgreSQL",{
 skip:process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_WORKFLOW!=="Private chat push offline acceptance"
},async()=>{
 const sql=`BEGIN;
 CREATE SCHEMA cron; CREATE SCHEMA net; CREATE SCHEMA vault;
 CREATE SCHEMA hoopcheck_push_private; CREATE SCHEMA extensions;
 CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
 CREATE TABLE cron.job(jobname text, schedule text, command text);
 CREATE FUNCTION cron.schedule(jobname text, schedule text, command text) RETURNS bigint LANGUAGE sql AS
 $$ INSERT INTO cron.job VALUES($1,$2,$3); SELECT 1::bigint $$;
 CREATE TABLE vault.decrypted_secrets(name text, decrypted_secret text);
 CREATE TABLE hoopcheck_push_private.config(singleton boolean,enabled boolean);
 CREATE TABLE hoopcheck_push_private.deliveries(notice_id uuid,device_id uuid,device_revision uuid,state text,attempts int,next_attempt timestamptz,lease_until timestamptz);
 CREATE FUNCTION hoopcheck_push_private.eligible(uuid,uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $3='00000000-0000-4000-8000-000000000001'::uuid $$;
 CREATE TABLE hoopcheck_push_private.provider_tickets(state text,next_check timestamptz,lease_until timestamptz);
 CREATE TABLE public.fixture_http(url text,headers jsonb,body jsonb,timeout_milliseconds int);
 CREATE FUNCTION net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS
 $$ INSERT INTO public.fixture_http VALUES($1,$2,$3,$4); SELECT 1::bigint $$;
 INSERT INTO vault.decrypted_secrets VALUES('hoopcheck_push_scheduler_isolated_v1',repeat('a',64));
 INSERT INTO hoopcheck_push_private.config VALUES(true,true);
 ${schedule[0]}
 CREATE FUNCTION public.fixture_run_cron() RETURNS void LANGUAGE plpgsql AS $$ BEGIN EXECUTE (SELECT command FROM cron.job); END $$;
 DO $$ BEGIN
  IF (SELECT count(*) FROM cron.job WHERE schedule='* * * * *')<>1 THEN RAISE EXCEPTION 'schedule wrong';END IF;
  PERFORM public.fixture_run_cron();
  IF EXISTS(SELECT FROM public.fixture_http) THEN RAISE EXCEPTION 'idle woke';END IF;
  INSERT INTO hoopcheck_push_private.deliveries VALUES(gen_random_uuid(),gen_random_uuid(),'00000000-0000-4000-8000-000000000002','queued',0,now()-interval '1 second',NULL);
  PERFORM public.fixture_run_cron();
  IF EXISTS(SELECT FROM public.fixture_http) THEN RAISE EXCEPTION 'ineligible queue woke';END IF;
  UPDATE hoopcheck_push_private.deliveries SET state='retry';
  PERFORM public.fixture_run_cron();
  IF EXISTS(SELECT FROM public.fixture_http) THEN RAISE EXCEPTION 'ineligible retry woke';END IF;
  UPDATE hoopcheck_push_private.deliveries SET device_revision='00000000-0000-4000-8000-000000000001',attempts=3;
  PERFORM public.fixture_run_cron();
  IF EXISTS(SELECT FROM public.fixture_http) THEN RAISE EXCEPTION 'exhausted attempt woke';END IF;
  UPDATE hoopcheck_push_private.deliveries SET attempts=0;
  PERFORM public.fixture_run_cron();
  IF (SELECT count(*) FROM public.fixture_http WHERE headers->>'x-hoopcheck-mode'='send')<>1 THEN RAISE EXCEPTION 'send wake wrong';END IF;
  UPDATE hoopcheck_push_private.config SET enabled=false;
  PERFORM public.fixture_run_cron();
  IF (SELECT count(*) FROM public.fixture_http)<>1 THEN RAISE EXCEPTION 'disabled send woke';END IF;
  INSERT INTO hoopcheck_push_private.provider_tickets VALUES('pending',now()-interval '1 second',NULL);
  PERFORM public.fixture_run_cron();
  IF (SELECT count(*) FROM public.fixture_http WHERE headers->>'x-hoopcheck-mode'='receipt')<>1 THEN RAISE EXCEPTION 'receipt wake wrong';END IF;
  UPDATE hoopcheck_push_private.config SET enabled=true;
  PERFORM public.fixture_run_cron();
  IF (SELECT count(*) FROM public.fixture_http WHERE headers->>'x-hoopcheck-mode'='both')<>1 THEN RAISE EXCEPTION 'both wake wrong';END IF;
  UPDATE hoopcheck_push_private.provider_tickets SET state='provider_received';
  UPDATE hoopcheck_push_private.deliveries SET state='leased',device_revision='00000000-0000-4000-8000-000000000002',lease_until=now()-interval '1 second';
  PERFORM public.fixture_run_cron();
  IF (SELECT count(*) FROM public.fixture_http WHERE headers->>'x-hoopcheck-mode'='send')<>2 THEN RAISE EXCEPTION 'ineligible expired lease recovery suppressed';END IF;
  UPDATE vault.decrypted_secrets SET decrypted_secret='invalid';
  PERFORM public.fixture_run_cron();
  IF (SELECT count(*) FROM public.fixture_http)<>4 THEN RAISE EXCEPTION 'bad key woke';END IF;
 END $$;
 SELECT jsonb_agg(to_jsonb(h)) FROM public.fixture_http h;
 ROLLBACK;`;
 // Fixed local disposable PostgreSQL service in this exact, named CI job, never
 // a project connection. The key and password are synthetic fixtures only.
 const run=spawnSync("psql",["-X","-h","127.0.0.1","-U","postgres","-d","fixture","-v","ON_ERROR_STOP=1","-A","-t","-q"],{
  input:sql,encoding:"utf8",timeout:20000,env:{PATH:process.env.PATH,PGPASSWORD:"fixture"}
 });
 assert.equal(run.status,0,run.stderr||String(run.error));
 const captured=JSON.parse(run.stdout.trim().split("\n").at(-1));
 assert.equal(captured.length,4);
 for(const row of captured){
  const h=row.headers,mode=h["x-hoopcheck-mode"],timestamp=h["x-hoopcheck-timestamp"];
  assert.equal(row.url,"https://"+project+".supabase.co/functions/v1/private-chat-push-scheduler");
  assert.deepEqual(row.body,{});
  assert.equal(row.timeout_milliseconds,50000);
  assert.deepEqual(Object.keys(h).sort(),["Content-Type","x-hoopcheck-mode","x-hoopcheck-signature","x-hoopcheck-timestamp"].sort());
  assert.equal(h["x-hoopcheck-signature"],signed(timestamp,project,secret,mode));
  const f=fixture();const handler=createPrivateChatScheduler({env,runBatch:async input=>{f.calls.push(input);return {outcome:"idle"};},now:()=>Number(timestamp)*1000});
  const response=await handler(req(h["x-hoopcheck-signature"],timestamp,"POST",mode));
  assert.equal(response.status,200);
 }
});

test("exact deployed held diagnostic validates locally without database or provider calls",async()=>{
 const readSource=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const asModule=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
 const provider=asModule(readSource("scripts/expo-private-chat-push-provider.mjs"));
 const worker=asModule(readSource("scripts/private-chat-push-worker.mjs").replace("./expo-private-chat-push-provider.mjs",provider));
 const runner=asModule(readSource("scripts/run-private-chat-push.mjs")
  .replace("./expo-private-chat-push-provider.mjs",provider)
  .replace("./private-chat-push-worker.mjs",worker));
 const handler=asModule(readSource("supabase/functions/private-chat-push-scheduler/handler.mjs"));
 const fakeClient=asModule("export const createClient=()=>{throw Error('Unexpected database client')};");
 const entry=asModule(readSource("supabase/functions/private-chat-push-scheduler/index-diagnostic.ts")
  .replace("npm:@supabase/supabase-js@2.76.1",fakeClient)
  .replace("../../../scripts/run-private-chat-push.mjs",runner)
  .replace("./handler.mjs",handler));
 const priorDeno=Object.getOwnPropertyDescriptor(globalThis,"Deno"),priorFetch=Object.getOwnPropertyDescriptor(globalThis,"fetch");
 let networkCalls=0,serve,fixtureEnv;
 Object.defineProperty(globalThis,"Deno",{configurable:true,value:{env:{toObject:()=>fixtureEnv},serve:fn=>{serve=fn;}}});
 Object.defineProperty(globalThis,"fetch",{configurable:true,writable:true,value:async()=>{networkCalls++;throw Error("Unexpected network");}});
 try{
  await import(entry);
  assert.equal(typeof serve,"function");
  const jwt=(role="service_role",ref=project)=>["e30",Buffer.from(JSON.stringify({role,ref})).toString("base64url"),"fake"].join(".");
  const baseline={...env,SUPABASE_SERVICE_ROLE_KEY:jwt(),HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:"synthetic-not-a-real-token"};
  const check=async(mode,changes,status,code,badHmac=false)=>{
   fixtureEnv={...baseline,...changes};
   const nowTimestamp=String(Math.floor(Date.now()/1000));
   const response=await serve(req(badHmac?"b".repeat(64):signed(nowTimestamp,project,secret,mode),nowTimestamp,"POST",mode));
   assert.equal(response.status,status);
   assert.deepEqual(await response.json(),{code});
  };
  await check("receipt",{},200,"configuration_validated_only");
  await check("receipt",{HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:""},503,"expo_token_format");
  await check("receipt",{SUPABASE_SERVICE_ROLE_KEY:jwt("anon")},503,"service_key_role");
  await check("receipt",{SUPABASE_SERVICE_ROLE_KEY:jwt("service_role","ucbdceaieyenljcwlhnj")},503,"service_key_project");
  await check("send",{},503,"receipt_only");
  await check("both",{},503,"receipt_only");
  await check("receipt",{},401,"unauthorized",true);
  await check("receipt",{HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_ENABLED:"false"},503,"held");
  assert.equal(networkCalls,0);
 }finally{
  if(priorDeno)Object.defineProperty(globalThis,"Deno",priorDeno);else delete globalThis.Deno;
  if(priorFetch)Object.defineProperty(globalThis,"fetch",priorFetch);else delete globalThis.fetch;
 }
});
