import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createHeldRecovery} from '../supabase/functions/_shared/dm-provider-held-recovery.mjs';
const pin={recovery_id:'00000000-0000-4000-8000-000000000001',run_id:'123',revision:'a'.repeat(40)},original='24f85076-fa78-4682-b58a-decf86beff2b',object='107a8c42-8608-4657-b0e2-b4bf9f50ba86',version='f3f6df3c-2fd9-418e-aca5-96f79f326f45',digest='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20',path='9'.repeat(64)+'/tiny.png',bucket='hoopcheck-dm-version-proof',origin='https://oibsppyngtbfaitlxlvl.supabase.co',secret='sb_secret_'+'s'.repeat(24),wrong='00000000-0000-4000-8000-000000000000';
const sha=s=>createHash('sha256').update(s).digest('hex');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC','base64');
const etag='"'+createHash('md5').update(png).digest('hex')+'"';png.fill(0);
const response=(u,v,status=200)=>{const r=new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:u});return r};
const miss={error:'not_found',message:'Object not found'};
function fixture(fail=''){
 const calls=[],steps=[];let deleted=false;
 const common={...pin,original_permit:original,object_id:object,object_version:version,digest};
 const s=phase=>({...common,phase,project_ref:'oibsppyngtbfaitlxlvl',bucket,path,path_sha256:sha(path),etag,owner_id:'00000000-0000-4000-8000-000000000002',deadline:10000});
 const rpc=async(name,args)=>{assert.equal(name,'dm_provider_held_recovery_step');assert.equal(args.p_recovery,pin.recovery_id);assert.equal(args.p_proof,'b'.repeat(64));steps.push(args.p_action);if(args.p_action==='claim')return fail==='claim'?null:s('claimed');if(args.p_action==='beginDelete')return fail==='reservation'?{...s('delete_started'),path:'8'.repeat(64)+'/tiny.png'}:s('delete_started');if(args.p_action==='finish'){assert(deleted);return {...common,phase:'finished',catalog_absent:true,path_disclosed:false,...(fail==='catalog'?{catalog_absent:false}:{})}}if(args.p_action==='hold')return{phase:'held'};throw Error('bad action')};
 const fetchImpl=async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,origin);assert(u.pathname.endsWith('/'+bucket+'/'+path));assert.equal(init.headers.Authorization,'Bearer '+secret);assert.equal(init.headers.apikey,secret);assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.equal(init.body,undefined);
  const v=u.searchParams.get('versionId'),kind=u.pathname.includes('/info/')?'info':'object';calls.push([init.method,kind,v]);
  if(init.method==='DELETE'){assert.equal(v,version);if(fail==='unknown-delete')throw Error('lost');deleted=true;return response(url,{message:'Successfully deleted'})}
  assert.equal(init.method,'GET');
  if(deleted)return fail==='absence'?response(url,{error:'forbidden'},403):response(url,miss,400);
  if(v===wrong)return fail==='ignored-version'?response(url,{id:object}):fail==='wrong-denial'?response(url,{error:'forbidden'},403):response(url,miss,400);
  if(fail==='unsupported-version'&&v===version)return response(url,{error:'NotSupported'},400);
  return response(url,{id:fail==='foreign'?pin.recovery_id:object,version,name:path,bucket_id:bucket,size:69,content_type:'image/png',etag,archived_at:null,is_delete_marker:false,is_versioned:false,content_encoding:null});
 };
 return {calls,steps,run:()=>createHeldRecovery({enabled:true,pin,proof:'b'.repeat(64),secret,rpc,fetchImpl,now:()=>1})};
}
test('dark by default, one exact version DELETE after current/exact/wrong INFO; absence; minimized receipt',async()=>{
 assert.equal(createHeldRecovery({enabled:false}),null);
 const f=fixture(),run=f.run(),r=await run();assert.equal(r.status,'recovered-held-synthetic');assert(!JSON.stringify(r).includes('/tiny.png'));
 assert.deepEqual(f.steps,['claim','beginDelete','finish']);
 assert.deepEqual(f.calls,[['GET','info',null],['GET','info',version],['GET','info',wrong],['DELETE','object',version],['GET','object',null],['GET','info',null],['GET','info',version]]);
 await assert.rejects(run());assert.equal(f.calls.filter(x=>x[0]==='DELETE').length,1);
});
test('wrong version selector, generic denied/unsupported version, foreign object or wrong reservation fails before DELETE',async()=>{
 for(const x of ['ignored-version','wrong-denial','unsupported-version','foreign','reservation','claim']){const f=fixture(x);await assert.rejects(f.run()());assert(!f.calls.some(c=>c[0]==='DELETE'));assert.equal(f.steps.at(-1),'hold');assert(!f.steps.includes('finish'))}
});
test('unknown delete / uncertain absence / catalog mismatch holds, never repeats DELETE',async()=>{
 for(const x of ['unknown-delete','absence','catalog']){const f=fixture(x),r=f.run();await assert.rejects(r());await assert.rejects(r());assert.equal(f.calls.filter(c=>c[0]==='DELETE').length,1);assert.equal(f.steps.at(-1),'hold')}
});
