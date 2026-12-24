// Public hosted loopback fixture only. No remote project, credential or customer data.
import assert from "node:assert/strict";
import {createHash,createHmac,randomBytes,randomUUID} from "node:crypto";
import {constants} from "node:fs";
import {open,readFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {verifyGroupCountOnly} from "./verify-count-only-signed-delta.mjs";
import {verifyCommunityGroupSignedDelta} from "./verify-community-signed-delta.mjs";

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
 assert.ok(rest.length===0&&workspace?.startsWith("/")&&statusPath?.startsWith("/")&&/^hc-community-fixture-[0-9]{1,24}$/.test(project??""));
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
  ["/rest/v1/rpc/hoop_group_access_action","POST"],
  ...(process.env.HOOPCHECK_GROUP_FIXTURE_MODE==="count-only"?[["/rest/v1/rpc/hoop_group_member_activity","POST"],["/rest/v1/hoop_group_members","POST"]]:[])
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
  const allowedTables=/^\/rest\/v1\/(hoop_group_spaces|hoop_group_channels|hoop_group_posts)\?select=id&id=eq\.([a-f0-9-]+)$/;
  const t=allowedTables.exec(path);
  assert.ok(routes.get(path)===method||(method==="POST"&&mfaPath.test(path))||
    (method==="GET"&&t&&uuid.test(t[2])&&typeof token==="string"));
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

 begin("pinned community prerequisite sources");
 const pins=[
 ["migrations/20261122100346_hoopgroups_community_channels_v1_20261122.sql","6373f7a03743ab678ff05b9d6a6cec4681a0205b"],
 ["migrations/20261122100402_hoopgroups_community_owner_controls_v2_20261122.sql","cbaceacaded7cfcf10df3f36bb47bf2bcbf1476f"],
 ["candidates/hoopgroups_private_access_review_only.sql","ffd2093f8c61a3c7d2fc10026c1cdfa03ed55145"],
 ["candidates/appstore_deletion_account_freeze.sql","4cb4fe89fcd627fcba8e8355bc50c13cbd732f9b"],
 ["migrations/20261118162456_opted_in_mfa_enforcement.sql","452ba4dad37672739562128d76bf609e3769690e"]
 ];
 const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
 const checked=async([p,h])=>{const b=await readFile(join(workspace,"supabase",p));assert.equal(blob(b),h);return b.toString("utf8");};
 const [base,v2,privateDDL,freeze,mfa]=await Promise.all(pins.map(checked));
 // Reviewed projection is intentionally smaller than the full canonical schema.
 const approvedProjectionBlob="19be359e36ed1e56a23bb7b4ba77eb444fe9614c";
 assert.ok(typeof approvedProjectionBlob==="string"&&/^[a-f0-9]{40}$/.test(approvedProjectionBlob));
 const projection=await readFile(join(workspace,"scripts/fixtures/community-group/prerequisites.sql"));
 assert.equal(blob(projection),approvedProjectionBlob);
 const slice=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x);return s.slice(x,y);};
 assert.equal(sql("SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL;"),"3");
 assert.equal(sql("SELECT count(*) FROM pg_tables WHERE schemaname='public';"),"0");
 sql(projection.toString("utf8"));
 sql(slice(freeze,"CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.caller_not_frozen()","-- Existing policies remain unchanged."));
 sql(slice(mfa,"CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied()","-- Restrictive policies AND"));
 assert.equal(sql("SELECT md5(prosrc) FROM pg_proc WHERE oid='public.confirm_active_account_session()'::regprocedure"),"1e4288ad9b9d70031d5496f6c2e999b9");
 assert.equal(sql("SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_security.mfa_satisfied()'::regprocedure"),"a33b1ec1ad58e5d6539e8ba490b1392e");
 sql(base);sql(v2);sql(privateDDL);
 assert.equal(sql("SELECT count(*) FROM hoopcheck_group_access.config WHERE singleton AND NOT enabled;"),"1");
 assert.equal(sql("SELECT count(*) FROM public.hoop_group_posts;"),"0");
 // Fixture prerequisite: three exact synthetic profile FKs, one accepted contact,
 // and no other relationships. No on-line groups or external worker is touched.
 sql("INSERT INTO public.profiles(id,display_name,is_adult,moderation_status) VALUES "
    +ids.map((id,i)=>"('"+id+"','"+(i===0?"Pro Hooper":"Club Insider")+"',true,'normal')").join(","));
 sql("INSERT INTO public.player_contact_requests(requester_id,player_id,status) VALUES ('"+owner.id+"','"+member.id+"','accepted');");
 sql("NOTIFY pgrst, 'reload schema';");
 const rpc=async(who,name,data)=>{const r=await call("/rest/v1/rpc/"+name,{token:who?.token,data});return {status:r.status,data:await json(r)}};
 for(const p of [owner,member,outsider]){
  let valid=false;for(let i=0;i<12;i++){const c=await rpc(p,"confirm_active_account_session",{});if(c.status===200&&c.data===true){valid=true;break;}await new Promise(r=>setTimeout(r,750));}
  assert.ok(valid);
 }
 const fixtureMode=process.env.HOOPCHECK_GROUP_FIXTURE_MODE??"access";
 assert.ok(fixtureMode==="access"||fixtureMode==="count-only");
 if(fixtureMode==="count-only"){
  await verifyGroupCountOnly({sealed:true,origin,owner,member,outsider,low,workspace,checked,slice,sql,call,rpc});
 } else {
 const group=randomUUID(),channel=randomUUID(),post=randomUUID();
 const denied=await rpc(owner,"hoop_group_access_action",{p_action:"create_private_group",p_target:group,p_name:"Pro Hooper"});
 assert.equal(denied.status,403);assert.equal(denied.data?.code,"42501");
 assert.equal(sql("SELECT count(*) FROM public.hoop_group_spaces WHERE visibility='private'"),"0");
 assert.equal(sql("UPDATE hoopcheck_group_access.config SET enabled=true WHERE singleton AND NOT enabled RETURNING enabled;"),"t");
 try {
  const mfaDenied=await rpc(low,"hoop_group_access_action",{p_action:"create_private_group",p_target:group,p_name:"Pro Hooper"});
  assert.equal(mfaDenied.status,403);assert.equal(mfaDenied.data?.code,"42501");
  await verifyCommunityGroupSignedDelta({
   sealed:true,apiOrigin:origin,subjects:Object.fromEntries(Object.entries({owner,member,outsider}).map(([k,v])=>[k,{...v,sessionId:v.session}])),rpc,
   selectExact:async(w,table,id)=>{const r=await call("/rest/v1/"+table+"?select=id&id=eq."+id,{method:"GET",token:w.token});return {status:r.status,data:await json(r)};},
   produceApprovedFixturePost:async p=>{assert.equal(p.owner.id,owner.id);assert.equal(p.channel,channel);assert.equal(p.id,post);assert.equal(p.body,"Club Insider");sql("INSERT INTO public.hoop_group_posts(id,channel_id,author_id,body,moderation_status) VALUES ('"+post+"','"+channel+"','"+owner.id+"','Club Insider','approved');");},
   setBlock:async(a,b,on)=>{assert.equal(a,member.id);assert.equal(b,owner.id);sql(on?"INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES ('"+a+"','"+b+"');":"DELETE FROM public.user_blocks WHERE blocker_id='"+a+"' AND blocked_id='"+b+"';");},
   revokeSession:async who=>{assert.equal(who.sessionId,owner.session);sql("DELETE FROM auth.sessions WHERE id='"+owner.session+"' AND user_id='"+owner.id+"';");}
  },{group,channel,post});
 } finally {assert.equal(sql("UPDATE hoopcheck_group_access.config SET enabled=false WHERE singleton AND enabled RETURNING enabled;"),"f");}
 console.log("Scoped signed community HoopGroups fixture passed; not canonical production parity.");
 }
} catch {
 console.error("Synthetic signed private-group fixture stopped at "+stage+"; HTTP="+safeStatus+"; failure="+safeFailure+". No secret or payload logged.");
 process.exitCode=1;
}
