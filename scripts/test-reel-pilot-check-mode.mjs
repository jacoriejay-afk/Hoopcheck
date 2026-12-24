import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pilotFailureCode,preflight,scan} from './scan-production-reel-pilot.mjs';

const scope={
 GITHUB_REF:'refs/heads/main',
 HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:'82rt25',
 HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:'Production',
 MODE:'check',
};
const never=()=>assert.fail('Check mode cannot reach processing, provider dispatch, or polling');

test('check invokes only preflight even if an approved work ID is passed', async()=>{
 let verifies=0;
 const env={...scope,POST_ID:'00000000-0000-4000-8000-000000000001',HOOPREELS_PILOT_PROCESSING_APPROVED:'true'};
 assert.equal(await scan(env, async ({env: checked})=>{assert.equal(checked,env);verifies++;},never,never),'preflight_ok');
 assert.equal(verifies,1);
});
test('wrong ref, Mux scope and mode cannot enter a worker', async()=>{
 await assert.rejects(scan({...scope,GITHUB_REF:'refs/heads/preview'},never,never,never),/PREFLIGHT_ENV_INVALID/);
 for(const overrides of [{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:'test'},{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:'HoopCheck Test'}]){
  await assert.rejects(scan({...scope,...overrides},never,never,never),/MUX_ENVIRONMENT_MISMATCH/);
 }
 for(const MODE of ['upload','moderation']){
  await assert.rejects(scan({...scope,MODE},async()=>{},never,never),error=>{
   assert.equal(error.message,'PILOT_PROCESSING_REDIRECTED_TO_PRODUCTION_WORKER');
   assert.equal(pilotFailureCode(error),'PILOT_PROCESSING_REDIRECTED_TO_PRODUCTION_WORKER');
   return true;
  });
 }
 await assert.rejects(preflight({env:{...scope,HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid'},request:never,clientFactory:never}),/PREFLIGHT_ENV_INVALID/);
});
