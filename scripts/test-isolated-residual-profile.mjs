import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??'@electric-sql/pglite');
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),req='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222',peer='33333333-3333-4333-8333-333333333333',thread='44444444-4444-4444-8444-444444444444',sm='55555555-5555-4555-8555-555555555555',pm='66666666-6666-4666-8666-666666666666',post='77777777-7777-4777-8777-777777777777',oldGrant='88888888-8888-4888-8888-888888888888',grant='99999999-9999-4999-8999-999999999999',fence='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',policy='hoopcheck-deletion-v1-owner-approved',run='12345',rev='b'.repeat(40);
test('actual deferred DM archive guard fails at service COMMIT; exact definer continuation preserves peer and checkpoints once',async()=>{
 const db=new PGlite(),exec=s=>db.exec(s),rows=async(s,a=[]) => (await db.query(s,a)).rows,one=async(s,a=[]) => (await rows(s,a))[0]?.r;
 const role=()=>exec("SET ROLE service_role;SET request.jwt.claim.role='service_role';SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl';SET request.jwt.claim.iss='supabase'");
 try{
 await exec(read('../supabase/candidates/tests/isolated_residual_profile_model.sql'));
 await exec(read('../supabase/candidates/appstore_deletion_worker_state.sql'));
 for(const [file,table] of [['account_deletion_isolated_restricted_remaining_rows_review_only.sql','isolated_restricted_remaining_permit'],['account_deletion_isolated_exact_step8_claim_review_only.sql','isolated_exact_step8_grant']]){
 const s=read('../supabase/candidates/'+file),a=s.indexOf('CREATE TABLE hoopcheck_deletion_private.'+table),b=s.indexOf(');',a)+2;await exec(s.slice(a,b));}
 await rows("insert into public.profiles(id) values($1),($2)",[owner,peer]);
 await rows("insert into auth.users values($1,'fixture@example.invalid',clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day')",[owner]);
 await rows("insert into public.account_deletion_requests values($1,$2,'processing',now()-interval '1 hour',now(),null)",[req,owner]);
 await rows("insert into hoopcheck_deletion_private.worker_state(request_id,policy_version,fence,lease_until,next_step,retry_after) values($1,$2,$3,clock_timestamp()-interval '10 minutes',8,clock_timestamp()-interval '1 hour')",[req,policy,fence]);
 await rows("update hoopcheck_deletion_private.worker_config set worker_enabled=true,policy_version=$1",[policy]);
 await rows("insert into hoopcheck_deletion_private.frozen_accounts values($1,$2)",[req,owner]);
 await rows("insert into hoopcheck_deletion_private.owner_residual_approvals values($1,$2,true,true,true,true)",[req,policy]);
 for(const t of ['owner_residual_receipts','shared_group_receipts','feed_comment_receipts','export_cleanup_receipts','review_retention_receipts','private_rows_receipts','arena_erasure_receipts','arena_venue_erasure_receipts','reel_erasure_receipts'])await rows('insert into hoopcheck_deletion_private.'+t+' values($1,$2)',[req,policy]);
 const labels=['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent'];
 for(let i=0;i<labels.length;i++)await rows('insert into hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) values($1,$2,$3)',[req,i+1,labels[i]]);
 await rows("insert into hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by) values($1,$2,$3,$3)",[thread,peer,owner]);
 await rows("insert into hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at) values($1,$3,$4,'subject fixture',clock_timestamp()),($2,$3,$5,'peer fixture',clock_timestamp())",[sm,pm,thread,owner,peer]);
 await rows("insert into hoopcheck_deletion_private.isolated_restricted_remaining_permit(request_id,owner_id,post_id,owner_email_sha256,owner_created_at,policy_version,expires_at,erased_at) select $1,$2,$3,encode(sha256(convert_to(lower(email),'UTF8')),'hex'),created_at,$4,clock_timestamp()-interval '5 minutes',clock_timestamp()-interval '11 minutes' from auth.users where id=$2",[req,owner,post,policy]);
 await rows("insert into hoopcheck_deletion_private.isolated_exact_step8_grant(grant_id,request_id,owner_id,post_id,run_id,revision,expires_at,claimed_at,fence) values($1,$2,$3,$4,'1234',$5,clock_timestamp()-interval '5 minutes',clock_timestamp()-interval '12 minutes',$6)",[oldGrant,req,owner,post,rev,fence]);
 // Direct service-role profile DELETE executes real before-profile definer,
 // but deferred invoker archive guard fails on outer COMMIT. No role grant.
 await role();await exec('BEGIN');await rows('DELETE FROM public.profiles WHERE id=$1',[owner]);await assert.rejects(exec('COMMIT'),/permission denied for schema hoop_dm_private/);await exec('ROLLBACK; RESET ROLE');
 assert.equal(await one('select count(*)::int r from public.profiles where id=$1',[owner]),1);assert.equal(await one('select count(*)::int r from hoop_dm_private.erasure_threads'),0);
 // Install candidate in modeled PG only. Actual bodies and schema remain pinned
 // in reviewed source; only fixture catalog definition fingerprints vary.
 let source=read('../supabase/candidates/account_deletion_isolated_residual_profile_review_only.sql');
 const a=source.indexOf(' WITH t AS('),b=source.indexOf('\n IF fk_n',a),finger=source.slice(a,b).replace('INTO fk_n,fk_hash,tr_n,tr_hash;',';');await exec("SET search_path=''");
 const fx=(await rows('SELECT to_jsonb(x) r FROM ('+finger.trim().replace(/;$/,'')+') x(a,b,c,d)'))[0].r;assert.equal(Number(fx.a),97);assert.equal(Number(fx.c),7);
 source=source.replace('fd62035d02e5e87b62fa0f24c0e6c667',fx.b).replace('879f717d74f9d13c12f37a2b713fe37b',fx.d);
 await exec(source.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 const digest=await one("select encode(sha256(convert_to(jsonb_build_array(m.id,m.conversation_id,m.sender_id,m.body,to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US'))::text,'UTF8')),'hex') r from hoop_dm_private.messages m where m.id=$1",[pm]);
 await rows("insert into hoopcheck_deletion_private.isolated_residual_profile_grant(grant_id,prior_grant,peer_sha256,run_id,revision,expires_at) values($1,$2,$3,$4,$5,clock_timestamp()+interval '9 minutes')",[grant,oldGrant,digest,run,rev]);
 const finish=(g=grant,r=run,v=rev)=>one('select public.finish_isolated_residual_profile($1,$2,$3) r',[g,r,v]);
 await role();assert.equal(await finish(grant,'9999'),false);assert.equal(await finish(grant,run,'a'.repeat(40)),false);await exec('RESET ROLE');
 await rows('insert into public.user_watchlists(id,user_id) values(gen_random_uuid(),$1)',[owner]);await role();assert.equal(await finish(),false);await exec('RESET ROLE; DELETE FROM public.user_watchlists');
 await rows("update hoopcheck_deletion_private.isolated_residual_profile_grant set peer_sha256=repeat('f',64)");await role();assert.equal(await finish(),false);await exec('RESET ROLE');await rows('update hoopcheck_deletion_private.isolated_residual_profile_grant set peer_sha256=$1',[digest]);
 await role();assert.equal(await finish(),true);assert.equal(await finish(),false);await exec('RESET ROLE');
 assert.equal(await one('select count(*)::int r from public.profiles where id=$1',[owner]),0);assert.equal(await one('select count(*)::int r from public.profiles where id=$1',[peer]),1);assert.equal(await one('select count(*)::int r from hoop_dm_private.messages'),0);assert.equal(await one('select count(*)::int r from hoop_dm_private.erasure_messages where id=$1 and body=$2',[pm,'peer fixture']),1);assert.equal(await one('select count(*)::int r from hoop_dm_private.erasure_messages where id=$1',[sm]),0);
 assert.equal(await one('select next_step r from hoopcheck_deletion_private.worker_state where request_id=$1',[req]),9);assert.equal(await one('select count(*)::int r from hoopcheck_deletion_private.worker_receipts where request_id=$1',[req]),8);assert.equal(await one('select checkpointed_at is null r from hoopcheck_deletion_private.isolated_exact_step8_grant'),true);
 }finally{await db.close();}
});
