import test from 'node:test';
import assert from 'node:assert/strict';
import {runFeedMediaCleanup} from '../lib/server/hoopfeed-media-cleanup-provider.mjs';
const owner='11111111-2222-4333-8444-555555555551',file='11111111-2222-4333-8444-555555555552.mp4',obj='11111111-2222-4333-8444-555555555553',fence='11111111-2222-4333-8444-555555555554';
const bucket='hoopfeed-private-videos',path=owner+'/'+file;
const proof={bucket,path,reference:bucket+'/'+path,ownerId:owner,objectId:obj,version:'v1',fence,state:'claimed',capturedAt:'2020-01-01T00:00:00Z',notBefore:'2020-01-01T03:00:00Z'};
const origin='https://abcdefghijklmnopqrst.supabase.co';
const fakeKey=(ref,role='service_role')=>'fixture.'+Buffer.from(JSON.stringify({ref,role})).toString('base64url')+'.fixture';
const env={HOOPCHECK_FEED_MEDIA_CLEANUP_ACCEPTED:'true',HOOPCHECK_FEED_MEDIA_CLEANUP_PROJECT_URL:origin,HOOPCHECK_APPROVED_FEED_MEDIA_CLEANUP_PROJECT_URL:origin,HOOPCHECK_FEED_MEDIA_CLEANUP_SERVICE_ROLE_KEY:fakeKey('abcdefghijklmnopqrst')};
function fixture(opts={}){
 let removals=0,issues=0,receipts=0,created=0,absent=opts.absent??false,issued=opts.issued??false;
 const rpc=async(name,args)=>{
  if(name.endsWith('_claim'))return {data:{...proof,state:issued?'issued':'claimed'}};
  assert.deepEqual(args,{p_reference:proof.reference,p_fence:fence});
  if(name.endsWith('_check'))return {data:{ok:!opts.fenceDenied,catalogState:absent?'absent':'present'}};
  if(name.endsWith('_issue')){issues++;if(issued)return {data:false};issued=true;return {data:true};}
  if(name.endsWith('_settle')){receipts++;return {data:absent};}
  throw Error('unexpected rpc');
 };
 const store={info:async p=>{assert.equal(p,path);return absent?{error:opts.missing??{status:404,statusCode:'404'}}:{data:{id:obj,version:opts.version??'v1',bucketId:bucket,name:file}}},
  list:async (p,a)=>{assert.equal(p,owner);assert.equal(a.search,file);return opts.incomplete?{data:Array(100).fill({name:'other'})}:{data:absent&&!opts.listConflict?[]:[{name:file,id:obj}]}},
  remove:async paths=>{assert.deepEqual(paths,[path]);assert.equal(issued,true);removals++;if(!opts.remain)absent=true;if(opts.lost)throw Error('lost response');return {data:[]}}};
 const createClient=(url,k)=>{assert.equal(url,origin);assert.equal(k,env.HOOPCHECK_FEED_MEDIA_CLEANUP_SERVICE_ROLE_KEY);created++;return {rpc,storage:{getBucket:async id=>({data:{id,public:opts.public??false,versioningStatus:'DISABLED'}}),from:id=>{assert.equal(id,bucket);return store;}}}};
 return {run:(e=env)=>runFeedMediaCleanup({env:e,createClient}),counts:()=>({removals,issues,receipts,created})};
}
test('disabled worker does not construct a client',async()=>{const f=fixture();assert.equal(await f.run({}),'disabled');assert.equal(f.counts().created,0)});
test('mismatched project never constructs service client',async()=>{const f=fixture();await assert.rejects(f.run({...env,HOOPCHECK_APPROVED_FEED_MEDIA_CLEANUP_PROJECT_URL:'https://anotherprojectxxxxxx.supabase.co'}));assert.equal(f.counts().created,0)});
test('exact catalog and provider object deleted once, both absence receipts required',async()=>{const f=fixture();assert.equal(await f.run(),'confirmed');assert.deepEqual(f.counts(),{removals:1,issues:1,receipts:1,created:1})});
test('lost response reconciles without repeat removal',async()=>{const f=fixture({lost:true});assert.equal(await f.run(),'confirmed');assert.equal(f.counts().removals,1)});
test('issued but present is held without repeat removal',async()=>{const f=fixture({issued:true});assert.equal(await f.run(),'reconciliation_required');assert.equal(f.counts().removals,0)});
test('catalog absent but provider list still present is unknown',async()=>{const f=fixture({absent:true,listConflict:true});assert.equal(await f.run(),'reconciliation_required');assert.equal(f.counts().receipts,0)});
test('different provider version or incomplete inventory never deletes',async()=>{for(const opts of [{version:'v2'},{incomplete:true}]){const f=fixture(opts);assert.equal(await f.run(),'reconciliation_required');assert.equal(f.counts().removals,0)}});
test('public bucket or rejected fence fail closed',async()=>{for(const opts of [{public:true},{fenceDenied:true}]){const f=fixture(opts);await assert.rejects(f.run());assert.equal(f.counts().removals,0)}});

test('wrong project or wrong role credential is rejected before any client',async()=>{for(const k of [fakeKey('wrongprojectxxxxxxxx'),fakeKey('abcdefghijklmnopqrst','authenticated')]){const f=fixture();await assert.rejects(f.run({...env,HOOPCHECK_FEED_MEDIA_CLEANUP_SERVICE_ROLE_KEY:k}));assert.equal(f.counts().created,0)}});

const wrappedMissing={status:400,statusCode:'404',message:'Object not found'};
test('wrapped provider absence settles an already issued removal without another provider call',async()=>{
 const f=fixture({absent:true,issued:true,missing:wrappedMissing});
 assert.equal(await f.run(),'confirmed');
 assert.deepEqual(f.counts(),{removals:0,issues:0,receipts:1,created:1});
});
test('wrapped provider absence after exact removal confirms once',async()=>{
 const f=fixture({missing:wrappedMissing,lost:true});
 assert.equal(await f.run(),'confirmed');
 assert.deepEqual(f.counts(),{removals:1,issues:1,receipts:1,created:1});
});
test('400 or 404 lookalikes and authorization errors never establish absence',async()=>{
 for(const missing of [
  {status:400,statusCode:'404',message:'Bad request'},
  {status:400,message:'Object not found'},
  {status:400,statusCode:'401',message:'Object not found'},
  {status:403,statusCode:'404',message:'Object not found'},
  {status:404,statusCode:'401',message:'Object not found'},
 ]){
  const f=fixture({absent:true,issued:true,missing});
  assert.equal(await f.run(),'reconciliation_required');
  assert.deepEqual(f.counts(),{removals:0,issues:0,receipts:0,created:1});
 }
});
test('wrapped missing does not override a remaining inventory entry',async()=>{
 const f=fixture({absent:true,issued:true,missing:wrappedMissing,listConflict:true});
 assert.equal(await f.run(),'reconciliation_required');
 assert.deepEqual(f.counts(),{removals:0,issues:0,receipts:0,created:1});
});
