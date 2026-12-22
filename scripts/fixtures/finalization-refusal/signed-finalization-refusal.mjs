// Public hosted loopback fixture only. No remote project, credential or customer data.
import assert from "node:assert/strict";
import {createHash,createHmac,randomBytes,randomUUID} from "node:crypto";
import {constants} from "node:fs";
import {open,readFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {join} from "node:path";

let stage="input", safeStatus="none", safeFailure="none";
const begin=name=>{stage=name;safeStatus="none";safeFailure="none";};
const knownAuthCodes=new Set([
 "validation_failed","invalid_credentials","email_not_confirmed","email_address_invalid",
 "mfa_totp_enroll_not_enabled","mfa_totp_verify_not_enabled","mfa_verification_failed",
 "mfa_factor_not_found","mfa_challenge_expired","mfa_ip_address_mismatch",
 "mfa_factor_name_conflict","mfa_verified_factor_exists","over_request_rate_limit",
 "over_email_send_rate_limit","session_not_found","bad_jwt","unexpected_failure",
 "42501","PGRST202"
]);
try {
 const [workspace,statusPath,project,...rest]=process.argv.slice(2);
 assert.ok(rest.length===0&&workspace?.startsWith("/")&&statusPath?.startsWith("/")&&/^hc-finalization-fixture-[0-9]{1,24}$/.test(project??""));
 const statusFile=await open(statusPath,constants.O_RDONLY|constants.O_NOFOLLOW);
 let status;
 try {
  const f=await statusFile.stat();
  assert.ok(f.isFile()&&f.uid===process.getuid()&&(f.mode&0o777)===0o600&&f.size>0&&f.size<16000);
  status=JSON.parse(await statusFile.readFile("utf8"));
 } finally {await statusFile.close();}
 const origin=status.API_URL??status.api?.url,pub=status.ANON_KEY??status.auth?.anon_key,svc=status.SERVICE_ROLE_KEY??status.auth?.service_role_key;
 assert.equal(origin,"http://127.0.0.1:54321");
 assert.ok(typeof pub==="string"&&typeof svc==="string"&&pub!==svc&&pub.length<4096&&svc.length<4096);
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
 const mfaPath=new RegExp("^/auth/v1/factors/"+uuid.source.slice(1,-1)+"/(challenge|verify)$");
 const routes=new Map([
  ["/auth/v1/admin/users","POST"],["/auth/v1/token?grant_type=password","POST"],["/auth/v1/user","GET"],["/auth/v1/factors","POST"],
  ["/rest/v1/rpc/confirm_active_account_session","POST"],
  ["/auth/v1/logout?scope=global","POST"]
 ]);
 const sql=(source)=>{
  const r=spawnSync("docker",["exec","-i","supabase_db_"+project,"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],
   {input:source,encoding:"utf8",timeout:25000,maxBuffer:300000});
  if(r.status!==0)throw Error("local SQL did not pass");
  return r.stdout.trim();
 };
 // Enrollment includes a potentially large generated SVG; no other response
 // may use this larger bounded allowance. No QR data is printed or retained.
 const json=async(r,limit=95000)=>{
  const reader=r.body?.getReader();assert.ok(reader);
  const chunks=[];let size=0;
  try{for(;;){const n=await reader.read();if(n.done)break;if((size+=n.value.byteLength)>limit){safeFailure="response-size-limit";throw Error("body limit");}chunks.push(n.value);}}
  finally{void reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 };
 const call=async(path,{token,admin=false,method="POST",data}={})=>{
  assert.ok(routes.get(path)===method||(method==="POST"&&mfaPath.test(path)));
  assert.equal(admin,path==="/auth/v1/admin/users");
  const u=new URL(path,origin);assert.equal(u.origin,origin);
  assert.equal(u.pathname+u.search,path);assert.ok(!u.hash&&!u.username&&!u.password);
  const r=await fetch(u,{method,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
   headers:{apikey:admin?svc:pub,Authorization:"Bearer "+(admin?svc:token??pub),Accept:"application/json","Content-Type":"application/json"},
   ...(data===undefined?{}:{body:JSON.stringify(data)})});
  assert.equal(r.url,u.href);return r;
 };
 const expectJson=async(r,statuses=[200],limit=95000)=>{
  safeStatus=String(r.status);
  if(!statuses.includes(r.status)){
   safeFailure="http-error";
   try{
    const data=await json(r);
    if(knownAuthCodes.has(data?.error_code??data?.code))safeFailure=data.error_code??data.code;
   }catch{/* Keep bounded, static failure diagnostics. */}
   throw Error("unexpected response status");
  }
  return json(r,limit);
 };
 const identity=async(token,id,aal)=>{
  begin("verify signed "+aal+" identity");
  assert.ok(typeof token==="string"&&token.split(".").length===3);
  const verified=await expectJson(await call("/auth/v1/user",{token,method:"GET"}));
  assert.ok(verified.id===id&&verified.email_confirmed_at&&verified.email.endsWith("@fixture.invalid"));
  const payload=JSON.parse(Buffer.from(token.split(".")[1],"base64url"));
  assert.ok(payload.sub===id&&payload.role==="authenticated"&&payload.aal===aal&&uuid.test(payload.session_id??""));
  return {id,token,session:payload.session_id};
 };
 const create=async label=>{
  const email=label+"."+randomBytes(8).toString("hex")+"@fixture.invalid";
  const password="Grp!"+randomBytes(22).toString("base64url")+"Z9";
  begin("create synthetic "+label);
  const created=await expectJson(await call("/auth/v1/admin/users",{admin:true,data:{email,password,email_confirm:true}}),[200,201]);
  const id=created.id??created.user?.id;assert.ok(uuid.test(id??""));
  const login=async()=>{
   begin("password sign-in "+label);
   const sign=await expectJson(await call("/auth/v1/token?grant_type=password",{data:{email,password}}));
   assert.equal(sign.user?.id,id);
   return identity(sign.access_token,id,"aal1");
  };
  return {id,login};
 };
 function totp(secret) {
  assert.match(secret,/^[A-Z2-7]{16,128}$/i);
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let acc=0,bits=0;const bytes=[];
  for(const c of secret.toUpperCase()){acc=(acc<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;bytes.push((acc>>bits)&255);}}
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const h=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(),off=h[19]&15;
  return String((h.readUInt32BE(off)&0x7fffffff)%1000000).padStart(6,"0");
 }
 begin("fresh local auth database");
 assert.match(sql("SHOW server_version_num;"),/^17[0-9]{4}$/);
 assert.equal(sql("SELECT count(*) FROM auth.users;"),"0");
 const account=await create("owner"),invitee=await create("invitee"),stranger=await create("outsider");
 const initial=await account.login(),member=await invitee.login(),outsider=await stranger.login();
 begin("TOTP enrollment");
 const factor=await expectJson(await call("/auth/v1/factors",{token:initial.token,data:{factor_type:"totp",friendly_name:"Fixture factor"}}),[200,201],512*1024);
 assert.ok(uuid.test(factor.id??"")&&typeof factor.totp?.secret==="string");
 // Avoid a code generated on the last seconds of the period.
 if(Date.now()%30000>27000)await new Promise(resolve=>setTimeout(resolve,31000-Date.now()%30000));
 const factorPath="/auth/v1/factors/"+factor.id;
 begin("TOTP challenge");
 const challenge=await expectJson(await call(factorPath+"/challenge",{token:initial.token,data:{}}),[200,201]);
 assert.ok(uuid.test(challenge.id??""));
 begin("TOTP verification");
 const elevated=await expectJson(await call(factorPath+"/verify",{token:initial.token,data:{challenge_id:challenge.id,code:totp(factor.totp.secret)}}));
 const owner=await identity(elevated.access_token,account.id,"aal2");
 const low=await account.login();
 begin("distinct MFA and ordinary sessions");
 assert.notEqual(low.session,owner.session);
 const ids=[owner.id,member.id,outsider.id];assert.equal(new Set(ids).size,3);
 begin("fresh exact SQL");
 const pins={
 "candidates/appstore_deletion_account_freeze.sql":"4cb4fe89fcd627fcba8e8355bc50c13cbd732f9b",
 "migrations/20261118162456_opted_in_mfa_enforcement.sql":"452ba4dad37672739562128d76bf609e3769690e",
 "migrations/20261106190000_add_account_deletion_requests.sql":"358ff0b20c060c39013b7b15df86b666fe75cb82",
 "candidates/appstore_deletion_worker_state.sql":"d86bea367d2caf72eeb4c7b26e185b67c92f499c",
 "candidates/appstore_deletion_completion_delivery.sql":"a1c02cbb419c755c0d4ef2c254e17c66c6242bb7",
 "candidates/appstore_deletion_finalization_fence_review_only.sql":"0521ba1bf6975bfb1037fc11930d1c045f0eb908"
 };
 const read=async p=>{const b=await readFile(join(workspace,"supabase",p));assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),pins[p]);return b.toString("utf8");};
 const slice=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x);return s.slice(x,y);};
 const [freeze,mfa,requestSource,worker,delivery,finalization]=await Promise.all([
  "candidates/appstore_deletion_account_freeze.sql","migrations/20261118162456_opted_in_mfa_enforcement.sql",
  "migrations/20261106190000_add_account_deletion_requests.sql","candidates/appstore_deletion_worker_state.sql",
  "candidates/appstore_deletion_completion_delivery.sql","candidates/appstore_deletion_finalization_fence_review_only.sql"
 ].map(read));
 const freezeService=freeze.indexOf("-- Only the worker holding the exact approved request and step may freeze.");
 assert.ok(freezeService>0);
 sql(`
 DO $f$ BEGIN
  IF current_database()<>'postgres' OR current_user<>'postgres'
  OR EXISTS(SELECT FROM pg_tables WHERE schemaname='public')
  OR (SELECT count(*) FROM auth.users)<>3
  OR (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL AND id IN ('${ids.join("','")}'))<>3
  OR (SELECT count(*) FROM auth.mfa_factors WHERE user_id='${owner.id}' AND status='verified')<>1
  THEN RAISE EXCEPTION 'fresh synthetic database required'; END IF;
 END $f$;
 CREATE SCHEMA hoopcheck_security;
 CREATE SCHEMA hoopcheck_deletion_private;
 GRANT USAGE ON SCHEMA hoopcheck_security TO authenticated;

 ${slice(requestSource,"create table if not exists public.account_deletion_requests (",'drop policy if exists "Users can read their own deletion request"')}
 ${slice(freeze,"CREATE TABLE IF NOT EXISTS hoopcheck_deletion_private.frozen_accounts(","-- Check only the caller's own JWT identity")}
 ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON public.account_deletion_requests FROM PUBLIC,anon,authenticated,service_role;
 ${slice(freeze,"CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.caller_not_frozen()","-- Existing policies remain unchanged.")}
 ${slice(mfa,"CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied()","-- Restrictive policies AND")}
 `);
 sql(worker);sql(freeze.slice(freezeService));sql(delivery);sql(finalization);
 sql("NOTIFY pgrst, 'reload schema';");
 begin("active signed sessions");
 const rpc=(who,name,data={})=>call("/rest/v1/rpc/"+name,{token:who?.token,data});
 const readRpc=async(who,name,data)=>expectJson(await rpc(who,name,data));
 let ready=false;
 for(let i=0;i<12;i++){
  const r=await rpc(owner,"confirm_active_account_session");
  if(r.status===200&&await json(r)===true){ready=true;break;}
  void r.body?.cancel().catch(()=>{});await new Promise(resolve=>setTimeout(resolve,750));
 }
 assert.ok(ready);
 for(const who of [low,member,outsider])assert.equal(await readRpc(who,"confirm_active_account_session"),true);
 const request=randomUUID(),policy="fixture-v1";
 const serviceSql=q=>sql(`BEGIN; SET LOCAL ROLE service_role; SET LOCAL request.jwt.claims='{"role":"service_role"}'; ${q} COMMIT;`);
 sql(`INSERT INTO public.account_deletion_requests(id,user_id,scheduled_for) VALUES('${request}','${owner.id}',now()-interval '1 minute');
 INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version) VALUES('${request}','${policy}');`);
 assert.equal(serviceSql("SELECT count(*) FROM public.claim_account_deletion_worker();"),"0");
 sql(`UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true,policy_version='${policy}' WHERE singleton;`);
 const [rid,who,fence,version,prior]=serviceSql("SELECT request_id,owner_id,fence,policy_version,completed FROM public.claim_account_deletion_worker();").split("|");
 assert.equal(rid,request);assert.equal(who,owner.id);assert.match(fence,uuid);assert.equal(prior,"{}");assert.equal(version,policy);
 const tuple=`'${request}','${owner.id}','${fence}'`;
 const ck=step=>assert.equal(serviceSql(`SELECT public.checkpoint_account_deletion_worker(${tuple},'${step}','fixture_input_only');`),"t");

 ck("approve_scope");
 ck("capture_completion_contact");
 assert.equal(serviceSql(`SELECT public.freeze_approved_deletion_account(${tuple});`),"t");
 ck("freeze_account_writes");
 begin("genuine global signout of disposable owner");
 assert.match(sql(`SELECT count(*) FROM auth.sessions WHERE user_id='${owner.id}';`),/^[1-9][0-9]*$/);
 const logout=await call("/auth/v1/logout?scope=global",{token:owner.token});
 assert.ok([200,204].includes(logout.status));await logout.body?.cancel();
 assert.equal(sql(`SELECT
  (SELECT count(*) FROM auth.users WHERE id='${owner.id}'),
  (SELECT count(*) FROM auth.sessions WHERE user_id='${owner.id}');`),"1|0");
 assert.equal(await readRpc(owner,"confirm_active_account_session"),false);
 assert.equal(await readRpc(outsider,"confirm_active_account_session"),true);
 for(const step of ["revoke_sessions","preserve_lawful_billing_records","revoke_apple_authorizations",
  "remove_user_media","remove_or_anonymize_user_data","delete_auth_identity","verify_erasure"])ck(step);
 begin("actual contact action refuses surviving Auth");
 assert.equal(serviceSql(`DO $guard$ BEGIN
  BEGIN
   PERFORM public.account_deletion_completion_action(${tuple},'begin');
   RAISE EXCEPTION 'Contact unexpectedly allowed';
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'Auth identity remains' THEN RAISE; END IF;
  END;
 END $guard$;
 SELECT 1;`),"1");
 ck("notify_completion");ck("remove_completion_contact");
 assert.equal(serviceSql(`SELECT public.assert_account_deletion_worker(${tuple});`),"t");
 assert.equal(sql(`SELECT next_step FROM hoopcheck_deletion_private.worker_state WHERE request_id='${request}';`),"13");
 begin("finalizer refuses surviving Auth despite scrub-shaped fixture");
 assert.equal(sql(`BEGIN;
 INSERT INTO hoopcheck_deletion_private.completion_delivery(request_id,delivered_at,scrubbed_at) VALUES('${request}',now(),now());
 SET LOCAL ROLE service_role; SET LOCAL request.jwt.claims='{"role":"service_role"}';
 SELECT public.complete_account_deletion_worker(${tuple});
 RESET ROLE;
 SELECT status,completed_at IS NULL FROM public.account_deletion_requests WHERE id='${request}';
 ROLLBACK;`),"f\nprocessing|t");
 assert.equal(sql(`SELECT count(*) FROM hoopcheck_deletion_private.completion_delivery WHERE request_id='${request}';`),"0");
 assert.equal(sql("UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false,policy_version=NULL WHERE singleton AND worker_enabled RETURNING worker_enabled;"),"f");
 console.log("Disposable finalization refusal after genuine signout passed; no identity or provider effects.");
} catch {
 console.error("Synthetic signed finalization fixture stopped at "+stage+"; HTTP="+safeStatus+"; failure="+safeFailure+". No secret or payload logged.");
 process.exitCode=1;
}
