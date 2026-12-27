import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHmac,createCipheriv,randomBytes} from 'node:crypto';
import {verifyCompletionDelivered,attestCompletionDelivered,handleCompletionDelivered,completionSender,completionSubject,completionTag} from '../lib/server/account-deletion-resend-delivery.mjs';
import {createCompletionEffects} from '../lib/server/account-deletion-orchestrator.ts';
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??'@electric-sql/pglite');
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),ref='oibsppyngtbfaitlxlvl',req='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222',fence='33333333-3333-4333-8333-333333333333',provider='44444444-4444-4444-8444-444444444444',wrong='55555555-5555-4555-8555-555555555555',policy='hoopcheck-deletion-v1-owner-approved',email='fixture@example.invalid',svixKey=Buffer.alloc(24,19),attestationKey=Buffer.alloc(32,37),dataKey=Buffer.alloc(32,71),secret='whsec_'+svixKey.toString('base64');
const labels=['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent','arena_and_approved_relational_erasure_verified','auth_absence_verified','arena_and_approved_account_absence_verified'];
const event=(tag,now=Date.now(),over={})=>({type:'email.delivered',created_at:new Date(now).toISOString(),data:{email_id:provider,from:completionSender,to:[email],subject:completionSubject,created_at:new Date(now-1000).toISOString(),tags:{[completionTag]:tag},...over}});
const signed=(body,now=Date.now(),id='msg_fixture0123456789')=>{const raw=Buffer.from(JSON.stringify(body)),ts=String(Math.floor(now/1000));const mac=createHmac('sha256',svixKey).update(id+'.'+ts+'.').update(raw).digest('base64');const headers=new Headers({'content-type':'application/json','svix-id':id,'svix-timestamp':ts,'svix-signature':'v1,'+mac});return {raw,headers};};
const wire=(body,now,id)=>{const {raw,headers}=signed(body,now,id);return new Request('https://fixture.invalid/api/webhooks/account-deletion-resend',{method:'POST',headers,body:raw});};
const env={HOOPCHECK_D5_SIGNED_DELIVERY_WEBHOOK_ENABLED:'true',ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:'https://'+ref+'.supabase.co',ACCOUNT_DELETION_APPROVED_POLICY_VERSION:policy,ACCOUNT_DELETION_RESEND_WEBHOOK_SECRET:secret,ACCOUNT_DELETION_RESEND_ATTESTATION_KEY:attestationKey.toString('base64'),SUPABASE_SERVICE_ROLE_KEY:'local-fixture'};
test('signed raw provider handler verifies bytes, route mode, recipient and opaque binding before minimized RPC',async()=>{
 // Official Svix manual-verification vector, intentionally unrelated event.
 const officialHeaders=new Headers({'svix-id':'msg_loFOjxBNrRLzqYUf','svix-timestamp':'1731705121','svix-signature':'v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0='});
 assert.equal(verifyCompletionDelivered({enabled:true,secret:'whsec_plJ3nmyCDGBKInavdOK15jsl',raw:Buffer.from('{"event_type":"ping","data":{"success":true}}'),headers:officialHeaders,now:1731705121000}).state,'ignore');
 const now=Date.now(),body=event(req,now),{raw,headers}=signed(body,now);const proof=verifyCompletionDelivered({enabled:true,secret,raw,headers,now});
 assert.equal(proof.state,'verified');assert.ok(!JSON.stringify(proof).includes(email));assert.equal(proof.claims.tag,req);
 assert.equal(verifyCompletionDelivered({enabled:true,secret,raw:Buffer.from(raw+' '),headers,now}).state,'reject');
 assert.equal(verifyCompletionDelivered({enabled:true,secret,raw,headers,now:now+301000}).state,'reject');
 assert.equal(verifyCompletionDelivered({enabled:true,secret:'whsec_wrong',raw,headers,now}).state,'reject');
 let calls=0;const record=async(url,key,args)=>{calls++;assert.equal(url,env.NEXT_PUBLIC_SUPABASE_URL);assert.equal(key,'local-fixture');assert.ok(!JSON.stringify(args).includes(email));assert.ok(!JSON.stringify(args).includes(completionSubject));return 'recorded';};
 assert.equal((await handleCompletionDelivered(wire(body,now),{},record,now)).status,404);
 assert.equal((await handleCompletionDelivered(wire({...body,type:'email.sent'},now),env,record,now)).status,204);
 assert.equal((await handleCompletionDelivered(wire(event(req,now,{tags:{other:'irrelevant'}}),now),env,record,now)).status,204);
 assert.equal((await handleCompletionDelivered(wire(event(req,now,{from:'other@example.invalid'}),now),env,record,now)).status,401);
 assert.equal((await handleCompletionDelivered(new Request('https://fixture.invalid',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(8193)}),env,record,now)).status,400);
 assert.equal(calls,0);assert.equal((await handleCompletionDelivered(wire(body,now),env,record,now)).status,204);assert.equal(calls,1);
 assert.equal((await handleCompletionDelivered(wire(body,now),env,async()=> 'pending',now)).status,503);
 const bad=wire(body,now);bad.headers.set('cookie','sb-fixture=anything');assert.equal((await handleCompletionDelivered(bad,env,record,now)).status,400);
});
test('actual canonical signed worker and receipt SQL: no GET, no forgery/unknown retry, exact signed event then scrub',async()=>{
 const db=new PGlite(),exec=s=>db.exec(s),rows=async(s,a=[]) =>(await db.query(s,a)).rows,one=async(s,a=[]) =>(await rows(s,a))[0]?.r;
 try{
 await exec(read('../supabase/candidates/tests/isolated_exact_completion_model.sql'));await exec(read('../supabase/candidates/appstore_deletion_worker_state.sql'));await exec(read('../supabase/candidates/tests/isolated_exact_completion_installed_functions.sql'));
 await exec("REVOKE ALL ON FUNCTION hoopcheck_deletion_private.completion_delivery_action(uuid,uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.completion_delivery_action(uuid,uuid,uuid,text,text,uuid) TO service_role;REVOKE ALL ON FUNCTION public.account_deletion_completion_action(uuid,uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION public.account_deletion_completion_action(uuid,uuid,uuid,text,text,uuid) TO service_role");
 // PGlite lacks pgcrypto. Existing repository's disconnected test-only implementation, cross-checked below; never deploy shim.
 await exec("CREATE SCHEMA extensions;CREATE FUNCTION extensions.hmac(data bytea,key bytea,algo text) RETURNS bytea\n   LANGUAGE plpgsql IMMUTABLE STRICT AS $$\n   DECLARE k bytea:=key; pad_i bytea; pad_o bytea; i int;\n   BEGIN\n    IF algo<>'sha256' THEN RAISE EXCEPTION 'fixture sha256 only'; END IF;\n    IF octet_length(k)>64 THEN k:=sha256(k); END IF;\n    k:=k||decode(repeat('00',64-octet_length(k)),'hex');\n    pad_i:=k; pad_o:=k;\n    FOR i IN 0..63 LOOP\n      pad_i:=set_byte(pad_i,i,get_byte(k,i)#54);\n      pad_o:=set_byte(pad_o,i,get_byte(k,i)#92);\n    END LOOP;\n    RETURN sha256(pad_o||sha256(pad_i||data));\n   END $$;");
 assert.equal(await one("SELECT encode(extensions.hmac(convert_to('fixture','UTF8'),decode($1,'hex'),'sha256'),'hex') r",[attestationKey.toString('hex')]),createHmac('sha256',attestationKey).update('fixture').digest('hex'));
 await exec(read('../supabase/candidates/account_deletion_signed_delivery_review_only.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
 await exec("ALTER TABLE auth.users ADD COLUMN email text,ADD COLUMN email_confirmed_at timestamptz");
 await rows("insert into auth.users values($1,$2,now())",[owner,email]);
 await rows("insert into public.account_deletion_requests values($1,$2,'processing',now()-interval '1 day',now(),null)",[req,owner]);await rows("insert into hoopcheck_deletion_private.worker_state(request_id,policy_version,fence,lease_until,next_step,retry_after) values($1,$2,$3,now()+interval '5 minutes',2,now()-interval '1 hour')",[req,policy,fence]);await rows('update hoopcheck_deletion_private.worker_config set worker_enabled=true,policy_version=$1',[policy]);await rows('insert into hoopcheck_deletion_private.frozen_accounts values($1,$2)',[req,owner]);await rows('insert into hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) values($1,1,$2)',[req,labels[0]]);
 const role=()=>exec("SET ROLE service_role;SET request.jwt.claim.role='service_role';SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl';SET request.jwt.claim.iss='supabase'");
 await role();await assert.rejects(rows('SELECT attestation_key FROM hoopcheck_deletion_private.completion_signed_delivery_config'),/permission denied/);await exec('RESET ROLE');
 await rows("UPDATE hoopcheck_deletion_private.completion_signed_delivery_config SET enabled=true,project_ref=$1,attestation_key=decode($2,'hex')",[ref,attestationKey.toString('hex')]);
 await role();let sends=0,tag;
 const action=(n,a)=>one('SELECT public.account_deletion_completion_action($1,$2,$3,$4,$5,$6) r',[a.p_request,a.p_owner,a.p_fence,a.p_action,a.p_envelope??null,a.p_provider??null]);
 const rpc={rpc:async(n,a)=>{try{return {data:await action(n,a),error:null}}catch{return {data:null,error:true}}}};
 const lease={requestId:req,ownerId:owner,fence,policyVersion:policy,completed:[]};
 const sendReceipt=a=>one('SELECT public.record_signed_account_deletion_delivery($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) r',[a.p_project_ref,a.p_tag,a.p_provider,a.p_recipient_sha256,a.p_sender,a.p_subject_sha256,a.p_event_sha256,a.p_event_at,a.p_provider_created_at,a.p_observed,a.p_mac]);
 const worker=createCompletionEffects(rpc,async id=>({id,email,email_confirmed_at:new Date().toISOString()}),{key:dataKey,apiKey:'fixture',from:completionSender,signedDelivery:true},async(url,opts)=>{sends++;assert.equal(url,'https://api.resend.com/emails');assert.equal(opts.method,'POST');assert.equal(opts.headers['Idempotency-Key'],'deletion-complete/'+req);const body=JSON.parse(opts.body);assert.deepEqual(body.to,[email]);assert.equal(body.tags[0].name,completionTag);tag=body.tags[0].value;const now=Date.now(),s=signed(event(tag,now),now);
 const proof=verifyCompletionDelivered({enabled:true,secret,raw:s.raw,headers:s.headers,now});assert.equal(proof.state,'verified');
 assert.equal(await sendReceipt(attestCompletionDelivered(proof.claims,{key:attestationKey.toString('base64'),projectRef:ref,now})),'pending');
 return new Response(JSON.stringify({id:provider}),{status:200});});
 assert.equal((await worker.capture_completion_contact(lease)).receipt,'completion_contact_captured');
 assert.equal(await one("select public.checkpoint_account_deletion_worker($1,$2,$3,'capture_completion_contact','completion_contact_captured') r",[req,owner,fence]),true);
 await exec('RESET ROLE');assert.equal(await one("SELECT delivery_recipient_sha256=encode(sha256(convert_to($1,'UTF8')),'hex') r FROM hoopcheck_deletion_private.completion_delivery",[email]),true);
 // Other already-reviewed steps are modeled solely to isolate the real new receipt boundary.
 for(let i=2;i<labels.length;i++)await rows('insert into hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) values($1,$2,$3)',[req,i+1,labels[i]]);
 await rows('DELETE FROM auth.users WHERE id=$1',[owner]);await rows("UPDATE hoopcheck_deletion_private.worker_state SET next_step=11");await role();
 await assert.rejects(one("SELECT public.account_deletion_completion_action($1,$2,$3,'prepare_signed',$4,NULL) r",[req,owner,fence,'a'.repeat(64)]),/preparation held/);
 await assert.rejects(worker.notify_completion(lease),/delivery pending/);assert.equal(sends,1);await assert.rejects(worker.notify_completion(lease),/delivery pending/);assert.equal(sends,1);
 const forged=()=>one("SELECT public.account_deletion_completion_action($1,$2,$3,'delivered',NULL,$4) r",[req,owner,fence,provider]);await assert.rejects(forged(),/not witnessed/);

 const now=Date.now(),{raw,headers}=signed(event(tag,now),now);const proof=verifyCompletionDelivered({enabled:true,secret,raw,headers,now});assert.equal(proof.state,'verified');const att=attestCompletionDelivered(proof.claims,{key:attestationKey.toString('base64'),projectRef:ref,now});
 assert.equal(await sendReceipt({...att,p_mac:'0'.repeat(64)}),'reject');const wrongProvider=attestCompletionDelivered({...proof.claims,provider_id:wrong},{key:attestationKey.toString('base64'),projectRef:ref,now});assert.equal(await sendReceipt(wrongProvider),'reject');
 const wrongRecipient=attestCompletionDelivered({...proof.claims,recipient_sha256:'a'.repeat(64)},{key:attestationKey.toString('base64'),projectRef:ref,now});assert.equal(await sendReceipt(wrongRecipient),'reject');
 // The actual worker's pending receipt path calls canonical fail, not a manual lease expiry.
 assert.equal(await one("SELECT public.fail_account_deletion_worker($1,$2,$3,'step_not_confirmed') r",[req,owner,fence]),true);
 await exec('RESET ROLE');assert.equal(await one("SELECT q.status='failed' AND w.fence IS NULL AND w.lease_until IS NULL AND w.retry_after>clock_timestamp() r FROM public.account_deletion_requests q JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=q.id"),true);await role();
 assert.equal(await sendReceipt(att),'recorded');assert.equal(await sendReceipt(att),'already');
 const differentlySigned=attestCompletionDelivered({...proof.claims,event_sha256:'f'.repeat(64)},{key:attestationKey.toString('base64'),projectRef:ref,now});assert.equal(await sendReceipt(differentlySigned),'reject');await exec('RESET ROLE');assert.equal(await one('select delivered_at is null r from hoopcheck_deletion_private.completion_delivery'),true);
 // Local clock simulation only: naturally eligible future retry; use genuine canonical claim to mint a new fence.
 await rows("update hoopcheck_deletion_private.worker_state set retry_after=now()-interval '1 second'");await role();
 const fresh=(await rows("SELECT * FROM public.claim_account_deletion_worker()"))[0];assert.ok(fresh&&fresh.fence!==fence&&fresh.request_id===req&&fresh.owner_id===owner);
 const freshLease={...lease,fence:fresh.fence,completed:fresh.completed};
 await assert.rejects(worker.notify_completion(lease),/state unavailable/);
 assert.equal((await worker.notify_completion(freshLease)).receipt,'completion_email_delivered');assert.equal(sends,1);
 assert.equal(await one("select public.checkpoint_account_deletion_worker($1,$2,$3,'notify_completion','completion_email_delivered') r",[req,owner,fresh.fence]),true);
 assert.equal((await worker.remove_completion_contact(freshLease)).receipt,'completion_contact_scrubbed');assert.equal(await sendReceipt(att),'ignore');await exec('RESET ROLE');
 assert.equal(await one('select envelope is null and provider_id is null and first_attempt_at is null and delivery_tag is null and delivery_recipient_sha256 is null and delivery_event_sha256 is null and delivery_event_at is null and delivery_provider_created_at is null r from hoopcheck_deletion_private.completion_delivery'),true);
 }finally{await db.close();}
});

test('signed worker refuses prior ambiguous attempt and mode mismatch without provider call',async()=>{
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',dataKey,iv);cipher.setAAD(Buffer.from(JSON.stringify(['hoopcheck-deletion-contact-v1',req,owner,policy])));const enc=Buffer.concat([cipher.update(email),cipher.final()]);const envelope=['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),enc.toString('base64url')].join('.');
 const lease={requestId:req,ownerId:owner,fence,policyVersion:policy,completed:[]};
 for(const state of [{envelope,signed_mode:true,signed_active:true,first_attempt_at:new Date().toISOString(),provider_id:null},{envelope,signed_mode:false}]){
  let providerCalls=0,rpcCalls=0;
  const worker=createCompletionEffects({rpc:async()=>{rpcCalls++;return {data:state,error:null}}},async()=>{throw Error('unexpected user read')},{key:dataKey,apiKey:'fixture',from:completionSender,signedDelivery:true},async()=>{providerCalls++;throw Error('unexpected provider call')});
  await assert.rejects(worker.notify_completion(lease),/requires reconciliation|mode mismatch/);assert.equal(providerCalls,0);assert.equal(rpcCalls,1);
 }
});
