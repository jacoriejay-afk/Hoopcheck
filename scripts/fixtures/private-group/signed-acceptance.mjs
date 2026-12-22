// Public hosted loopback fixture only. No remote project, credential or customer data.
import assert from "node:assert/strict";
import {createHmac,randomBytes,randomUUID} from "node:crypto";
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
 assert.ok(rest.length===0&&workspace?.startsWith("/")&&statusPath?.startsWith("/")&&/^hc-group-fixture-[0-9]{1,24}$/.test(project??""));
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
  ...["confirm_active_account_session","hoopchat_private_groups","hoopchat_report_private_group_message",
   ...["create","send","invite","respond","messages","manage","members","read"].map(x=>"hoopchat_private_group_"+x)].map(x=>["/rest/v1/rpc/"+x,"POST"])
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
 const read=p=>readFile(join(workspace,"supabase",p),"utf8");
 const slice=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x);return s.slice(x,y);};
 const [freeze,mfa,groups,report]=await Promise.all([
  "candidates/appstore_deletion_account_freeze.sql","migrations/20261118162456_opted_in_mfa_enforcement.sql",
  "candidates/hoopchat_private_groups_review_only.sql","candidates/hoopchat_private_group_reporting_review_only.sql"].map(read));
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
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY,display_name text,is_adult boolean,moderation_status text);
 CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
 CREATE TABLE public.player_contact_requests(requester_id uuid,player_id uuid,status text);
 CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
 CREATE TABLE public.support_tickets(id uuid PRIMARY KEY,requester_id uuid,subject text,category text,priority text,description text,created_at timestamptz DEFAULT clock_timestamp());
 ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.player_contact_requests ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON public.profiles,public.user_blocks,public.player_contact_requests,public.account_deletion_requests,public.support_tickets FROM PUBLIC,anon,authenticated,service_role;
 ${slice(freeze,"CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.caller_not_frozen()","-- Existing policies remain unchanged.")}
 ${slice(mfa,"CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied()","-- Restrictive policies AND")}
 INSERT INTO public.profiles VALUES ('${owner.id}','Pro Hooper',true,'normal'),('${member.id}','Club Insider',true,'normal'),('${outsider.id}','Pro Hooper',true,'normal');
 INSERT INTO public.player_contact_requests VALUES ('${owner.id}','${member.id}','accepted');
 `);
 sql(groups);sql(report);
 assert.equal(sql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_private_group' AND c.relkind='r' AND (not c.relrowsecurity OR has_table_privilege('authenticated',c.oid,'SELECT') OR has_table_privilege('anon',c.oid,'SELECT') OR has_table_privilege('service_role',c.oid,'SELECT'));"),"0");
 assert.equal(sql("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.proname LIKE 'hoopchat_private_group%' OR p.proname='hoopchat_report_private_group_message') AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE') OR NOT has_function_privilege('authenticated',p.oid,'EXECUTE'));"),"0");
 sql("NOTIFY pgrst, 'reload schema';");
 begin("active signed sessions");
 const rpc=(who,name,data={})=>call("/rest/v1/rpc/"+name,{token:who?.token,data});
 const readRpc=async(who,name,data)=>expectJson(await rpc(who,name,data));
 const denied=async(who,name,data)=>{
  const r=await rpc(who,name,data);assert.ok([401,403].includes(r.status));assert.equal((await json(r)).code,"42501");
 };
 let ready=false;
 for(let i=0;i<12;i++){
  const r=await rpc(owner,"confirm_active_account_session");
  if(r.status===200&&await json(r)===true){ready=true;break;}
  void r.body?.cancel().catch(()=>{});await new Promise(resolve=>setTimeout(resolve,750));
 }
 assert.ok(ready);
 for(const who of [low,member,outsider])assert.equal(await readRpc(who,"confirm_active_account_session"),true);
 const group=randomUUID(),old=randomUUID(),recent=randomUUID(),reportId=randomUUID(),args={p_group_id:group};
 const list="hoopchat_private_groups",gr=name=>"hoopchat_private_group_"+name;
 begin("MFA and privacy");
 await denied(null,list);await denied(low,list);
 assert.deepEqual(await readRpc(owner,list),{groups:[],invitations:[]});
 await denied(low,gr("create"),{...args,p_name:"Pro Hooper"});
 assert.equal(await readRpc(owner,gr("create"),{...args,p_name:"Pro Hooper"}),group);
 assert.equal(await readRpc(owner,gr("send"),{...args,p_message_id:old,p_body:"Pro Hooper"}),true);
 await denied(owner,gr("invite"),{...args,p_user_id:outsider.id});
 assert.equal(await readRpc(owner,gr("invite"),{...args,p_user_id:member.id}),true);
 assert.deepEqual(await readRpc(outsider,list),{groups:[],invitations:[]});
 await denied(outsider,gr("messages"),args);await denied(member,gr("messages"),args);
 await denied(outsider,gr("members"),args);await denied(member,gr("members"),args);
 await denied(member,gr("send"),{...args,p_message_id:randomUUID(),p_body:"Club Insider"});
 assert.ok((await readRpc(member,list)).invitations.some(i=>i.group_id===group));
 begin("consent and history");
 assert.equal(await readRpc(member,gr("respond"),{...args,p_accept:true}),true);
 assert.deepEqual((await readRpc(member,gr("messages"),args)).messages,[]);
 const send={...args,p_message_id:recent,p_body:"Club Insider"};
 for(let i=0;i<2;i++)assert.equal(await readRpc(owner,gr("send"),send),true);
 const messages=(await readRpc(member,gr("messages"),args)).messages;
 assert.ok(messages.length===1&&messages[0].id===recent&&messages[0].body==="Club Insider");
 assert.equal(sql("SELECT count(*) FROM hoopcheck_private_group.messages WHERE id='"+recent+"';"),"1");
 begin("mutual blocking and report privacy");
 const reply=randomUUID();
 assert.equal(await readRpc(member,gr("send"),{...args,p_message_id:reply,p_body:"Pro Hooper"}),true);
 assert.ok((await readRpc(owner,gr("messages"),args)).messages.some(m=>m.id===reply));
 sql("INSERT INTO public.user_blocks VALUES ('"+owner.id+"','"+member.id+"');");
 assert.ok(!(await readRpc(owner,gr("messages"),args)).messages.some(m=>m.id===reply));
 assert.ok(!(await readRpc(member,gr("messages"),args)).messages.some(m=>m.id===recent));
 await denied(member,"hoopchat_report_private_group_message",{p_group:group,p_message:recent,p_report:randomUUID(),p_reason:"Disposable permission check"});
 sql("DELETE FROM public.user_blocks WHERE blocker_id='"+owner.id+"' AND blocked_id='"+member.id+"';");
 begin("report privacy and removal");
 const reportArgs={p_group:group,p_message:recent,p_report:reportId,p_reason:"Disposable permission check"};
 await denied(outsider,"hoopchat_report_private_group_message",{...reportArgs,p_report:randomUUID()});
 for(let i=0;i<2;i++)assert.equal(await readRpc(member,"hoopchat_report_private_group_message",reportArgs),reportId);
 assert.equal(sql("SELECT count(*) FROM public.support_tickets WHERE id='"+reportId+"' AND requester_id='"+member.id+"' AND description NOT LIKE '%Club Insider%';"),"1");
 assert.equal(await readRpc(owner,gr("manage"),{...args,p_user_id:member.id,p_action:"remove"}),true);
 await denied(member,gr("messages"),args);
 await denied(member,gr("send"),{...args,p_message_id:randomUUID(),p_body:"Club Insider"});
 await denied(member,"hoopchat_report_private_group_message",{...reportArgs,p_report:randomUUID()});
 assert.deepEqual(await readRpc(member,list),{groups:[],invitations:[]});
 console.log("Disposable signed private-group acceptance: genuine sessions, real MFA, consent, history boundary, exact-once send/report, removal and privacy passed.");
} catch {
 console.error("Synthetic signed private-group fixture stopped at "+stage+"; HTTP="+safeStatus+"; failure="+safeFailure+". No secret or payload logged.");
 process.exitCode=1;
}
