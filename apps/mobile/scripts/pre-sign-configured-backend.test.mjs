import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readPreSignPayHistory} from '../src/native/preSignPayHistoryClient.ts';
import {preSignConfiguredOrigin,preSignNativeResearch,preSignChecks} from '../../../lib/pre-sign/checks.ts';
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',origin='https://acceptance.example.test';
const rows=[{month:'2026-11-01',total:3,on_time:1,late:1,missing:1}];
const path=origin+'/api/team-pay-checkins?teamId='+id;
function setup(overrides={}){
 const calls=[];
 const signal=new AbortController().signal;
 const options={origin,teamId:id,getToken:async()=> 'account-token',signal,request:async(url,init)=>{calls.push({url,init});return {url,redirected:false,ok:true,status:200,json:async()=>({months:rows})}},...overrides};
 return {calls,options,run:()=>readPreSignPayHistory(options)};
}
test('native pay report uses configured origin and exact authenticated read',async()=>{
 const f=setup();assert.deepEqual(await f.run(),{kind:'available',months:rows});assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,path);assert.equal(f.calls[0].init.headers.Authorization,'Bearer account-token');assert.equal(f.calls[0].init.method,'GET');assert.equal(f.calls[0].init.redirect,'error');assert.equal(f.calls[0].init.cache,'no-store');
});
for(const bad of [undefined,'','http://acceptance.example.test','https://user:secret@acceptance.example.test','https://acceptance.example.test/path','https://acceptance.example.test?x=1','https://acceptance.example.test#x','https://acceptance.example.test:9443']){
 test('reject invalid or missing origin without sending token: '+String(bad),async()=>{const f=setup({origin:bad,getToken:async()=>assert.fail('session must not be read')});await assert.rejects(f.run());assert.equal(f.calls.length,0);});
}
test('reject invalid club before transport',async()=>{const f=setup({teamId:'not-a-club'});await assert.rejects(f.run());assert.equal(f.calls.length,0);});
test('denied membership never reads response body',async()=>{const f=setup({request:async()=>({url:path,redirected:false,ok:false,status:403,json:async()=>assert.fail('denied body')})});assert.deepEqual(await f.run(),{kind:'denied'});});
test('reject redirect or different final response URL',async()=>{for(const [url,redirected] of [[path,true],['https://hoopcheck.online/api/team-pay-checkins',false]]){const f=setup({request:async()=>({url,redirected,ok:true,status:200,json:async()=>assert.fail('untrusted body')})});await assert.rejects(f.run());}});
test('reject session replacement before parsing response',async()=>{let n=0;const f=setup({getToken:async()=>++n===1?'account-token':'other-token',request:async()=>({url:path,redirected:false,ok:true,status:200,json:async()=>assert.fail('stale body')})});await assert.rejects(f.run());});
test('reject session replacement during body read',async()=>{let n=0;const f=setup({getToken:async()=>++n<3?'account-token':'other-token'});await assert.rejects(f.run());});
test('small samples and private extra fields stay rejected',async()=>{for(const month of [{...rows[0],total:2,missing:0},{...rows[0],author_id:id}]){const f=setup({request:async()=>({url:path,redirected:false,ok:true,status:200,json:async()=>({months:[month]})})});await assert.rejects(f.run());}});
test('empty valid report is not a denial',async()=>{const f=setup({request:async()=>({url:path,redirected:false,ok:true,status:200,json:async()=>({months:[]})})});assert.deepEqual(await f.run(),{kind:'available',months:[]});});
test('abort in-flight read even if transport ignores abort',async()=>{const c=new AbortController();let started;const ready=new Promise(r=>{started=r});const f=setup({signal:c.signal,request:()=>{started();return new Promise(()=>{})}});const promise=f.run();await ready;c.abort();await assert.rejects(promise);});
test('pay handoff uses configured backend and retired roster opens club',()=>{const pay=preSignChecks.find(c=>c.id==='pay'),roster=preSignChecks.find(c=>c.id==='roster');assert.equal(preSignNativeResearch(pay,{directory:'men',id},false,origin).url,origin+'/teams/'+id+'#pay-transparency');assert.deepEqual(preSignNativeResearch(roster,{directory:'women',id},false,origin).destination,{pathname:'/womens/[id]',params:{id}});});
test('missing or unsafe handoff origin stays on native club',()=>{const pay=preSignChecks.find(c=>c.id==='pay');for(const bad of ['',null,'http://example.test']){const result=preSignNativeResearch(pay,{directory:'men',id},false,bad);assert.equal(result.kind,'native');assert.equal(result.destination.pathname,'/teams/[id]');assert.match(result.label,/unavailable/);}});
test('native roster remains native when enabled; legacy helper default unchanged',()=>{const roster=preSignChecks.find(c=>c.id==='roster'),pay=preSignChecks.find(c=>c.id==='pay');assert.equal(preSignNativeResearch(roster,{directory:'women',id},true,origin).kind,'native');assert.equal(preSignNativeResearch(pay,{directory:'men',id}).url,'https://hoopcheck.online/teams/'+id+'#pay-transparency');});
test('both rendered call sites explicitly use configured origin',()=>{const screen=readFileSync(new URL('../app/pre-sign.tsx',import.meta.url),'utf8'),component=readFileSync(new URL('../components/PreSignPayHistory.tsx',import.meta.url),'utf8');assert.match(screen,/preSignNativeResearch\(check,team,courtsideFeatures\.teamRosterHistory,process\.env\.EXPO_PUBLIC_HOOPCHECK_API_URL\?\?""\)/);assert.match(component,/readPreSignPayHistory\(\{origin:process\.env\.EXPO_PUBLIC_HOOPCHECK_API_URL/);assert.doesNotMatch(component,/https:\/\/hoopcheck\.online/);});
