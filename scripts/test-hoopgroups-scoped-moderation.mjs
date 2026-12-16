import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
const source=readFileSync(new URL('../app/api/hoopgroups/moderate/route.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const owner=id(99),a=id(1),b=id(2),foreign=id(3),ca=id(4),cb=id(5),cf=id(6),postA=id(10),postB=id(11),postF=id(12);
const post=(id,channel_id)=>({id,channel_id,body:'fixture',moderation_status:'pending',created_at:'2026-01-01T00:00:00Z'});
function fixture({enabled=true,authenticated=true}={}){
 const rows={hoop_group_spaces:[{id:a,owner_id:owner},{id:b,owner_id:owner},{id:foreign,owner_id:id(98)}],hoop_group_channels:[{id:ca,space_id:a},{id:cb,space_id:b},{id:cf,space_id:foreign}],hoop_group_posts:[...Array.from({length:100},(_,n)=>post(id(100+n),ca)),post(postA,ca),post(postB,cb),post(postF,cf)]};
 const calls=[],rpc=[];
 const db={from(table){let data=rows[table].slice(),ops=[];const q={select(){return q},eq(key,value){ops.push(['eq',key,value]);data=data.filter(r=>r[key]===value);return q},in(key,values){ops.push(['in',key,[...values]]);data=data.filter(r=>values.includes(r[key]));return q},order(){return q},limit(n){ops.push(['limit',n]);data=data.slice(0,n);return q},maybeSingle(){calls.push({table,ops});return Promise.resolve({data:data[0]??null,error:null});},then(resolve,reject){calls.push({table,ops});return Promise.resolve({data,error:null}).then(resolve,reject)}};return q},async rpc(name,args){rpc.push({name,args});return {data:[{id:args.p_post_id,moderation_status:args.p_new_status}],error:null}}};
 const mod={exports:{}};const fakeRequire=name=>{if(name==='next/server')return {NextResponse:{json:(data,init)=>Response.json(data,init)}};if(name==='@supabase/supabase-js')return {createClient:()=>db};if(name.endsWith('review-moderation'))return {authenticateModerationRequest:async()=>authenticated?{ok:true,user:{id:owner}}:{ok:false,response:Response.json({}, {status:401})}};throw Error(name);};
 runInNewContext(js,{require:fakeRequire,exports:mod.exports,module:mod,URL,process:{env:{HOOPGROUPS_CHANNELS_SERVER_ENABLED:enabled?'true':'false',NEXT_PUBLIC_SUPABASE_URL:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'}},console});return {...mod.exports,calls,rpc};
}
const request=(scope,body)=>new Request('https://api.test/api/hoopgroups/moderate'+(scope===undefined?'':'?spaceId='+scope),body?{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
test('selected group is filtered before the 100-post limit, even with another full queue',async()=>{const f=fixture();const res=await f.GET(request(b));assert.equal(res.status,200);const body=await res.json();assert.deepEqual(body.posts.map(p=>[p.id,p.space_id]),[[postB,b]]);assert.equal(f.calls[0].ops.some(o=>o[0]==='eq'&&o[1]==='id'&&o[2]===b),true);});
test('legacy unscoped web queue remains owner-only',async()=>{const f=fixture();const res=await f.GET(request());assert.equal(res.status,200);const {posts}=await res.json();assert.equal(posts.length,100);assert.ok(posts.every(p=>p.space_id===a||p.space_id===b));});
test('unowned and nonexistent selected groups return no posts',async()=>{for(const scope of [foreign,id(88)]){const f=fixture();assert.deepEqual(await(await f.GET(request(scope))).json(),{posts:[]});assert.equal(f.calls.some(c=>c.table==='hoop_group_posts'),false);}});
test('wrong group cannot moderate a post, even when both groups share an owner',async()=>{for(const [scope,postId] of [[a,postB],[foreign,postF],[b,postF]]){const f=fixture();assert.equal((await f.PATCH(request(scope,{id:postId,status:'approved'}))).status,403);assert.equal(f.rpc.length,0);}});
test('valid selected-group action retains audited RPC and returns scoped receipt',async()=>{const f=fixture();const res=await f.PATCH(request(b,{id:postB,status:'rejected'}));assert.equal(res.status,200);assert.deepEqual(await res.json(),{post:{id:postB,moderation_status:'rejected',space_id:b}});assert.equal(f.rpc.length,1);assert.equal(f.rpc[0].name,'moderate_hoop_group_post');assert.equal(f.rpc[0].args.p_actor_id,owner);});
test('legacy unscoped web moderation stays functional',async()=>{const f=fixture();const res=await f.PATCH(request(undefined,{id:postA,status:'removed'}));assert.equal(res.status,200);assert.equal(f.rpc.length,1);});
test('malformed, duplicate or empty group scope does not reach service queries',async()=>{for(const scope of ['','invalid',a+'&spaceId='+b]){const f=fixture();assert.equal((await f.GET(request(scope))).status,400);assert.equal((await f.PATCH(request(scope,{id:postA,status:'approved'}))).status,400);assert.equal(f.calls.length,0);assert.equal(f.rpc.length,0);}});
test('feature disabled and unauthenticated requests do not reach data or RPC',async()=>{for(const opts of [{enabled:false},{authenticated:false}]){const f=fixture(opts);const code=opts.enabled===false?503:401;assert.equal((await f.GET(request(a))).status,code);assert.equal((await f.PATCH(request(a,{id:postA,status:'approved'}))).status,code);assert.equal(f.calls.length,0);assert.equal(f.rpc.length,0);}});
test('PATCH never queries a post until moderator scope is confirmed',async()=>{
 const unauthorized=fixture();
 assert.equal((await unauthorized.PATCH(request(foreign,{id:postF,status:'approved'}))).status,403);
 assert.equal(unauthorized.calls.some(c=>c.table==='hoop_group_posts'),false);
 const scoped=fixture();
 const wrong=await scoped.PATCH(request(b,{id:postF,status:'approved'}));
 const missing=await scoped.PATCH(request(b,{id:id(999),status:'approved'}));
 assert.deepEqual([wrong.status,await wrong.json()],[missing.status,await missing.json()]);
 assert.ok(scoped.calls.filter(c=>c.table==='hoop_group_posts').every(c=>c.ops.some(o=>o[0]==='in'&&o[1]==='channel_id'&&o[2].length===1&&o[2][0]===cb)));
 assert.equal(scoped.rpc.length,0);
});
