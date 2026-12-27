import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??'@electric-sql/pglite');
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),ref='oibsppyngtbfaitlxlvl',owner='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222',legacy='33333333-3333-4333-8333-333333333333',job='44444444-4444-4444-8444-444444444444',pending='55555555-5555-4555-8555-555555555555',never='66666666-6666-4666-8666-666666666666',unknown='77777777-7777-4777-8777-777777777777',epoch='88888888-8888-4888-8888-888888888888',req='99999999-9999-4999-8999-999999999999',fence='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',wrong='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',policy='hoopcheck-deletion-v1-owner-approved';
const path=id=>'story-quarantine/'+owner+'/'+id+'.mp4';
test('actual Story ticket ledger, lease-bound freeze, one attempt, held outcomes and no legacy proof',async()=>{
 const db=new PGlite(),exec=s=>db.exec(s),rows=async(s,a=[]) =>(await db.query(s,a)).rows,one=async(s,a=[]) =>(await rows(s,a))[0]?.r;
 try{
 await exec(read('../supabase/candidates/tests/story_upload_ticket_ledger_model.sql'));
 await exec(read('../supabase/candidates/appstore_deletion_worker_state.sql'));
 const freeze=read('../supabase/candidates/appstore_deletion_account_freeze.sql');const a=freeze.indexOf('CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.freeze_approved_account'),b=freeze.indexOf('-- Narrow proof for the next worker step',a);assert.ok(a>=0&&b>a);await exec(freeze.slice(a,b));
 await exec(read('../supabase/migrations/20261222120000_hoop_story_video_jobs.sql'));
 await exec(read('../supabase/candidates/hoop_story_upload_ticket_ledger_review_only.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
 await rows("INSERT INTO auth.users VALUES($1,'authenticated',now(),false,NULL)",[owner]);await rows('INSERT INTO auth.sessions VALUES($1,$2,NULL)',[session,owner]);
 const role=()=>exec("SET ROLE service_role;SET request.jwt.claim.role='service_role';SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl';SET request.jwt.claim.iss='supabase'");
 await role();const plain=id=>rows("INSERT INTO public.hoop_story_video_jobs(id,owner_id,object_path,content_type,size_bytes,declared_duration_ms) VALUES($1,$2,$3,'video/mp4',100,1000) ON CONFLICT(id) DO NOTHING",[id,owner,path(id)]);
 await plain(legacy);await exec('RESET ROLE');
 await rows("UPDATE hoopcheck_story_inspection.upload_ticket_epoch SET enabled=true,epoch=$1,project_ref=$2,activated_at=clock_timestamp()",[epoch,ref]);
 await role();await assert.rejects(plain(legacy),/epoch allocation held/);
 const prepare=(id,s=session)=>one("SELECT public.prepare_story_upload_ticket_job($1,$2,$3,'video/mp4',100,1000) r",[owner,s,id]);
 const reserve=(id,s=session)=>one("SELECT public.reserve_story_upload_ticket_attempt($1,$2,$3) r",[owner,s,id]);
 const settle=(id,attempt,action='issued',s=session)=>one("SELECT public.settle_story_upload_ticket_attempt($1,$2,$3,$4,$5) r",[owner,s,id,attempt,action]);
 assert.equal(await prepare(legacy),'legacy_readonly');assert.equal(await reserve(legacy),null);assert.equal(await prepare(job,wrong),'held');assert.equal(await prepare(job),'tracked');assert.equal(await prepare(job),'tracked');await assert.rejects(plain(job),/epoch allocation held/);
 await assert.rejects(rows('SELECT * FROM hoopcheck_story_inspection.upload_ticket_jobs'),/permission denied/);
 const first=await reserve(job);assert.ok(first);assert.equal(await reserve(job),null);assert.equal(await settle(job,wrong),false);assert.equal(await settle(job,first),true);assert.equal(await settle(job,first),false);assert.equal(await reserve(job),null);
 assert.equal(await prepare(pending),'tracked');const second=await reserve(pending);assert.ok(second);
 assert.equal(await prepare(unknown),'tracked');const third=await reserve(unknown);assert.ok(third);assert.equal(await settle(unknown,third,'unknown'),false);assert.equal(await reserve(unknown),null);
 assert.equal(await prepare(wrong),'tracked');
 await exec('RESET ROLE');await exec("UPDATE hoopcheck_story_inspection.upload_ticket_epoch SET legacy_boundary_sha256=repeat('a',64),legacy_drain_verified_at=clock_timestamp()");
 await role();assert.equal(await prepare(never),'tracked');await exec('RESET ROLE');
 await rows("INSERT INTO public.account_deletion_requests VALUES($1,$2,'processing',now()-interval '1 day',now(),NULL)",[req,owner]);await rows("INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version,fence,lease_until,next_step,retry_after) VALUES($1,$2,$3,now()+interval '5 minutes',3,now()-interval '1 hour')",[req,policy,fence]);
 await rows('UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true,policy_version=$1',[policy]);await rows("INSERT INTO hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) VALUES($1,1,'approved_full_deletion_scope'),($1,2,'completion_contact_captured')",[req]);
 await role();assert.equal(await one('SELECT public.freeze_approved_deletion_account($1,$2,$3) r',[req,owner,fence]),true);
 assert.equal(await settle(pending,second),false);assert.equal(await reserve(never),null);assert.equal(await prepare(wrong),'held');await exec('RESET ROLE');
 assert.equal(await one("SELECT count(*)::int r FROM hoopcheck_story_inspection.upload_ticket_attempts WHERE state='issued' AND possible_expiry=settled_at+interval '125 minutes'"),1);
 assert.equal(await one("SELECT count(*)::int r FROM hoopcheck_story_inspection.upload_ticket_attempts WHERE state='held' AND possible_expiry IS NULL"),2);
 const proof=id=>one('SELECT hoopcheck_story_inspection.story_ticket_never_attempted($1,$2) r',[owner,id]);
 assert.equal(await proof(never),true);for(const id of [legacy,job,pending,unknown,wrong])assert.equal(await proof(id),false);
 await exec('DROP POLICY story_quarantine_no_client_objects ON storage.objects');assert.equal(await proof(never),false);
 await exec('UPDATE hoopcheck_story_inspection.upload_ticket_epoch SET enabled=false');assert.equal(await proof(never),false);await role();await assert.rejects(plain(job),/epoch allocation held/);await exec('RESET ROLE');
 }finally{await db.close();}
});
const src=read('../app/api/hoopfeed/story-video-upload/route.ts');
const js=stripTypeScriptTypes(src).replace(/^import\s+\{([^}]+)\}\s+from\s+"([^"]+)";\s*$/gm,(_m,n,p)=>'const {'+n+'}=require('+JSON.stringify(p)+');').replace('export const runtime','const runtime').replace('export async function POST','async function POST')+'\nexports.POST=POST;';
function routeFixture({ledger=true,claims={role:'authenticated',session_id:session},noReservation=false,oneShotMock=false,legacyJob=false,providerFails=false,ack=true,existing=false,revokeAt=Infinity}={}){
 const events=[],input={id:job,content_type:'video/mp4',size:100,duration_ms:1000},token='fixture.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture';let active=0,reservedOnce=false;
 const scoped={auth:{getUser:async()=>({data:{user:{id:owner,email_confirmed_at:'2026-01-01'}},error:null})},rpc:async name=>name==='confirm_active_account_session'?{data:++active<revokeAt,error:null}:{data:null,error:null},from(table){return{select(){return this},eq(){return this},maybeSingle:async()=>table==='profiles'?{data:{account_type:'player',moderation_status:'normal'},error:null}:{data:{plan:'pro'},error:null}}}};
 const row={id:job,owner_id:owner,object_path:path(job),content_type:input.content_type,size_bytes:input.size,declared_duration_ms:input.duration_ms,state:'awaiting_upload'};
 const admin={rpc:async(name,args)=>{events.push(name+(args.p_action?':'+args.p_action:''));assert.equal(args.p_owner,owner);assert.equal(args.p_session,session);assert.equal(args.p_job,job);if(name==='prepare_story_upload_ticket_job')return{data:legacyJob?'legacy_readonly':'tracked'};if(name==='reserve_story_upload_ticket_attempt'){if(noReservation||(oneShotMock&&reservedOnce))return {data:null};reservedOnce=true;return{data:wrong};}if(name==='settle_story_upload_ticket_attempt'){assert.equal(args.p_attempt,wrong);return{data:ack};}throw Error('unexpected RPC');},from(table){assert.equal(table,'hoop_story_video_jobs');return{upsert:async()=>{events.push('legacy_upsert');return{error:null}},select(){return this},eq(){return this},update(){return this},maybeSingle:async()=>({data:row,error:null})}},storage:{getBucket:async()=>({data:{public:false}}),from(){return{list:async()=>({data:existing?[{name:job+'.mp4',metadata:{}}]:[]}),createSignedUploadUrl:async(p,opts)=>{events.push('provider_mint');assert.equal(p,path(job));assert.equal(opts.upsert,false);if(providerFails)throw Error('unknown mint');return{data:{path:p,token:'synthetic-ticket'}}}}}}};
 const exports={};vm.runInNewContext(js,{exports,Date,atob,process:{env:{HOOPCHECK_VIDEO_STORY_STAGING_ENABLED:'true',HOOPCHECK_STORY_TICKET_LEDGER_ENABLED:ledger?'true':'false',NEXT_PUBLIC_SUPABASE_URL:'https://fixture.invalid',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'pub',SUPABASE_SERVICE_ROLE_KEY:'service'}},require(name){if(name==='next/server')return{NextResponse:{json:(body,options={})=>({body,status:options.status??200})}};if(name==='@supabase/supabase-js')return{createClient:(_url,key)=>key==='pub'?scoped:admin};if(name.endsWith('membership-tier'))return{getHoopCheckEntitlements:()=>({canWriteHoopFeed:true})};if(name.endsWith('mfa-core'))return{assuranceForVerifiedUser:()=>({required:false})};if(name.endsWith('story-video-staging'))return{validateStoryVideoInput:()=>input,storyVideoPath:()=>path(job),storyVideoMetadataMatches:()=>true};if(name.endsWith('read-json-body'))return{readJsonBody:async()=>input,RequestBodyError:class extends Error{}};throw Error('unexpected import '+name)}});
 return {events,post:()=>exports.POST({headers:{get:()=> 'Bearer '+token}})};
}
test('actual staging route requires reserve before mint and ack before disclosure; default-dark response unchanged',async()=>{
 const f=routeFixture();const result=await f.post();assert.equal(result.status,200);assert.equal(result.body.token,'synthetic-ticket');assert.deepEqual(f.events,['prepare_story_upload_ticket_job','reserve_story_upload_ticket_attempt','provider_mint','settle_story_upload_ticket_attempt:issued']);
 const denied=routeFixture({noReservation:true});assert.equal((await denied.post()).status,503);assert.ok(!denied.events.includes('provider_mint'));
 const unknown=routeFixture({providerFails:true});assert.equal((await unknown.post()).status,503);assert.deepEqual(unknown.events,['prepare_story_upload_ticket_job','reserve_story_upload_ticket_attempt','provider_mint','settle_story_upload_ticket_attempt:unknown']);
 const missed=routeFixture({ack:false});assert.equal((await missed.post()).body.token,undefined);assert.equal(missed.events.filter(x=>x==='provider_mint').length,1);
 const revoked=routeFixture({revokeAt:5});assert.equal((await revoked.post()).status,403);assert.equal(revoked.events.at(-1),'settle_story_upload_ticket_attempt:issued');
 const legacy=routeFixture({ledger:false,claims:{role:'authenticated'}});assert.equal((await legacy.post()).body.token,'synthetic-ticket');assert.deepEqual(legacy.events,['legacy_upsert','provider_mint']);
 const legacyHeld=routeFixture({legacyJob:true});assert.equal((await legacyHeld.post()).status,503);assert.deepEqual(legacyHeld.events,['prepare_story_upload_ticket_job']);
 const legacyExisting=routeFixture({legacyJob:true,existing:true});assert.equal((await legacyExisting.post()).body.state,'awaiting_moderation');assert.deepEqual(legacyExisting.events,['prepare_story_upload_ticket_job']);
 const concurrent=routeFixture({oneShotMock:true});const two=await Promise.all([concurrent.post(),concurrent.post()]);assert.deepEqual(two.map(x=>x.status).sort(),[200,503]);assert.equal(concurrent.events.filter(x=>x==='provider_mint').length,1);
 const bad=routeFixture({claims:{role:'authenticated'}});assert.equal((await bad.post()).status,403);assert.deepEqual(bad.events,[]);
});
