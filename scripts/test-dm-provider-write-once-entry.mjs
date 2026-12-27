// Actual trusted server entry with mocked fetch/RPC; never contacts provider.
import test from 'node:test';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';import {makeWriteOnceEntry} from '../supabase/functions/_shared/dm-provider-write-once-entry.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),pin={permit_id:id(1),run_id:'123',revision:'a'.repeat(40)},ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co',bucket='hoopcheck-dm-version-proof';
const keys={secret:'sb_secret_'+'s'.repeat(24),publishable:'sb_publishable_'+'p'.repeat(24)},owner={id:id(2),session:id(3),token:'owner.signed.fake'},peer={id:id(4),session:id(5),token:'peer.signed.fake'};
const o={id:id(6),version:'v1',owner_id:owner.id,path:null,size:69,mime:'image/png',etag:'etag-a',archived_at:null,is_delete_marker:false,is_versioned:false};
const response=(url,value,status=200,headers={'content-type':'application/json'})=>{const r=new Response(typeof value==='string'||value instanceof Uint8Array?value:JSON.stringify(value),{status,headers});Object.defineProperty(r,'url',{value:url});return r};
const bytes=()=>Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC','base64');
const digest='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20';
function setup(fail=''){
 const requests=[],steps=[],auth=[];let uploaded=false,deleted=false,attempts=0,path,gate;
 const scope=(state,object=o)=>({...pin,project_ref:'oibsppyngtbfaitlxlvl',bucket,path,path_sha256:gate,owner_id:owner.id,owner_session_id:owner.session,peer_id:peer.id,peer_session_id:peer.session,deadline:10000,private:true,versioning_status:'DISABLED',other_count:0,state,object,writers_fenced:state!=='uploading',digest,catalog_absent:state==='finished'});
 const rpc=async(name,args)=>{assert.equal(name,'dm_provider_write_once_step');assert.equal(args.p_permit,pin.permit_id);assert.equal(args.p_proof,'b'.repeat(64));steps.push(args.p_action);switch(args.p_action){case 'begin':assert.equal(args.p_digest,null);assert.match(args.p_path,/^[a-f0-9]{64}\/tiny[.]png$/);path=args.p_path;gate=createHash('sha256').update(path).digest('hex');o.path=path;return scope('uploading',null);case 'fence':assert.equal(args.p_object,o.id);return scope('fenced');case 'verify':assert.equal(args.p_digest,digest);return scope('verified');case 'beginCleanup':return scope('deleting');case 'finish':assert(deleted);return scope('finished',null);case 'hold':return {state:'held'};default:throw Error('unexpected')}};
 const verifyActor=async a=>{auth.push(a.id);return fail!=='invalid-peer'||a.id!==peer.id};
 const fetchImpl=async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,ORIGIN);assert(u.pathname.endsWith('/'+bucket+'/'+path));assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');requests.push({url,method:init.method,headers:{...init.headers}});
  const cred=init.headers.Authorization;
  if(init.method==='POST'){assert.equal(cred,'Bearer '+owner.token);assert.equal(init.headers.apikey,keys.publishable);assert.equal(init.headers['x-upsert'],'false');assert.equal(init.headers['x-hoopcheck-write-once'],undefined);assert.equal(u.search,'');assert.equal(init.body.length,69);attempts++;if(fail==='unknown-upload')throw Error('lost');uploaded=true;return response(url,{Id:o.id,Key:bucket+'/'+path,version:'v1'})}
  assert.equal(init.headers['x-hoopcheck-write-once'],undefined);
  if(init.method==='DELETE'){assert.equal(cred,'Bearer '+keys.secret);assert.equal(u.searchParams.get('versionId'),o.version);if(fail==='unknown-delete')throw Error('lost');deleted=true;return response(url,{message:'Successfully deleted'})}
  if(cred==='Bearer '+peer.token||cred===undefined){
   if(fail==='wrapped-missing')return response(url,{statusCode:'404',error:'not_found',message:'Object not found'},400);
   if(fail==='generic-400')return response(url,{statusCode:'400',error:'Bad Request',message:'Object not found'},400);
   if(fail==='auth-400')return response(url,{statusCode:'401',error:'Unauthorized',message:'Object not found'},400);
   if(fail==='wrong-missing-message')return response(url,{statusCode:'404',error:'not_found',message:'Invalid bucket'},400);
   if(fail==='wrong-content-type')return response(url,{statusCode:'404',error:'not_found',message:'Object not found'},400,{'content-type':'text/plain'});
   if(fail==='malformed-400')return response(url,'not json',400);
   if(fail==='peer-info-generic'&&cred==='Bearer '+peer.token&&u.pathname.includes('/info/'))return response(url,{statusCode:'400',error:'Bad Request',message:'Invalid path'},400);
   if(fail==='anon-generic'&&cred===undefined)return response(url,{statusCode:'400',error:'Bad Request',message:'Invalid path'},400);
   return response(url,{message:'Object not found'},404);
  }
  assert.equal(cred,'Bearer '+keys.secret);assert(uploaded);
  if(deleted){if(fail==='ambiguous-absence')return response(url,{error:'Unauthorized'},401);return response(url,{error:'not_found',message:'Object not found'},404)}
  if(u.pathname.includes('/info/'))return response(url,{id:fail==='foreign-id'?id(99):o.id,name:path,version:o.version,bucket_id:bucket,size:69,content_type:'image/png',etag:o.etag,archived_at:null,is_delete_marker:false,is_versioned:false,content_encoding:null});
  return response(url,bytes(),200,{'content-type':'image/png','content-length':'69','etag':o.etag})
 };
 return {requests,steps,auth,attempts:()=>attempts,run:()=>makeWriteOnceEntry({enabled:true,pin,proof:'b'.repeat(64),keys,owner,peer,verifyActor,rpc,fetchImpl,now:()=>1})};
}
test('trusted entry: exact owner-only one POST, admin exact read then version delete and independent absence',async()=>{
 const f=setup(),run=f.run();const result=await run();assert.equal(result.status,'passed-write-once-synthetic');assert(!JSON.stringify(result).includes('/tiny.png'));assert.equal(Object.hasOwn(result,'path'),false);assert.equal(f.attempts(),1);assert.deepEqual(f.steps,['begin','fence','verify','beginCleanup','finish']);assert.equal(f.requests.filter(x=>x.method==='DELETE').length,1);assert(f.auth.includes(peer.id));await assert.rejects(run());assert.equal(f.attempts(),1);
});
test('dark flag and invalid peer deny before any effect',async()=>{assert.equal(makeWriteOnceEntry({enabled:false}),null);const f=setup('invalid-peer');await assert.rejects(f.run()());assert.equal(f.requests.length,0);assert.equal(f.steps.length,0)});
test('ambiguous upload / foreign info / ambiguous deletion or absence holds without retry',async()=>{for(const reason of ['unknown-upload','foreign-id','unknown-delete','ambiguous-absence']){const f=setup(reason);await assert.rejects(f.run()());assert.equal(f.attempts(),1);assert.equal(f.steps.at(-1),'hold');assert(!f.steps.includes('finish'));if(['unknown-upload','foreign-id'].includes(reason))assert(!f.requests.some(x=>x.method==='DELETE'));}});

test('wrapped HTTP 400 with exact underlying object-not-found is a negative access proof',async()=>{const f=setup('wrapped-missing');assert.equal((await f.run()()).status,'passed-write-once-synthetic');assert.equal(f.requests.filter(x=>x.method==='DELETE').length,1);assert(f.auth.includes(peer.id));});
test('generic, auth, malformed, mislabeled or incomplete HTTP 400 fails before cleanup',async()=>{for(const reason of ['generic-400','auth-400','wrong-missing-message','wrong-content-type','malformed-400','peer-info-generic','anon-generic']){const f=setup(reason);await assert.rejects(f.run()(),undefined,reason);assert.equal(f.attempts(),1);assert.equal(f.steps.at(-1),'hold');assert(!f.steps.includes('beginCleanup'));assert(!f.requests.some(x=>x.method==='DELETE'));}});
