import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOriginalRunWitness,createStoryCleanupWitness} from './story-mux-cleanup-witness.mjs';
const uuid=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0'),now=Date.parse('2026-12-21T17:00:00Z');
const pin={project_ref:'oibsppyngtbfaitlxlvl',environment_id:'imgi34',job_id:uuid(1),video_sha256:'a'.repeat(64),original_run:'1234',original_sha:'b'.repeat(40),original_environment_id:'1000',cleanup_run:'2345',cleanup_sha:'c'.repeat(40),cleanup_actor:'336123767',expires_ms:now+60000,cleanup_plan_sha256:'d'.repeat(64)};
const original={run:pin.original_run,sha:pin.original_sha,job_id:'5678',completed_at:new Date(now-120000).toISOString()};
const candidate={project_ref:pin.project_ref,environment_id:pin.environment_id,job_id:pin.job_id,video_sha256:pin.video_sha256,original_run:pin.original_run,original_sha:pin.original_sha,permit_id:uuid(2),scan_id:uuid(3),stage:2,upload_id:'upload_fixture',asset_id:null,moderation_id:null,created_at:new Date(now-300000).toISOString(),stopped_at:new Date(now-130000).toISOString()};
function fixture({wrongOriginal=false,unknown=false,foreign=false,unsettled=false,changed=false}={}){
 let reads=0;const calls=[],tag='hc-story-test:'+candidate.job_id+':'+candidate.scan_id+':'+candidate.video_sha256;
 const witness=createStoryCleanupWitness({pin,now:()=>now,readCandidate:async()=>unknown?null:{...candidate,...(changed&&++reads>1?{upload_id:'changed_upload'}:{})},
  readOriginal:async()=>({...original,...(wrongOriginal?{sha:'f'.repeat(40)}:{}),...(unsettled?{completed_at:new Date(now).toISOString()}:{})}),
  authorize:async x=>{calls.push(['authorize',x]);return uuid(4);},
  env:{HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_ID:'read_only',HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_SECRET:'synthetic'},
  fetcher:async(url,o)=>{calls.push([o.method,url]);if(url.endsWith('/whoami'))return Response.json({data:{organization_name:'HoopCheck',environment_name:'HoopCheck Test',environment_type:'development',environment_id:'imgi34'}});
   return Response.json({data:{id:candidate.upload_id,status:'waiting',asset_id:null,test:true,new_asset_settings:{passthrough:foreign?'other':tag,playback_policies:['signed']}}});
  }});
 return {calls,witness};
}
test('exact completed original and provider read-only settlement authorize one candidate',async()=>{const {calls,witness}=fixture();assert.deepEqual(await witness(),{witness_id:uuid(4),permit_id:uuid(2),action:'cancel_upload'});assert.deepEqual(calls.map(x=>x[0]),['GET','GET','authorize']);assert.match(calls[2][1].settlement_sha256,/^[a-f0-9]{64}$/);});
for(const key of ['wrongOriginal','unknown','foreign','unsettled','changed'])test(key+' remains held without authorization',async()=>{const {calls,witness}=fixture({[key]:true});await assert.rejects(witness());assert.ok(calls.every(x=>x[0]==='GET'));});
test('GitHub original witness binds exact run, terminal job, step, approval',async()=>{
 const who={id:336123767},r={id:1234,run_attempt:1,status:'completed',conclusion:'success',event:'workflow_dispatch',path:'.github/workflows/story-mux-audio-paid-smoke.yml',head_branch:'ops/hoopstories-mux-audio-test-20261222',head_sha:pin.original_sha,repository:{id:1398296057},head_repository:{id:1398296057},actor:who,triggering_actor:who};
 const job={id:5678,run_id:1234,head_sha:pin.original_sha,name:'protected-story-paid-smoke',status:'completed',conclusion:'success',completed_at:original.completed_at,steps:[{name:'Run one isolated Story Mux test',status:'completed'}]};
 let invalid=false;
 const fetcher=async(url,o)=>{assert.equal(o.method,'GET');const data=url.endsWith('/approvals')?[{state:'approved',user:who,environments:[{id:1000,name:'hoopcheck-story-mux-paid-smoke'}]}]:url.includes('/jobs?')?{total_count:1,jobs:[{...job,status:invalid?'in_progress':'completed'}]}:r;const response=Response.json(data);Object.defineProperty(response,'url',{value:url});return response;};
 const read=createOriginalRunWitness({fetcher,now:()=>now});assert.deepEqual(await read(pin),original);invalid=true;await assert.rejects(read(pin));
});
