// Pure offline OIDC binding test. Replaces unavailable Deno npm imports,
// never executes JWT signature or provider transport; existing copied verifier
// reviewed separately and actual hosted OIDC/JWKS/approval remain unproven.
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../supabase/functions/_shared/dm-provider-oidc-qa.mjs',import.meta.url),'utf8');
const pure=src.replace(/^import .*;$/gm,'');
const {binds,scopeFromEnvironment}=await import('data:text/javascript;base64,'+Buffer.from(pure).toString('base64'));
const env={DM_PROVIDER_FIXTURE_ENABLED:'true',DM_PROVIDER_WRITE_ONCE_ENABLED:'true',DM_PROVIDER_FIXTURE_ENVIRONMENT_ID:'31999999999'};
const now=1000,permit='00000000-0000-4000-8000-000000000001',revision='a'.repeat(40);
const body={permit,run:'123',revision,proof:'b'.repeat(64),action:'claim'};
const scope=scopeFromEnvironment(k=>env[k]);
const c={iss:'https://token.actions.githubusercontent.com',aud:'https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/hc-dm-provider-fixture-oidc-once',sub:'repo:jacoriejay-afk/Hoopcheck:environment:'+scope.env,repository:'jacoriejay-afk/Hoopcheck',repository_owner:'jacoriejay-afk',repository_id:'1398296057',repository_owner_id:'336123767',environment:scope.env,ref:'refs/heads/main',ref_type:'branch',event_name:'workflow_dispatch',runner_environment:'github-hosted',actor:'jacoriejay-afk',actor_id:'336123767',run_id:'123',run_attempt:'1',workflow_ref:'jacoriejay-afk/Hoopcheck/.github/workflows/dm-provider-fixture-signed-test.yml@refs/heads/main',workflow_sha:revision,sha:revision,jti:'test',iat:990,nbf:990,exp:1100};
test('dedicated exact provider scope, dark default, old scope IDs rejected',()=>{assert.equal(scope.env,'hoopcheck-dm-provider-isolated-once');assert.throws(()=>scopeFromEnvironment(()=>undefined));assert.throws(()=>scopeFromEnvironment(k=>k==='DM_PROVIDER_WRITE_ONCE_ENABLED'?undefined:env[k]));for(const e of ['31927340379','31927514934'])assert.throws(()=>scopeFromEnvironment(k=>k.endsWith('_ID')?e:env[k]));assert.equal(binds(c,scope,body,now),true)});
for(const [key,value] of Object.entries({iss:'wrong',aud:'wrong',sub:'repo:jacoriejay-afk/Hoopcheck:environment:hoopcheck-owner-ops-isolated-once',environment:'hoopcheck-market-division-isolated-once',run_attempt:'2',run_id:'321',actor_id:'1',actor:'other',ref:'refs/heads/feature',workflow_sha:'b'.repeat(40),sha:'b'.repeat(40),workflow_ref:'jacoriejay-afk/Hoopcheck/.github/workflows/owner-ops-signed-test.yml@refs/heads/main',runner_environment:'self-hosted',exp:1001,iat:800}))test('OIDC deny '+key,()=>assert.equal(binds({...c,[key]:value},scope,body,now),false));
test('new workflow no secret bindings, exact protected environment and first attempt',async()=>{
 const y=await readFile(new URL('../.github/workflows/dm-provider-fixture-signed-test.yml',import.meta.url),'utf8');assert.ok(y.includes('environment: hoopcheck-dm-provider-isolated-once'));assert.ok(y.includes('github.run_attempt == 1'));assert.ok(y.includes('id-token: write'));assert.ok(!y.includes('secrets.'));
});

test('recovery mode mutually exclusive with both upload switches; exact OIDC still required',()=>{
 const recovery=scopeFromEnvironment(k=>k==='DM_PROVIDER_HELD_RECOVERY_ENABLED'?'true':k==='DM_PROVIDER_FIXTURE_ENVIRONMENT_ID'?env[k]:undefined);
 assert.equal(recovery.mode,'recovery');assert.equal(binds(c,recovery,body,now),true);
 assert.throws(()=>scopeFromEnvironment(k=>k==='DM_PROVIDER_HELD_RECOVERY_ENABLED'?'true':env[k]));
 assert.throws(()=>scopeFromEnvironment(k=>k==='DM_PROVIDER_HELD_RECOVERY_ENABLED'?'true':k==='DM_PROVIDER_FIXTURE_ENABLED'?'true':k==='DM_PROVIDER_FIXTURE_ENVIRONMENT_ID'?env[k]:undefined));
});
