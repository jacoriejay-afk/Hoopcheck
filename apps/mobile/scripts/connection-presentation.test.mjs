import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visibleConnections, visibleFollowers, connectionPath, connectionCounts } from '../src/native/connectionPresentation.ts';
const id='11111111-1111-4111-8111-111111111111';
const row=(type,account_type=type)=>({target_type:type,target_id:id,id,display_name:'Member',account_type,email:'must-not-project@example.test'});
test('connection presentation retains website fan scope and drops malformed/unknown identities',()=>{
 const input=[row('team'),row('fan'),row('player'),row('agent'),{...row('team'),target_id:'../private'},null];
 assert.deepEqual(visibleConnections(input,'fan').map(r=>r.target_type),['team','fan']);
 assert.deepEqual(visibleConnections(input,'player').map(r=>r.target_type),['team','fan','player']);
 assert.equal(JSON.stringify(visibleConnections(input,'player')).includes('must-not-project'),false);
 assert.throws(()=>visibleConnections({},'player'));
});
test('connection destinations never expose player links to fans or private account types',()=>{
 assert.equal(connectionPath(row('player'),'fan'),null);
 assert.equal(connectionPath(row('player'),'unknown'),null);
 assert.equal(connectionPath(row('player','manager'),'player'),null);
 assert.equal(connectionPath(row('player'),'player'),`/players/${id}`);
 assert.equal(connectionPath(row('fan'),'fan'),`/fans/${id}`);
 assert.equal(connectionPath(row('team'),'fan'),`/teams/${id}`);
});

test('followers use the follower identity rather than the followed profile and retain role visibility',()=>{
 const fan='22222222-2222-4222-8222-222222222222', player='33333333-3333-4333-8333-333333333333';
 const inputs=[{id:fan,target_id:id,target_type:'player',account_type:'fan',display_name:'Fan',email:'private'},{id:player,target_id:id,target_type:'player',account_type:'player',display_name:'Player'},{id:player,target_id:fan,target_type:'player',account_type:'player'},{id:id,target_id:id,target_type:'player',account_type:'player'},{id:fan,target_id:id,target_type:'player',account_type:'fan'}];
 const rows=visibleFollowers(inputs,id,'player');
 assert.deepEqual(rows.map(r=>r.target_id),[fan,player]);
 assert.deepEqual(rows.map(r=>connectionPath(r,'player')),[`/fans/${fan}`,`/players/${player}`]);
 assert.equal(JSON.stringify(rows).includes('private'),false);
 assert.deepEqual(visibleFollowers(inputs,id,'fan'),[]);
 const fanRows=visibleFollowers(inputs.map(r=>({...r,target_type:'fan'})),id,'fan');
 assert.deepEqual(fanRows.map(r=>r.target_id),[fan]);
 assert.deepEqual(visibleFollowers(inputs,id,'agent'),[]);
 assert.throws(()=>visibleFollowers({},id,'player'));
});


test("following counts match visible people, not teams or duplicate relationships",()=>{
 const person="11111111-1111-4111-8111-111111111111",team="22222222-2222-4222-8222-222222222222",player="33333333-3333-4333-8333-333333333333";
 const rows=[{target_type:"fan",target_id:person},{target_type:"fan",target_id:person},{target_type:"team",target_id:team},{target_type:"player",target_id:player},{target_type:"fan",target_id:"invalid"}];
 assert.deepEqual(connectionCounts(rows,"player"),{people:2,teams:1});
 assert.deepEqual(connectionCounts(rows,"fan"),{people:1,teams:1});
 assert.throws(()=>connectionCounts(null,"player"));
});

test("canonical own graph accepts actual account roles, deduplicates historical aliases and does not invent profile links",()=>{
 const other="22222222-2222-4222-8222-222222222222";
 const account={target_type:"account",target_id:other,id:other,account_type:"coach",display_name:"Coach"};
 const rows=visibleConnections([account,{...account,target_type:"player"},{...account,target_id:id},{...account,id:id,account_type:"unverified"}],"player",true);
 assert.deepEqual(rows.map(r=>r.target_type),["account"]);
 assert.equal(connectionPath(rows[0],"player"),null);
 const followers=visibleFollowers([{...account,target_id:id,target_type:"fan"},{...account,target_id:id,target_type:"account"},{...account,target_id:other}],id,"coach",true);
 assert.equal(followers.length,1);
 assert.equal(followers[0].target_id,other);
});

test("canonical graph shows a fan's actual player connection without opening restricted research",()=>{const player={...row("player"),id,target_id:id};const rows=visibleConnections([player],"fan",true);assert.equal(rows.length,1);assert.equal(rows[0].target_type,"account");assert.equal(connectionPath(rows[0],"fan"),null);assert.equal(connectionPath(rows[0],"fan",true),`/people/${id}`);assert.equal(connectionPath({...rows[0],account_type:"unknown"},"fan",true),null);assert.equal(connectionPath(row("team"),"fan",true),`/teams/${id}`);});
