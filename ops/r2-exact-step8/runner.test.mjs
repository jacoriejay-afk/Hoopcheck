import test from 'node:test';
import assert from 'node:assert/strict';
import {deletionSteps} from '../../lib/server/account-deletion-orchestrator.ts';
const request='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222',fence='33333333-3333-4333-8333-333333333333',grant='77777777-7777-4777-8777-777777777777',run='1234567',revision='a'.repeat(40),ref='oibsppyngtbfaitlxlvl',policy='hoopcheck-deletion-v1-owner-approved';
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
test('actual exact runner executes real composed Step8 only and no provider/Auth/global queue/Step9+',async()=>{
 const values={HOOPCHECK_D5_EXACT_STEP8_RUN_ENABLED:'true',HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED:'true',HOOPCHECK_D5_EXACT_STEP8_GRANT:grant,HOOPCHECK_D5_EXACT_STEP8_RUN:run,HOOPCHECK_D5_EXACT_STEP8_REVISION:revision,GITHUB_RUN_ID:run,GITHUB_SHA:revision,GITHUB_RUN_ATTEMPT:'1',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:'jacoriejay-afk/Hoopcheck',GITHUB_REF:'refs/heads/main',GITHUB_ACTOR_ID:'336123767',ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:`https://${ref}.supabase.co`,ACCOUNT_DELETION_APPROVED_POLICY_VERSION:policy,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:b64({alg:'HS256'})+'.'+b64({iss:'supabase',role:'service_role',ref,exp:Math.floor(Date.now()/1000)+3600})+'.'+Buffer.alloc(32).toString('base64url'),ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED:'true',ACCOUNT_DELETION_WORKER_ENABLED:'true',ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED:'true',ACCOUNT_DELETION_ARENA_ERASURE_ENABLED:'true',ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED:'true',ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:'false'};
 const prior=Object.fromEntries(Object.keys(values).map(k=>[k,process.env[k]])),native=globalThis.fetch,events=[];let mode="ok";
 const reply=data=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
 try{
  Object.assign(process.env,values);
  globalThis.fetch=async(input,init)=>{
   const u=new URL(typeof input==='string'||input instanceof URL?input:input.url),method=init?.method??'GET';assert.equal(u.origin,values.NEXT_PUBLIC_SUPABASE_URL);
   const name=u.pathname.split('/').at(-1);events.push(`${method}:${name}`);
   if(method==='HEAD'||method==='DELETE'){assert.ok([...u.searchParams.values()].includes('eq.'+owner));return new Response(null,{status:200,headers:{'Content-Range':'*/0'}});}
   assert.equal(method,'POST');const a=JSON.parse(init.body);
   if(name==='ready_isolated_exact_step8'){assert.deepEqual(a,{p_grant:grant,p_run:run,p_revision:revision});return reply(true);}
   if(name==='claim_isolated_exact_step8'){assert.deepEqual(a,{p_grant:grant,p_run:run,p_revision:revision});return reply(mode==="denied"?[]:[{request_id:request,owner_id:owner,fence,policy_version:policy,completed:deletionSteps.slice(0,mode==="wrong-prefix"?6:7)}]);}
   assert.equal(a.p_request,request);assert.equal(a.p_owner,owner);assert.equal(a.p_fence,fence);
   if(name==='checkpoint_isolated_exact_step8'){assert.deepEqual(a,{p_request:request,p_owner:owner,p_fence:fence,p_grant:grant,p_run:run,p_revision:revision});return mode==="unknown-checkpoint"?new Response(null,{status:504}):reply(true);}
   const data={scrub_approved_deletion_exports:{ok:true,removed_jobs:0},erase_approved_deletion_arena_unverified:{ok:true,removed_records:0,removed_quota_rows:0,venue_attendance_included:false},erase_approved_deletion_arena_venue:{ok:true,replay_registry_preserved:true,removed_checkins:0,removed_attestations:0,removed_decisions:0,cleared_reviewer_links:0},scrub_approved_deletion_reels:{ok:true,removed_jobs:0},retain_approved_deletion_reviews:{ok:true,retained_count:0}}[name];
   if(data)return reply(data);
   assert.ok(['assert_account_deletion_worker','verify_approved_deletion_account_frozen','erase_approved_deletion_preferences','erase_approved_deletion_private_rows','erase_approved_deletion_owner_residuals','erase_approved_deletion_shared_groups','erase_approved_deletion_feed_comments','erase_isolated_approved_restricted_remaining_rows'].includes(name),name);return reply(true);
  };
  const oldCode=process.exitCode;await import('./runner.mjs');assert.equal(process.exitCode,oldCode);
  assert.ok(events.indexOf('HEAD:native2_highlight_assets')<events.indexOf('POST:erase_approved_deletion_arena_unverified'));
  assert.ok(!events.some(e=>e==='DELETE:native2_highlight_assets'||e==='DELETE:native2_verification_video_assets'));
  assert.equal(events.filter(x=>x==='POST:claim_isolated_exact_step8').length,1);assert.equal(events.filter(x=>x==='POST:erase_isolated_approved_restricted_remaining_rows').length,1);assert.equal(events.at(-1),'POST:checkpoint_isolated_exact_step8');
  assert.ok(!events.some(x=>/claim_account_deletion_worker|auth|complete_account_deletion_worker|fail_account_deletion_worker|notify/.test(x)));
  for(const variant of ['denied','wrong-prefix','unknown-checkpoint','wrong-revision']){
   events.length=0;mode=variant;if(variant==='wrong-revision')process.env.HOOPCHECK_D5_EXACT_STEP8_REVISION='b'.repeat(40);
   await import('./runner.mjs?fixture='+variant);assert.equal(process.exitCode,1);process.exitCode=oldCode;
   if(variant==='wrong-revision')assert.deepEqual(events,[]);
   else if(variant==='unknown-checkpoint'){assert.equal(events.at(-1),'POST:checkpoint_isolated_exact_step8');assert.equal(events.filter(x=>x==='POST:checkpoint_isolated_exact_step8').length,1);}
   else assert.deepEqual(events,['POST:ready_isolated_exact_step8','POST:claim_isolated_exact_step8']);
  }
 }finally{globalThis.fetch=native;for(const [k,v] of Object.entries(prior))v===undefined?delete process.env[k]:process.env[k]=v;}
});
