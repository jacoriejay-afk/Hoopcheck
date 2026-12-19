import assert from "node:assert/strict";
import {createHash,createHmac,randomBytes} from "node:crypto";
import {spawn} from "node:child_process";

const endpoint="http://127.0.0.1:55438";
const b64=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

/** Optional in the disposable Postgres runner. The connection, fake users,
 * signed claims and keys never refer to any production account or server. */
export async function exerciseSignedInlineTransport({binary,db,exec,u}){
 const [fixture]=await exec("select current_database() name");
 assert.equal(fixture.name,"comment_journal_fixture");
 await db.exec(`
  RESET ROLE;
  CREATE ROLE attachment_fixture_authenticator NOINHERIT LOGIN PASSWORD 'disposable_hoopcheck_only';
  GRANT anon,authenticated,service_role TO attachment_fixture_authenticator;
  CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $jwt$
    SELECT COALESCE(NULLIF(current_setting('request.jwt.claims',true),'')::jsonb,
      jsonb_build_object('session_id',current_setting('fixture.session',true))) $jwt$;
  CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $uid$
    SELECT COALESCE(NULLIF(auth.jwt()->>'sub',''),NULLIF(current_setting('fixture.actor',true),''))::uuid $uid$;
  CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $aal$
    SELECT COALESCE(auth.jwt()->>'aal'='aal2',current_setting('fixture.mfa',true)='yes') $aal$;
  CREATE FUNCTION public.comment_attachment_fixture_prerequest() RETURNS void LANGUAGE plpgsql AS $ctx$
    BEGIN PERFORM set_config('fixture.viewer','yes',true);
      PERFORM set_config('fixture.active','yes',true);
    END $ctx$;
  REVOKE ALL ON FUNCTION public.comment_attachment_fixture_prerequest() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION public.comment_attachment_fixture_prerequest() TO anon,authenticated,service_role;
  UPDATE hoopcheck_comment_attachment_private.inline_limits
    SET accepted=true, account_max=20971520,total_max=268435456;
 `);
 const signKey=randomBytes(32).toString("hex");
 const jwt=(sub,session,role="authenticated",aal="aal2")=>{
  const input=b64({alg:"HS256",typ:"JWT"})+"."+b64({sub,session_id:session,role,aal,aud:"hc-fixture",exp:Math.floor(Date.now()/1000)+300});
  return input+"."+createHmac("sha256",signKey).update(input).digest("base64url");
 };
 const proc=spawn(binary,[],{
  env:{PATH:process.env.PATH,HOME:process.env.HOME, PGRST_DB_URI:"postgresql://attachment_fixture_authenticator:disposable_hoopcheck_only@127.0.0.1:55437/comment_journal_fixture",PGRST_DB_SCHEMAS:"public",PGRST_DB_ANON_ROLE:"anon",PGRST_SERVER_HOST:"127.0.0.1",PGRST_SERVER_PORT:"55438",PGRST_JWT_SECRET:signKey,PGRST_JWT_AUD:"hc-fixture",PGRST_DB_PRE_REQUEST:"public.comment_attachment_fixture_prerequest"},
  stdio:["ignore","ignore","pipe"],
 });
 let processError;
 proc.on("error",error=>{processError=error;});
 let diagnostic="";
 proc.stderr.on("data",data=>{if(diagnostic.length<1200)diagnostic+=String(data);});
 const rpc=async(op,token,args)=>{
  const response=await fetch(endpoint+"/rpc/hoopfeed_comment_attachment_"+op,{method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(args??{}),signal:AbortSignal.timeout(4000),redirect:"error"});
  return {status:response.status,result:await response.json()};
 };
 let comment;
 try{
  let ready=false;
  for(let i=0;i<35;i++){
    if(processError)throw processError;
    if(proc.exitCode!==null)break;
    try{if((await fetch(endpoint+"/",{signal:AbortSignal.timeout(1000),redirect:"error"})).ok){ready=true;break;}}catch{}
    await delay(250);
  }
  assert.ok(ready, "Disposable PostgREST did not start: "+diagnostic.replaceAll(signKey,"[test signing key]"));
  const actor=jwt(u(1),u(21));
  const otherSession=jwt(u(1),u(22));
  const worker=jwt(u(91),u(92),"service_role");
  const lowAssurance=jwt(u(1),u(21),"authenticated","aal1");
  const post=u(5),parent=u(10),request=u(350);
  const media=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mNk+M/wHwAF/gL+9q7lgAAAAABJRU5ErkJggg==","base64");
  const body="Verified signed attachment.";
  const payload={p_request:request,p_post:post,p_parent:parent,p_sha:sha("scoped fixture request")};
  assert.equal((await rpc("admit",lowAssurance,payload)).result[0].outcome,"denied");
  const admitted=await Promise.all([rpc("admit",actor,payload),rpc("admit",actor,payload)]);
  assert.deepEqual(admitted.map(v=>v.status),[200,200]);
  assert.deepEqual(admitted.map(v=>v.result[0].outcome).sort(),["admitted","existing"]);
  const admission=admitted[0].result[0].admission_id,proof=u(351);
  assert.equal(admitted[1].result[0].admission_id,admission);
  const binding={p_owner:u(1),p_admission:admission,p_submitted_sha:payload.p_sha,p_canonical_sha:sha(media),p_media_type:"image/png",p_proof:proof};
  assert.ok((await rpc("inline_claim",actor,binding)).status>=400,"Viewer cannot use moderation worker privileges");
  assert.equal((await rpc("inline_claim",worker,binding)).result[0].outcome,"claimed");
  assert.equal((await rpc("inline_record_text",worker,{p_owner:u(1),p_admission:admission,p_proof:proof,p_text_sha:sha(body)})).result,true);
  const publish={p_post:post,p_parent:parent,p_admission:admission,p_submission_sha:payload.p_sha,p_text:body,p_bytes:media.toString("base64")};
  assert.equal((await rpc("inline_publish",otherSession,publish)).result,null);
  assert.equal((await rpc("inline_publish",actor,{...publish,p_bytes:null})).result,null);
  const lookup={p_post:post,p_parent:parent,p_request:request};
  assert.deepEqual((await rpc("inline_lookup",actor,lookup)).result,[{status:"pending",comment_id:null}]);
  assert.deepEqual((await rpc("inline_lookup",otherSession,lookup)).result,[]);
  assert.deepEqual((await rpc("inline_lookup",actor,{...lookup,p_parent:null})).result,[]);
  const saved=await Promise.all([rpc("inline_publish",actor,publish),rpc("inline_publish",actor,publish)]);
  assert.deepEqual(saved.map(v=>v.status),[200,200]);
  comment=saved[0].result;
  assert.equal(saved[1].result,comment,"Two signed requests can publish only one comment");
  const [{n}]=await exec("select count(*)::int n from public.feed_post_comments where author_id=$1 and post_id=$2 and body=$3",[u(1),post,body]);
  assert.equal(n,1);
  assert.match(comment,/^[0-9a-f-]{36}$/);
  assert.equal((await rpc("inline_publish",actor,{...publish,p_bytes:null})).result,comment);
  assert.deepEqual((await rpc("inline_lookup",actor,lookup)).result,[{status:"committed",comment_id:comment}]);
  const same={p_post:post,p_comment:comment};
  assert.equal((await rpc("inline_read",actor,same)).result[0].media_base64.replace(/\s/g,""),media.toString("base64"));
  assert.deepEqual((await rpc("inline_read",lowAssurance,same)).result,[]);
  assert.deepEqual((await rpc("inline_read",actor,{...same,p_post:u(6)})).result,[]);
  assert.ok((await rpc("inline_read",null,same)).status>=400);
  await exec("delete from public.feed_post_comments where id=$1",[comment]);
  assert.deepEqual((await rpc("inline_read",actor,same)).result,[]);
  assert.deepEqual((await rpc("inline_lookup",actor,lookup)).result,[]);
  assert.equal((await rpc("inline_publish",actor,{...publish,p_bytes:null})).result,null);
  console.log("PASS signed loopback HTTP transport, same-actor retry and deletion");
 }finally{
  proc.kill();
  if(comment)await exec("delete from public.feed_post_comments where id=$1",[comment]);
  await db.exec("UPDATE hoopcheck_comment_attachment_private.inline_limits SET accepted=false;");
 }
}
