import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {readWorkspace} from '../src/native/workspaceClient.ts';
const owner='11111111-1111-4111-8111-111111111111';
const origin='https://acceptance.example';
const data={kind:'owner',owner,metrics:[],stripe:{paidInvoices:0,activeSubscriptions:null,grossPaidMinor:0,refundedMinor:null,incomplete:false,subscriptionsIncomplete:false,refundsIncomplete:false}};
const response=(url,body=data)=>({ok:true,status:200,redirected:false,url,json:async()=>body});
test('workspace reads exact configured endpoint, owner, kind and bearer',async()=>{
 const result=await readWorkspace(origin,'fixture',owner,'owner',new AbortController().signal,async(url,init)=>{
  assert.equal(url,origin+'/api/mobile/workspaces?kind=owner');
  assert.equal(init.headers.Authorization,'Bearer fixture');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');return response(url);
 });assert.deepEqual(result,data);
});
test('workspace refuses wrong, missing and redirected URLs before reading private payload',async()=>{
 for(const extra of [{url:''},{url:'https://elsewhere.example/api/mobile/workspaces?kind=owner'},{url:origin+'/api/mobile/workspaces?kind=ambassador'},{redirected:true}]){
  let parsed=0;await assert.rejects(readWorkspace(origin,'fixture',owner,'owner',undefined,async url=>({...response(url),...extra,json:async()=>{parsed++;return data;}})));assert.equal(parsed,0);
 }
});
test('invalid origin, kind, owner or bearer never starts a request',async()=>{
 for(const [base,token,id,kind] of [['', 'fixture',owner,'owner'],['http://acceptance.example','fixture',owner,'owner'],[origin,'bad token',owner,'owner'],[origin,'x'.repeat(16385),owner,'owner'],[origin,'fixture','bad','owner'],[origin,'fixture',owner,'admin']]){
  let requests=0;await assert.rejects(readWorkspace(base,token,id,kind,undefined,async url=>{requests++;return response(url);}));assert.equal(requests,0);
 }
});
test('workspace rejects foreign owner or wrong kind even on exact HTTPS response',async()=>{
 for(const body of [{...data,owner:'22222222-2222-4222-8222-222222222222'},{...data,kind:'ambassador'}])await assert.rejects(readWorkspace(origin,'fixture',owner,'owner',undefined,async url=>response(url,body)),/identity/);
});
test('cancellation settles unresponsive fetch and parser without displaying a late response',{timeout:2000},async()=>{
 for(const stage of ['fetch','json']){
  const c=new AbortController();let enter,release,parsed=0;const entered=new Promise(resolve=>{enter=resolve;});
  const stall=()=>{enter();return new Promise(resolve=>{release=resolve;});};let target;
  const pending=readWorkspace(origin,'fixture',owner,'owner',c.signal,async url=>{target=url;return stage==='fetch'?stall():{...response(url),json:()=>{parsed++;return stall();}};});
  await entered;c.abort();await assert.rejects(pending,/cancelled/);release(stage==='fetch'?{...response(target),json:async()=>{parsed++;return data;}}:data);await new Promise(resolve=>setImmediate(resolve));assert.equal(parsed,stage==='fetch'?0:1);
 }
});
const source=readFileSync(new URL('../../../lib/owner/metrics.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const row=(n,clicks=1)=>({ambassador_id:id(n),clicks});
async function total(pages){
 const queries=[];let index=0;
 const db={from(table){const q={select(){return q;},order(){return q;},limit(){return q;},gt(key,value){queries.push([key,value]);return q;},gte(){return q;},in(){return q;},eq(){return q;},or(){return q;},not(){return q;},is(){return q;},then(resolve,reject){return Promise.resolve(table==='ambassador_clicks'?(pages[index++]??{data:[],error:null}):{count:0,error:null}).then(resolve,reject);}};return q;}};
 const exports={};vm.runInNewContext(js,{exports,require:name=>{assert.equal(name,'../ambassador/server');return {ambassadorDb:()=>db};},process:{env:{SUPABASE_SERVICE_ROLE_KEY:'synthetic'}}});
 const report=await exports.getOwnerMetrics();return {value:report.find(x=>x.label==='Ambassador referral clicks').value,queries,index};
}
test('referral counts include every ordered page and use exact bigint addition',async()=>{
 const a=Array.from({length:100},(_,i)=>row(i+1,Number.MAX_SAFE_INTEGER));const r=await total([{data:a,error:null},{data:[row(101,7)],error:null}]);assert.equal(r.value,String(100n*BigInt(Number.MAX_SAFE_INTEGER)+7n));assert.deepEqual(r.queries,[['ambassador_id',id(100)]]);
});
test('empty referral report is zero, not a fabricated error',async()=>assert.equal((await total([{data:[],error:null}])).value,'0'));
test('duplicate or descending keys within final page are unavailable',async()=>{
 for(const data of [[row(1),row(1)],[row(2),row(1)],[row(1),{...row(1),ambassador_id:id(1).toUpperCase()}]])assert.equal((await total([{data,error:null}])).value,'Unavailable');
});
test('overlapping pages cannot double count previous referral records',async()=>{
 const first=Array.from({length:100},(_,i)=>row(i+1));assert.equal((await total([{data:first,error:null},{data:[row(99),row(101)],error:null}])).value,'Unavailable');
});
test('malformed, oversized, partial or failed result never produces a referral total',async()=>{
 for(const page of [{data:[{ambassador_id:'bad',clicks:1}],error:null},{data:[row(1,-1)],error:null},{data:[row(1,'7')],error:null},{data:Array.from({length:101},(_,i)=>row(i+1)),error:null},{data:[null],error:null},{data:[],error:{message:'unavailable'}},{data:null,error:null}])assert.equal((await total([page])).value,'Unavailable');
});
test('native screen selects explicit Expo transport, no implicit live API fallback, canonical referral code',()=>{
 const ui=readFileSync(new URL('../components/PrivateWorkspace.tsx',import.meta.url),'utf8');assert.match(ui,/readWorkspace\([^\n]+firstPartyJsonFetch\)/);assert.match(ui,/EXPO_PUBLIC_HOOPCHECK_API_URL\?\.trim\(\)\|\|""/);assert.match(ui,/\^\[A-Z0-9_-\]\{4,40\}\$/);
});
