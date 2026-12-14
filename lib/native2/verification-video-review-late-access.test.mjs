import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
const source = readFileSync(new URL('../../app/api/native2/verification-video-review/route.ts',import.meta.url),'utf8');
const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(code.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const owner='11111111-1111-4111-8111-111111111111',reviewer='22222222-2222-4222-8222-222222222222',requestId='33333333-3333-4333-8333-333333333333',assetId='44444444-4444-4444-8444-444444444444';
const privateUrl='https://fixture.invalid/private-attachment';
function fixture(change='none') {
 const initial={id:assetId,owner_id:owner,request_id:requestId,private_storage_path:owner+'/'+assetId+'.mp4',expires_at:'2099-01-01T00:00:00Z'};
 let signed=false,audits=0,checks=0;
 const scoped={auth:{getUser:async token=>{assert.equal(token,'fixture');return {data:{user:{id:reviewer}},error:null};}},from(table){assert.equal(table,'admin_roles');return {select(){return this},eq(){return this},async maybeSingle(){return {data:{role:signed&&change==='role'?'moderator':'admin'},error:null}}};}};
 const admin={from(table){return {select(){return this},eq(){return this},async maybeSingle(){
   if(signed&&change==='db_error') return {error:Error('fixture'),data:null};
   if(table==='player_verification_requests')return {error:null,data:signed&&change==='request_removed'?null:{id:requestId,user_id:owner,status:signed&&change==='request_approved'?'approved':'pending'}};
   assert.equal(table,'native2_verification_video_assets');
   return {error:null,data:signed&&change==='asset_removed'?null:{...initial,...(signed&&change==='asset_replaced'?{id:owner}:{}),...(signed&&change==='asset_path'?{private_storage_path:'different'}:{}),...(signed&&change==='asset_expiry'?{expires_at:'2020-01-01T00:00:00Z'}:{})}};
  },async insert(record){assert.equal(table,'native2_verification_review_access_events');assert.equal(record.reviewer_id,reviewer);assert.equal(record.asset_id,assetId);audits++;return {error:null};}};},storage:{from(bucket){assert.equal(bucket,'native2-verification-videos');return {async createSignedUrl(path,ttl){assert.equal(audits,1);assert.equal(path,initial.private_storage_path);assert.equal(ttl,60);signed=true;return {data:{signedUrl:privateUrl},error:null}}};}}};
 const mod={exports:{}};
 vm.runInNewContext(code.outputText,{module:mod,exports:mod.exports,Date,process:{env:{NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://fixture.invalid',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'service'}},require(name){
  if(name==='next/server')return {NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
  if(name==='@supabase/supabase-js')return {createClient:(_url,key)=>key==='public'?scoped:admin};
  if(name.endsWith('server-media-policy'))return {native2AuthorizeOwnerMedia:()=>true}; // Existing canonical path policy covered by the repository's separate behavior suite.
  if(name.endsWith('media-session'))return {native2MediaSessionAllowed:async()=>{checks++;return !(signed&&change==='session')}};
  throw Error('Unexpected module '+name);
 }});
 return {post:async()=>mod.exports.POST({headers:{get:key=>key==='authorization'?'Bearer fixture':null},text:async()=>JSON.stringify({requestId})}),observed:()=>({signed,audits,checks})};
}
test('unchanged evidence returns audited, private, short-lived attachment',async()=>{const f=fixture();const r=await f.post();assert.equal(r.status,200);assert.equal(r.body.url,privateUrl);assert.equal(r.body.expiresIn,60);assert.equal(r.headers['Cache-Control'],'private, no-store');assert.equal(f.observed().audits,1)});
for(const [change,status] of [['session',403],['role',403],['request_removed',404],['request_approved',404],['asset_removed',404],['asset_replaced',404],['asset_path',404],['asset_expiry',404],['db_error',503]])test('never discloses URL after '+change+' during signing',async()=>{const f=fixture(change);const r=await f.post();assert.equal(f.observed().signed,true);assert.equal(f.observed().audits,1);assert.equal(r.status,status);assert.equal(Object.hasOwn(r.body,'url'),false);assert.equal(JSON.stringify(r.body).includes(privateUrl),false)});
