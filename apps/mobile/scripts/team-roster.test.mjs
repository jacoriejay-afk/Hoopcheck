import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readTeamRoster } from '../src/native/teamRoster.ts';
import { summarizeCareer } from '../src/native/careerSummary.ts';
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
function client(request) { const db = createClient('https://fixture.supabase.co','fixture',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:request}}); db.auth.getSession=async()=>({error:null,data:{session:{user:{id:id(1)},access_token:'fixture-token'}}}); return db; }
test('roster refuses fans and malformed identities before any database request',async()=>{
 let calls=0;const db=client(async()=>{calls++;return Response.json([]);});
 for(const viewer of [{id:id(1),accountType:'fan'},{id:'invalid',accountType:'player'}]) await assert.rejects(readTeamRoster(db,id(2),viewer));
 assert.equal(calls,0);
});
test('roster uses opt-in history and canonical player projections; private players and expired spots stay absent',async()=>{
 const calls=[];
 const db=client(async(input,options)=>{
  const url=new URL(String(input));calls.push(url.pathname);assert.equal(new Headers(options.headers).get('authorization'),'Bearer fixture-token');
  if(url.pathname.endsWith('/player_career_stops')){
   assert.equal(url.searchParams.get('team_id'),'eq.'+id(2));assert.equal(url.searchParams.get('is_public'),'eq.true');
   assert.equal(url.searchParams.get('limit'),'24');
   return Response.json([{player_id:id(3),team_name:'Club',seasons:'2025–26',team_id:id(2),is_public:true},{player_id:id(4),team_name:'Club',seasons:'PRIVATE',team_id:id(2),is_public:true},{player_id:id(9),team_name:'Other',seasons:'HIDDEN',team_id:id(2),is_public:false}]);
  }
  if(url.pathname.endsWith('/team_roster_spots')){
   assert.equal(url.searchParams.get('status'),'eq.open');assert.equal(url.searchParams.get('team_id'),'eq.'+id(2));
   return Response.json([{id:id(5),title:'Guard opening',description:'Contact the club',season:'2026',expires_at:null,team_id:id(2),status:'open'},{id:id(6),title:'EXPIRED',expires_at:'2000-01-01T00:00:00Z',team_id:id(2),status:'open'},{id:id(7),title:'CLOSED',expires_at:null,team_id:id(2),status:'closed'},{id:id(8),title:'WRONG CLUB',expires_at:null,team_id:id(9),status:'open'}]);
  }
  const body=JSON.parse(options.body);
  if(url.pathname.endsWith('/get_public_player_profile'))return Response.json(body.p_user_id===id(3)?[{id:id(3),display_name:'Visible player',player_position:'PG',player_verified:true,current_country:'DO NOT COPY'}]:[]);
  if(url.pathname.endsWith('/is_player_country_public'))return Response.json(false);
  throw Error('Forbidden data path '+url.pathname);
 });
 const result=await readTeamRoster(db,id(2),{id:id(1),accountType:'player'});
 assert.equal(result.players.length,1);assert.equal(result.players[0].name,'Visible player');assert.deepEqual(result.players[0].seasons,['2025–26']);
 assert.equal(result.opportunitiesPartial,true);assert.deepEqual(result.spots.map(row=>row.title),['Guard opening']);assert.ok(!JSON.stringify(result).includes('DO NOT COPY'));assert.ok(!JSON.stringify(result).includes('PRIVATE'));assert.ok(!JSON.stringify(result).includes('HIDDEN'));assert.ok(!JSON.stringify(result).includes('CLOSED'));assert.ok(!JSON.stringify(result).includes('WRONG CLUB'));
 assert.ok(!calls.some(path=>path==='/rest/v1/profiles'||path.endsWith('/is_player_country_public')));
});
test('career summaries count distinct returned records without inferring seasons or performance averages',()=>{
 const row={id:'1',team_name:' Club ',country:'Spain',seasons:'2025–26'};
 assert.deepEqual(summarizeCareer([row,row,{id:'2',team_name:'club',country:'SPAIN',seasons:'2026–27'}]),{stops:2,teams:1,countries:1});
 assert.deepEqual(summarizeCareer([]),{stops:0,teams:0,countries:0});
});

test('wrong account, changed bearer and aborted roster requests fail closed',async()=>{
 let calls=0;const db=client(async()=>{calls++;return Response.json([]);});
 db.auth.getSession=async()=>({error:null,data:{session:{user:{id:id(9)},access_token:'other'}}});
 await assert.rejects(readTeamRoster(db,id(2),{id:id(1),accountType:'player'}));assert.equal(calls,0);
 let reads=0;db.auth.getSession=async()=>({error:null,data:{session:{user:{id:id(1)},access_token:++reads===1?'fixture-token':'new-token'}}});
 await assert.rejects(readTeamRoster(db,id(2),{id:id(1),accountType:'player'}),/changed/);
 const count=calls;const ctrl=new AbortController();ctrl.abort();
 await assert.rejects(readTeamRoster(db,id(2),{id:id(1),accountType:'player'},new Date(),ctrl.signal));assert.equal(calls,count);
});
test('roster read never falls back to the private owner projection',async()=>{
 const db=client(async(input)=>{
  const url=new URL(String(input));
  if(url.pathname.endsWith('/player_career_stops'))return Response.json([{player_id:id(1),team_name:'Club',seasons:'2025',team_id:id(2),is_public:true}]);
  if(url.pathname.endsWith('/team_roster_spots')||url.pathname.endsWith('/get_public_player_profile'))return Response.json([]);
  throw Error('Unexpected private path');
 });
 const result=await readTeamRoster(db,id(2),{id:id(1),accountType:'player'});
 assert.deepEqual(result.players,[]);
});

test('roster cancellation rejects even if transport ignores abort',async()=>{
 const outer=new AbortController();let start;const started=new Promise(resolve=>{start=resolve});
 const db=client(async()=>{start();return new Promise(()=>{})});
 const pending=readTeamRoster(db,id(2),{id:id(1),accountType:'player'},new Date(),outer.signal);
 await started;outer.abort();await assert.rejects(pending,/cancelled/);
});
test('roster rejects oversized results and wrong or multiple profile identities',async()=>{
 const viewer={id:id(1),accountType:'player'};
 const oversized=client(async input=>Response.json(new URL(String(input)).pathname.endsWith('/player_career_stops')?Array(25).fill({player_id:id(3),team_id:id(2),is_public:true}):[]));
 await assert.rejects(readTeamRoster(oversized,id(2),viewer),/could not load/);
 for(const profiles of [[{id:id(4)}],[{id:id(3)},{id:id(3)}]]){
 const db=client(async input=>{const path=new URL(String(input)).pathname;if(path.endsWith('/player_career_stops'))return Response.json([{player_id:id(3),seasons:'2026',team_id:id(2),is_public:true}]);if(path.endsWith('/team_roster_spots'))return Response.json([]);if(path.endsWith('/get_public_player_profile'))return Response.json(profiles);throw Error('Unexpected request');});
 const result=await readTeamRoster(db,id(2),viewer);assert.deepEqual(result.players,[]);assert.equal(result.partial,true);
 }
});

test("historical roster research works without the unprovisioned opportunities table",async()=>{
 const paths=[];
 const db=client(async(input)=>{
  const path=new URL(String(input)).pathname;paths.push(path);
  if(path.endsWith('/player_career_stops'))return Response.json([{player_id:id(3),team_name:'Club',seasons:'2025',team_id:id(2),is_public:true}]);
  if(path.endsWith('/get_public_player_profile'))return Response.json([{id:id(3),display_name:'Visible player',player_verified:true}]);
  throw Error('Unexpected table '+path);
 });
 const result=await readTeamRoster(db,id(2),{id:id(1),accountType:'player'},new Date(),undefined,false);
 assert.equal(result.players.length,1);assert.equal(result.players[0].name,'Visible player');
 assert.equal(result.opportunitiesAvailable,false);assert.deepEqual(result.spots,[]);
 assert.ok(!paths.some(path=>path.endsWith('/team_roster_spots')));
});

test("native roster distinguishes an empty result from rejected listing rows",async()=>{
 const viewer={id:id(1),accountType:'player'};
 const valid={id:id(5),title:'Guard opening',description:null,season:null,expires_at:null,team_id:id(2),status:'open'};
 for(const [rows,count,partial] of [[[],0,false],[[valid],1,false],[[valid,valid],1,true],[[{...valid,description:42}],0,true],[[{...valid,team_id:id(3)}],0,true]]){
  const db=client(async input=>Response.json(new URL(String(input)).pathname.endsWith('/team_roster_spots')?rows:[]));
  const result=await readTeamRoster(db,id(2),viewer);
  assert.equal(result.spots.length,count);assert.equal(result.opportunitiesPartial,partial);
 }
});


test("immediate roster cancellation prevents even a queued auth read",async()=>{
 const controller=new AbortController();let reads=0;const db={auth:{getSession:async()=>{reads++;throw Error("unexpected auth");}}};
 const pending=readTeamRoster(db,id(2),{id:id(1),accountType:"player"},new Date(),controller.signal);
 controller.abort();await assert.rejects(pending,/cancelled/);assert.equal(reads,0);
});

test("club-listed openings can run without enabling career history, statistics or profile discovery",async()=>{
 const paths=[];
 const viewer={id:id(1),accountType:"player"};
 const valid={id:id(5),title:"Guard opening",description:null,season:null,expires_at:null,team_id:id(2),status:"open"};
 const db=client(async input=>{
  const path=new URL(String(input)).pathname;paths.push(path);
  if(path.endsWith("/team_roster_spots"))return Response.json([valid]);
  throw Error("Unapproved historical or profile read");
 });
 const result=await readTeamRoster(db,id(2),viewer,new Date(),undefined,true,false);
 assert.equal(result.historyAvailable,false);assert.equal(result.opportunitiesAvailable,true);
 assert.deepEqual(result.players,[]);assert.deepEqual(result.spots.map(row=>row.id),[id(5)]);
 assert.deepEqual(paths,["/rest/v1/team_roster_spots"]);
 await assert.rejects(readTeamRoster(db,id(2),viewer,new Date(),undefined,false,false));
 assert.equal(paths.length,1);
});

test("women's linked player research validates scope, role, privacy and response identity",async()=>{
 const {readWomensLinkedPlayers}=await import("../src/native/womensLinkedPlayers.ts");
 const viewer={id:id(1),accountType:"player"},row={id:id(3),display_name:"Visible",username:null,position:"PG",account_type:"player",profile_visibility:"public",selected_womens_team_id:id(2)};
 let calls=0;
 const db=client(async(input,options)=>{
  calls++;const url=new URL(String(input));assert.equal(url.pathname,"/rest/v1/profiles");
  assert.equal(url.searchParams.get("selected_womens_team_id"),"eq."+id(2));assert.equal(url.searchParams.has("selected_team_id"),false);
  assert.equal(url.searchParams.get("profile_visibility"),"eq.public");assert.equal(url.searchParams.get("account_type"),"eq.player");
  assert.equal(new Headers(options.headers).get("authorization"),"Bearer fixture-token");return Response.json([row]);
 });
 const signal=new AbortController().signal;
 assert.deepEqual(await readWomensLinkedPlayers(db,id(2),viewer,signal),{players:[{id:id(3),name:"Visible",position:"PG"}],limited:false});
 await assert.rejects(readWomensLinkedPlayers(db,id(2),{...viewer,accountType:"fan"},signal));assert.equal(calls,1);
 for(const rows of [[{...row,selected_womens_team_id:id(9)}],[{...row,profile_visibility:"private"}],[row,row],[{...row,account_type:"coach"}]]){
  await assert.rejects(readWomensLinkedPlayers(client(async()=>Response.json(rows)),id(2),viewer,signal),/Unexpected roster/);
 }
});
test("women's linked player research distinguishes empty, failed and changed sessions",async()=>{
 const {readWomensLinkedPlayers}=await import("../src/native/womensLinkedPlayers.ts");
 const viewer={id:id(1),accountType:"player"},signal=new AbortController().signal;
 assert.deepEqual(await readWomensLinkedPlayers(client(async()=>Response.json([])),id(2),viewer,signal),{players:[],limited:false});
 await assert.rejects(readWomensLinkedPlayers(client(async()=>new Response("unavailable",{status:503})),id(2),viewer,signal));
 const db=client(async()=>Response.json([]));let reads=0;
 db.auth.getSession=async()=>({error:null,data:{session:{user:{id:++reads===1?id(1):id(9)},access_token:"fixture-token"}}});
 await assert.rejects(readWomensLinkedPlayers(db,id(2),viewer,signal),/changed/);
});

test("linked roster pages share exact men's and women's scope and reject untrusted lookahead rows",async()=>{
 const {linkedRosterField,linkedRosterRange,projectLinkedRoster}=await import("../src/native/linkedRosterProjection.ts");
 assert.deepEqual(linkedRosterRange(0),{start:0,end:100});assert.deepEqual(linkedRosterRange(1),{start:100,end:200});
 assert.throws(()=>linkedRosterRange(-1));assert.throws(()=>linkedRosterRange(101));assert.throws(()=>linkedRosterField("other"));
 const row={id:id(3),display_name:"Player",username:null,position:"PG",account_type:"player",profile_visibility:"public",selected_team_id:id(2),selected_womens_team_id:id(9)};
 assert.equal(projectLinkedRoster([row],"teams",id(2)).players[0].name,"Player");
 assert.throws(()=>projectLinkedRoster([row],"womens_teams",id(2)),/Unexpected roster/);
 assert.equal(projectLinkedRoster([row],"womens_teams",id(9)).players.length,1);
 const rows=Array.from({length:101},(_,i)=>({...row,id:id(i+20)}));
 assert.equal(projectLinkedRoster(rows,"teams",id(2)).players.length,100);
 assert.equal(projectLinkedRoster(rows,"teams",id(2)).limited,true);
 assert.throws(()=>projectLinkedRoster([...rows.slice(0,100),{...rows[100],profile_visibility:"private"}],"teams",id(2)),/Unexpected roster/);
});
test("women's native linked roster fetches subsequent pages with stable ordering and unchanged session fences",async()=>{
 const {readWomensLinkedPlayers}=await import("../src/native/womensLinkedPlayers.ts");
 const viewer={id:id(1),accountType:"player"},signal=new AbortController().signal;
 let calls=0;
 const db=client(async(input,options)=>{
  calls++;const url=new URL(String(input));
  assert.equal(url.searchParams.get("offset"),"100");assert.equal(url.searchParams.get("limit"),"101");
  assert.equal(url.searchParams.get("order"),"display_name.asc,id.asc");assert.equal(new Headers(options.headers).get("authorization"),"Bearer fixture-token");
  return Response.json([]);
 });
 assert.deepEqual(await readWomensLinkedPlayers(db,id(2),viewer,signal,1),{players:[],limited:false});
 await assert.rejects(readWomensLinkedPlayers(db,id(2),viewer,signal,101));assert.equal(calls,1);
});

test('roster tolerates same-session token rotation but not a replacement session',async()=>{
 const sid='55555555-5555-4555-8555-555555555555', otherSid='66666666-6666-4666-8666-666666666666';
 const jwt=(session_id,serial)=>'header.'+Buffer.from(JSON.stringify({session_id,serial})).toString('base64url')+'.fixture';
 for(const [next,ok] of [[jwt(sid,1),true],[jwt(otherSid,1),false]]){
  let reads=0;const db=client(async()=>Response.json([]));
  db.auth.getSession=async()=>({error:null,data:{session:{user:{id:id(1)},access_token:++reads===1?jwt(sid,0):next}}});
  if(ok){const result=await readTeamRoster(db,id(2),{id:id(1),accountType:'player'});assert.deepEqual(result.players,[]);assert.deepEqual(result.spots,[]);}
  else await assert.rejects(readTeamRoster(db,id(2),{id:id(1),accountType:'player'}),/Roster access changed/);
 }
});
