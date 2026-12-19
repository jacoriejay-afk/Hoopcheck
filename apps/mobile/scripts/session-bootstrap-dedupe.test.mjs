import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
const read=name=>readFileSync(new URL('../src/native/'+name,import.meta.url),'utf8');
const ts=read('readDeadline.ts').replaceAll('export ','')+'\n'+read('sessionBootstrap.ts').replace(/^import .*\n/,'');
const {createSessionBootstrap}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(ts)).toString('base64'));
const tick=()=>new Promise(r=>setTimeout(r,0));
const session=(id,role)=>({user:{id,role}});
const good=session=>({data:{session}});
function setup(read=async()=>good(session('A'))){let receive;const sent=[];const handle=createSessionBootstrap(read,cb=>{receive=cb;return()=>{}},state=>sent.push(state));return{handle,sent,send:s=>receive(s)};}
test('same owner echoes do not republish; real identity and signup transitions do',async()=>{const t=setup();await tick();t.send(session('A'));t.send(session('A'));assert.equal(t.sent.length,2);t.send(session('A','hoopcheck_pending_signup'));t.send(session('A','hoopcheck_pending_signup'));t.send(session('B'));t.send(null);assert.deepEqual(t.sent.slice(2),[{ready:true,userId:'A',error:null,pendingSocialSignup:true},{ready:true,userId:'B',error:null},{ready:true,userId:null,error:null}]);t.handle.dispose();});
test('deduplication does not drop auth-revision fences during a retry',async()=>{let complete,reads=0;const t=setup(()=>++reads===1?Promise.resolve(good(session('A'))):new Promise(r=>complete=r));await tick();const retry=t.handle.retry();await tick();t.send(session('A'));complete(good(session('B')));await retry;assert.equal(t.sent.at(-1).userId,'A');t.handle.dispose();});
test('retry failure stays visible; a later real auth event clears it',async()=>{const t=setup(async()=>({data:{session:null},error:new Error('offline')}));await tick();assert.match(t.sent.at(-1).error,/restore/);t.send(null);assert.deepEqual(t.sent.at(-1),{ready:true,userId:null,error:null});t.handle.dispose();});
