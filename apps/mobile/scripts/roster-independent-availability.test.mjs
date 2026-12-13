import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readTeamRoster} from '../src/native/teamRoster.ts';
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const viewer={id:id(1),accountType:'player'}, team=id(2);
const history=[{player_id:id(3),team_id:team,is_public:true,seasons:'2025–26'}];
const openings=[{id:id(4),team_id:team,status:'open',title:'Guard opening',description:null,season:null,expires_at:null}];
const ok=data=>({data,error:null});
const failed=(code,data=null)=>({data,error:{code,message:'fixture failure'}});
function fixture(h=ok(history),o=ok(openings),{replaced=false}={}){
 const paths=[];let reads=0;
 const chain=result=>{const q={};for(const method of ['select','eq','order','limit','or','setHeader'])q[method]=()=>q;q.abortSignal=async()=>result;return q;};
 const client={auth:{getSession:async()=>({error:null,data:{session:{user:{id:viewer.id},access_token:replaced&&++reads>1?'replacement':'fixture'}}})},from(name){paths.push(name);if(name==='player_career_stops')return chain(h);if(name==='team_roster_spots')return chain(o);throw Error('unexpected table');},rpc(name,args){paths.push(name);assert.equal(name,'get_public_player_profile');assert.equal(args.p_user_id,id(3));return chain(ok([{id:id(3),display_name:'Visible player',player_position:'PG',player_verified:true}]));}};
 return {paths,run:(opportunities=true,career=true)=>readTeamRoster(client,team,viewer,new Date(),undefined,opportunities,career)};
}
for(const code of ['42P01','42703','PGRST204','PGRST205'])test(`missing opportunities schema (${code}) keeps authorized history`,async()=>{
 const f=fixture(ok(history),failed(code,openings));const r=await f.run();
 assert.equal(r.historyAvailable,true);assert.equal(r.opportunitiesAvailable,false);assert.equal(r.opportunitiesUnavailable,true);assert.equal(r.historyUnavailable,false);assert.equal(r.players[0].name,'Visible player');assert.deepEqual(r.spots,[]);
});
test('missing history schema keeps authorized openings without profile queries',async()=>{const f=fixture(failed('42P01',history));const r=await f.run();assert.equal(r.historyUnavailable,true);assert.equal(r.historyAvailable,false);assert.equal(r.opportunitiesAvailable,true);assert.deepEqual(r.players,[]);assert.equal(r.spots[0].id,id(4));assert.ok(!f.paths.includes('get_public_player_profile'));});
test('both missing schemas or single enabled missing schema fail closed',async()=>{await assert.rejects(fixture(failed('42P01'),failed('PGRST205')).run(),/could not load/);await assert.rejects(fixture(failed('42P01')).run(false,true),/could not load/);await assert.rejects(fixture(ok(history),failed('42P01')).run(true,false),/could not load/);});
for(const code of ['42501','PGRST301','PGRST116','UNKNOWN'])test(`non-schema error ${code} does not expose partial data`,async()=>{const f=fixture(ok(history),failed(code));await assert.rejects(f.run(),/could not load/);assert.ok(!f.paths.includes('get_public_player_profile'));});
test('malformed and oversized successful responses still fail closed',async()=>{for(const data of [null,{},Array(25).fill(history[0])])await assert.rejects(fixture(ok(data),failed('42P01')).run(),/could not load/);});
test('session replacement prevents partial readback',async()=>{const f=fixture(ok(history),failed('42P01'),{replaced:true});await assert.rejects(f.run(),/access changed/);assert.ok(!f.paths.includes('get_public_player_profile'));});
test('disabled sections are never queried or mislabeled unavailable',async()=>{const f=fixture();const r=await f.run(false,true);assert.equal(r.opportunitiesUnavailable,false);assert.equal(r.opportunitiesAvailable,false);assert.ok(!f.paths.includes('team_roster_spots'));});
test('empty successful results remain distinct from missing schema',async()=>{const r=await fixture(ok([]),ok([])).run();assert.equal(r.historyAvailable,true);assert.equal(r.opportunitiesAvailable,true);assert.deepEqual(r.players,[]);assert.deepEqual(r.spots,[]);});
test('native UI explicitly labels both missing sources and provides refresh',()=>{const ui=readFileSync(new URL('../components/TeamRoster.tsx',import.meta.url),'utf8');assert.match(ui,/historyUnavailable.*Historical player research is temporarily unavailable/);assert.match(ui,/opportunitiesUnavailable.*Roster opportunities are temporarily unavailable/);assert.match(ui,/Refresh roster research/);});
