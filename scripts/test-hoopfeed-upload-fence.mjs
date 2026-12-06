import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const src=readFileSync(new URL('../app/api/hoopfeed/video-upload/route.ts',import.meta.url),'utf8');
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner='11111111-1111-4111-8111-111111111111';
function fixture(opts={}){
 let checks=0,signs=0;
 const tables={profiles:{account_type:'player',moderation_status:'normal'},membership_entitlements:{plan:'premium',status:'active'},admin_roles:[]};
 const admin={auth:{getUser:async token=>{assert.equal(token,'fixture');return {data:{user:{id:owner,email_confirmed_at:'2026-01-01'}},error:null};}},from(table){const result={data:tables[table],error:opts.lookupError===table?Error('unavailable'):null};const q={select(){return q},eq(){return q},maybeSingle:async()=>result,then:(yes,no)=>Promise.resolve(result).then(yes,no)};return q;},storage:{from(bucket){assert.equal(bucket,'hoopfeed-private-videos');return {async createSignedUploadUrl(path){assert.match(path,new RegExp('^'+owner+'/'));signs++;return opts.signError?{error:Error('provider')}:{data:{token:'private-fixture-token'},error:null};}}}}};
 const scoped={async rpc(name){assert.equal(name,'confirm_active_account_session');const n=checks++;const value=(opts.sessions??[true,true])[n];return {data:value,error:value===null?Error('unavailable'):null};}};
 class RequestBodyError extends Error{}
 const modules={'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status??200,headers:options.headers})}},'@supabase/supabase-js':{createClient:(_url,key,options)=>{if(key==='service')return admin;assert.equal(options.global.headers.Authorization,'Bearer fixture');return scoped;}},'../../../../lib/membership-tier':{getHoopCheckEntitlements:()=>({canWriteHoopFeed:!opts.denied})},'../../../../lib/auth/mfa-core':{assuranceForVerifiedUser:()=>({required:!!opts.mfa})},'../../../../lib/server/read-json-body':{readJsonBody:async()=>opts.body??{content_type:'video/mp4',size:100},RequestBodyError}};
 const exports={};const env={NEXT_PUBLIC_SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'service',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'public'};
 new Function('require','exports','process',js)(name=>{assert.ok(modules[name],name);return modules[name]},exports,{env});
 return {get:()=>exports.POST({headers:{get:()=> 'Bearer fixture'}}),checks:()=>checks,signs:()=>signs};
}
for(const [name,opts,status,signs] of [
 ['active session receives private token',{},200,1],
 ['revoked before signing',{sessions:[false]},403,0],
 ['revoked while signing',{sessions:[true,false]},403,1],
 ['unavailable final session',{sessions:[true,null]},403,1],
 ['missing final session confirmation',{sessions:[true,undefined]},403,1],
 ['membership lookup failure',{lookupError:'membership_entitlements'},503,0],
 ['admin lookup failure',{lookupError:'admin_roles'},503,0],
 ['posting entitlement denied',{denied:true},403,0],
 ['MFA required',{mfa:true},403,0],
 ['invalid MIME',{body:{content_type:'__proto__',size:100}},400,0],
 ['invalid size',{body:{content_type:'video/mp4',size:-1}},400,0],
 ['provider signing failure',{signError:true},503,1]
]) test(name,async()=>{const f=fixture(opts);const r=await f.get();assert.equal(r.status,status);assert.equal(f.signs(),signs);if(status===200){assert.equal(r.body.token,'private-fixture-token');assert.equal(r.headers['Cache-Control'],'no-store');}else assert.equal('token' in r.body,false);});
