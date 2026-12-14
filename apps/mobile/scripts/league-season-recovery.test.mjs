import test from 'node:test';
import assert from 'node:assert/strict';
import {readLeagueClubs,readRecordedLeagueSeasons} from '../src/native/leagueSeasons.ts';
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const club=(n,active=true)=>({id:id(n),name:`Club ${n}`,country:'Spain',active});
function client(fn){return {from(table){const filters={};const q={select(){return q},eq(k,v){filters[k]=v;return q},not(){return q},order(){return q},in(k,v){filters[k]=v;return q},range(){return q},abortSignal(){return q},maybeSingle(){return fn(table,filters)},then(resolve,reject){return Promise.resolve().then(()=>fn(table,filters)).then(resolve,reject)}};return q;}}}
const ok=data=>({data,error:null});
const hist={season:'2025–26'};
for(const [name,rows,expected,limited] of [
 ['exact linked archived club',[club(2,false)],[id(2)],false],
 ['foreign club excluded',[club(2),club(3)],[id(2)],true],
 ['invisible club incomplete',[],[],true],
 ['malformed detail incomplete',[null],[],true],
 ['blank club name incomplete',[{...club(2),name:' '}],[],true],
])test(name,async()=>{const result=await readLeagueClubs(client((table,filters)=>table==='team_league_memberships'?(assert.equal(filters.season,hist.season),ok([{team_id:id(2)}])):ok(rows)),id(1),hist);assert.deepEqual(result.clubs.map(x=>x.id),expected);assert.equal(result.limited,limited);});
test('invalid membership marks incomplete',async()=>{const r=await readLeagueClubs(client(()=>ok([null,{team_id:'bad'}])),id(1),hist);assert.deepEqual(r.clubs,[]);assert.equal(r.limited,true)});
test('current mode excludes inactive detail',async()=>{const r=await readLeagueClubs(client((table,f)=>table==='leagues'?ok({season:'2026'}):table==='team_league_memberships'?ok([{team_id:id(2)}]):ok(f.id?[club(2,false)]:[])),id(1));assert.deepEqual(r.clubs,[]);assert.equal(r.limited,true)});
for(const kind of ['history','current','labels'])test(`${kind} abort settles despite ignored transport`,async()=>{let started;const ready=new Promise(r=>started=r);const ctrl=new AbortController();const db=client(()=>{started();return new Promise(()=>{})});const promise=kind==='labels'?readRecordedLeagueSeasons(db,id(1),ctrl.signal):readLeagueClubs(db,id(1),{...kind==='history'?hist:{},signal:ctrl.signal});await ready;ctrl.abort();await assert.rejects(promise,/could not load/)});
test('invalid page object rejected',async()=>{await assert.rejects(readLeagueClubs(client(()=>ok({})),id(1),hist),/could not load/)});
