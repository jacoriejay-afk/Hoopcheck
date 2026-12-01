import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readTeamRoster } from '../src/native/teamRoster.ts';
import { summarizeCareer } from '../src/native/careerSummary.ts';
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
function client(request,session=()=>({user:{id:id(1)},access_token:'fixture-roster-token'})) { const db=createClient('https://fixture.supabase.co','fixture',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:request}}); db.auth.getSession=async()=>({data:{session:session()},error:null}); return db; }
test('roster refuses fans and malformed identities before any database request',async()=>{
 let calls=0;const db=client(async()=>{calls++;return Response.json([]);});
 for(const viewer of [{id:id(1),accountType:'fan'},{id:'invalid',accountType:'player'}]) await assert.rejects(readTeamRoster(db,id(2),viewer));
 assert.equal(calls,0);
});
test('roster uses opt-in history and canonical player projections; private players and expired spots stay absent',async()=>{
 const calls=[];
 const db=client(async(input,options)=>{
  const url=new URL(String(input));calls.push(url.pathname);assert.equal(new Headers(options.headers).get('authorization'),'Bearer fixture-roster-token');
  if(url.pathname.endsWith('/player_career_stops')){
   assert.equal(url.searchParams.get('team_id'),'eq.'+id(2));assert.equal(url.searchParams.get('is_public'),'eq.true');
   assert.equal(url.searchParams.get('limit'),'24');
   return Response.json([{player_id:id(3),team_name:'Club',seasons:'2025–26'},{player_id:id(4),team_name:'Club',seasons:'PRIVATE'}]);
  }
  if(url.pathname.endsWith('/team_roster_spots')){
   assert.equal(url.searchParams.get('status'),'eq.open');assert.equal(url.searchParams.get('team_id'),'eq.'+id(2));
   return Response.json([{id:id(5),title:'Guard opening',description:'Contact the club',season:'2026',expires_at:null},{id:id(6),title:'EXPIRED',expires_at:'2000-01-01T00:00:00Z'}]);
  }
  const body=JSON.parse(options.body);
  if(url.pathname.endsWith('/get_public_player_profile'))return Response.json(body.p_user_id===id(3)?[{id:id(3),display_name:'Visible player',player_position:'PG',player_verified:true,current_country:'DO NOT COPY'}]:[]);
  if(url.pathname.endsWith('/is_player_country_public'))return Response.json(false);
  throw Error('Forbidden data path '+url.pathname);
 });
 const result=await readTeamRoster(db,id(2),{id:id(1),accountType:'player'});
 assert.equal(result.players.length,1);assert.equal(result.players[0].name,'Visible player');assert.deepEqual(result.players[0].seasons,['2025–26']);
 assert.deepEqual(result.spots.map(row=>row.title),['Guard opening']);assert.ok(!JSON.stringify(result).includes('DO NOT COPY'));assert.ok(!JSON.stringify(result).includes('PRIVATE'));
 assert.ok(!calls.some(path=>path==='/rest/v1/profiles'||path.endsWith('/is_player_country_public')));
});
test('career summaries count distinct returned records without inferring seasons or performance averages',()=>{
 const row={id:'1',team_name:' Club ',country:'Spain',seasons:'2025–26'};
 assert.deepEqual(summarizeCareer([row,row,{id:'2',team_name:'club',country:'SPAIN',seasons:'2026–27'}]),{stops:2,teams:1,countries:1});
 assert.deepEqual(summarizeCareer([]),{stops:0,teams:0,countries:0});
});

test('roster rejects a replaced token before returning results, even for the same account',async()=>{
 let reads=0;
 const db=client(async()=>Response.json([]),()=>({user:{id:id(1)},access_token:++reads===1?'fixture-roster-token':'replacement-token'}));
 await assert.rejects(readTeamRoster(db,id(2),{id:id(1),accountType:'player'}),/session changed/);
});
test('roster refuses missing or foreign session without data reads',async()=>{
 for(const session of [null,{user:{id:id(9)},access_token:'foreign-token'}]){
  let calls=0;const db=client(async()=>{calls++;return Response.json([])},()=>session);
  await assert.rejects(readTeamRoster(db,id(2),{id:id(1),accountType:'player'}),/Verify your account/);
  assert.equal(calls,0);
 }
});
test('roster cancellation rejects even a transport which ignores abort',async()=>{
 const outer=new AbortController();let start;const started=new Promise(resolve=>{start=resolve});
 const db=client(async()=>{start();return new Promise(()=>{})});
 const pending=readTeamRoster(db,id(2),{id:id(1),accountType:'player'},new Date(),outer.signal);
 await started;outer.abort();
 await assert.rejects(pending,/cancelled/);
});
test('roster rejects oversized responses and omits malformed or wrong-identity profiles',async()=>{
 const viewer={id:id(1),accountType:'player'};
 const oversized=client(async input=>Response.json(new URL(String(input)).pathname.endsWith('/player_career_stops')?Array(25).fill({player_id:id(3)}):[]));
 await assert.rejects(readTeamRoster(oversized,id(2),viewer),/could not load/);
 const db=client(async input=>{
  const path=new URL(String(input)).pathname;
  if(path.endsWith('/player_career_stops'))return Response.json([{player_id:id(3),seasons:'2026'}]);
  if(path.endsWith('/team_roster_spots'))return Response.json([]);
  if(path.endsWith('/get_public_player_profile'))return Response.json([{id:id(4),display_name:'Wrong identity'}]);
  throw Error('Unexpected request');
 });
 const result=await readTeamRoster(db,id(2),viewer);
 assert.deepEqual(result.players,[]);assert.equal(result.partial,true);
});
