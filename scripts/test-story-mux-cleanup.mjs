import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStoryMuxCleanup,createStoryMuxCleanupBinding} from '../lib/hoopfeed/story-mux-cleanup.mjs';
const uuid=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
function fixture({asset=true,foreign=false,active=false,denied=false,wrongEnv=false,lost=false,notStopped=false,uploadTest=true,nestedTest=undefined}={}){
 const permit={permit_id:uuid(1),job_id:uuid(2),scan_id:uuid(3),video_sha256:'a'.repeat(64),stage:asset?3:2,project_ref:'oibsppyngtbfaitlxlvl',environment_id:'imgi34',upload_id:'upload_fixture',asset_id:asset?'asset_fixture':null};
 const tag='hc-story-test:'+permit.job_id+':'+permit.scan_id+':'+permit.video_sha256;
 const calls=[];let absent=false,cancelled=false;
 const env={HOOPCHECK_STORY_MUX_TEST_CLEANUP_ENABLED:'true',HOOPCHECK_STORY_MUX_TEST_TOKEN_ID:'test',HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET:'fake'};
 const upload=()=>({id:permit.upload_id,...(uploadTest===null?{}:{test:uploadTest}),new_asset_settings:{...(nestedTest===undefined?{}:{test:nestedTest}),passthrough:foreign?'bad':tag,playback_policies:['signed']},status:asset?'asset_created':cancelled?'cancelled':'waiting',asset_id:permit.asset_id});
 const adapter=createStoryMuxCleanup({env,permit,readStoppedPermit:async()=>({...permit,stopped_at:new Date().toISOString(),inflight_settled:!notStopped}),reserveCleanup:async x=>{calls.push(x.action);return !denied;},fetcher:async(url,o)=>{
  calls.push(o.method+' '+url);const r=data=>Response.json({data});
  if(url.endsWith('/whoami'))return r({organization_name:'HoopCheck',environment_name:'HoopCheck Test',environment_type:'development',environment_id:wrongEnv?'wrong':'imgi34'});
  if(url.endsWith('/cancel')){cancelled=true;return r(upload());}
  if(url.endsWith('/uploads/'+permit.upload_id))return r(upload());
  if(url.endsWith('/assets/'+permit.asset_id)){
   if(o.method==='DELETE'){absent=true;if(lost)throw Error('lost');return new Response(null,{status:204});}
   return absent?new Response(null,{status:404}):r({id:permit.asset_id,passthrough:tag,test:true,playback_ids:[]});
  }
  if(url.includes('/jobs?'))return r([{id:'rjob_fixture',workflow:'moderate',status:active?'processing':'completed'}]);
  if(url.endsWith('/moderate/rjob_fixture'))return r({id:'rjob_fixture',workflow:'moderate',status:'completed',parameters:{asset_id:permit.asset_id}});
  throw Error('unexpected');
 }});
 return {adapter,calls};
}
test('known waiting upload cancellation is separately reserved and read back',async()=>{const {adapter,calls}=fixture({asset:false});assert.deepEqual(await adapter.remove(),{state:'upload_cancel_observed',privacy_complete:false});assert.equal(calls.filter(x=>x.startsWith('PUT ')).length,1);});
test('exact asset removal checks terminal jobs and retains privacy hold',async()=>{const {adapter,calls}=fixture();assert.deepEqual(await adapter.remove(),{state:'asset_absence_observed',retained_job_count:1,privacy_complete:false});assert.equal(calls.filter(x=>x.startsWith('DELETE ')).length,1);});
for(const key of ['foreign','active','denied','wrongEnv','notStopped'])test(key+' cannot mutate',async()=>{const {adapter,calls}=fixture({[key]:true});await assert.rejects(adapter.remove());assert.ok(!calls.some(x=>/^(PUT|DELETE|POST) /.test(x)));});
test('unknown delete outcome stays held with no replay',async()=>{const {adapter,calls}=fixture({lost:true});await assert.rejects(adapter.remove());await assert.rejects(adapter.remove());assert.equal(calls.filter(x=>x.startsWith('DELETE ')).length,1);});

test('binding uses only parameterized witness read and durable reserve',async()=>{
 const calls=[];const p=uuid(1),w=uuid(2),runner={run:'1234',revision:'a'.repeat(40),actor:'336123767'};
 const b=createStoryMuxCleanupBinding({permitId:p,witnessId:w,runner,query:async(sql,params)=>{calls.push({sql,params});return {rows:[sql.includes('read_mux')?{witness:{permit_id:p}}:{reserved:true}]};}});
 assert.equal(await b.readStoppedPermit(uuid(3)),null);
 assert.deepEqual(await b.readStoppedPermit(p),{permit_id:p});
 assert.equal(await b.reserveCleanup({permit_id:p,job_id:uuid(3),scan_id:uuid(4),video_sha256:'a'.repeat(64),upload_id:'upload_fixture',asset_id:null,action:'cancel_upload'}),true);
 assert.equal(await b.reserveCleanup({permit_id:uuid(4)}),false);
 assert.equal(calls.length,2);assert.deepEqual(calls[0].params,[w,p,'1234','a'.repeat(40),'336123767']);assert.match(calls[1].sql,/reserve_mux_cleanup\(\$1::uuid/);
});

test('cleanup requires explicit top-level test and never accepts contradictory nested evidence',async()=>{
 for(const opts of [{uploadTest:null},{uploadTest:false},{nestedTest:false},{nestedTest:null}]){
  const {adapter,calls}=fixture({asset:false,...opts});await assert.rejects(adapter.remove());assert.ok(!calls.some(x=>/^(PUT|DELETE|POST) /.test(x)));
 }
});
