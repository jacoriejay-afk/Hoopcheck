import assert from 'node:assert/strict';
import test from 'node:test';
import {readVisibleCareer, projectCareerStops, CareerConnectionRequired} from '../src/native/visibleCareer.ts';
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const owner=id(1),player=id(2),viewer={id:owner,accountType:'player'};
const row=(n,changes={})=>({id:id(n),player_id:player,team_name:'Club',country:'Portugal',seasons:'2025–26',is_public:true,...changes});
function fixture({rows=[row(3)],connections=[{id:id(5)},{id:id(5)}],session=()=>({data:{session:{user:{id:owner},access_token:'token'}},error:null}),stall}={}){
 const calls=[];let connectionsRead=0;
 const db={auth:{getSession:async()=>session()},from(table){
  const q={select(fields){calls.push(['select',table,fields]);return q;},eq(k,v){calls.push(['eq',k,v]);return q;},order(){return q;},limit(n){calls.push(['limit',n]);return q;},setHeader(k,v){calls.push(['header',v]);return q;},abortSignal(){return q;},async maybeSingle(){return {data:connections[connectionsRead++],error:null};},then(resolve,reject){return (stall?stall():Promise.resolve({data:rows,error:null})).then(resolve,reject);}};
  return q;
 }};return {db,calls};
}
const run=(f,who=viewer,target=player,signal=new AbortController().signal)=>readVisibleCareer(f.db,target,who,signal);
test('peer history checks accepted connection twice and projects no private or owner metadata',async()=>{
 const f=fixture({rows:[row(3),row(4,{is_public:false})]});const result=await run(f);
 assert.equal(result.rows.length,1);assert.equal(result.rows[0].player_id,undefined);
 assert.equal(f.calls.filter(c=>c[0]==='select'&&c[1]==='player_contact_requests').length,2);
 assert.ok(f.calls.some(c=>c[0]==='eq'&&c[1]==='is_public'&&c[2]===true));
});
test('withdrawn or replaced connection cannot disclose a pending history read',async()=>{
 for(const second of [null,{id:id(6)}]) await assert.rejects(run(fixture({connections:[{id:id(5)},second]})),Error);
});
test('malformed connection does not issue career query',async()=>{
 const f=fixture({connections:[{id:'bad'}]});await assert.rejects(run(f));assert.equal(f.calls.some(c=>c[1]==='player_career_stops'),false);
});
test('wrong player response is rejected even when other rows match',async()=>{
 await assert.rejects(run(fixture({rows:[row(3),row(4,{player_id:id(99)})]})),/Career access unavailable/);
});
test('exactly 100 is complete, 101 is partial, larger response rejected',async()=>{
 for(const n of [100,101]){const f=fixture({rows:Array.from({length:n},(_,i)=>row(i+10))});const r=await run(f);assert.equal(r.rows.length,100);assert.equal(r.limited,n===101);assert.ok(f.calls.some(c=>c[0]==='limit'&&c[1]===101));}
 await assert.rejects(run(fixture({rows:Array.from({length:102},(_,i)=>row(i+10))})));
});
test('owner may read private history; no peer permission lookup',async()=>{
 const f=fixture({rows:[row(3,{player_id:owner,is_public:false})]});assert.equal((await run(f,viewer,owner)).rows[0].is_public,false);assert.equal(f.calls.some(c=>c[1]==='player_contact_requests'),false);
});
test('malformed bearer and wrong account fail before querying',async()=>{
 for(const [user,token] of [[owner,'two tokens'],[id(9),'token'],[owner,'x'.repeat(16385)]]){const f=fixture({session:()=>({data:{session:{user:{id:user},access_token:token}},error:null})});await assert.rejects(run(f));assert.equal(f.calls.length,0);}
});
test('cancelled history query settles even when transport ignores abort',async()=>{
 let started,release;const ready=new Promise(r=>started=r);const f=fixture({stall:()=>{started();return new Promise(r=>release=r);}});const c=new AbortController();const pending=run(f,viewer,player,c.signal);const rejected=assert.rejects(pending,/cancelled/);await ready;c.abort();await rejected;release({data:[row(3)],error:null});await new Promise(r=>setImmediate(r));assert.equal(f.calls.filter(c=>c[1]==='player_contact_requests').length,1);
});
test('duplicate IDs with different case are not double-counted',()=>{
 const r=row(3,{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});assert.equal(projectCareerStops([r,{...r,id:r.id.toUpperCase()}],false).length,1);
});
test('denied connection still produces explicit connection requirement',async()=>{
 await assert.rejects(run(fixture({connections:[null]})),CareerConnectionRequired);
});
