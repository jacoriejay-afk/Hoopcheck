import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { readBasketballSide, saveBasketballSide, readLinkedLiveGame, readLiveGames, readGameRoom, sendGameMessage, setGameChatControl, reportGameMessage, readPrediction, pickGameWinner, predictionMatchupReady } from '../src/native/liveGames.ts';
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const now=new Date('2026-11-18T12:00:00Z');
const game=(n,overrides={})=>({id:id(n),team_id:id(10),opponent_team_id:id(11),opponent_name:'Away',status:'scheduled',scheduled_at:'2026-11-18T12:30:00Z',...overrides});
const client=request=>createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:request}});
function withSession(db,uid=id(30)){db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:'fixture-account-token'}},error:null});return db;}
test('game discovery preserves side identity including away women and excludes stale scheduled fixtures',async()=>{
  const calls=[];
  const db=client(async input=>{const url=new URL(String(input));calls.push(url);return Response.json(url.pathname.endsWith('/fan_live_games')?[game(1),game(2,{scheduled_at:'2026-11-18T07:00:00Z'}),game(3,{team_id:id(12),opponent_team_id:id(13)})]:url.pathname.endsWith('/womens_teams')?[{id:id(11),name:'Away Women'}]:[]);});
  const data=await readLiveGames(db,'womens',null,now);
  assert.deepEqual(data.games.map(x=>x.id),[id(1)]);assert.equal(data.teams[id(11)].name,'Away Women');
  assert.equal(calls[0].searchParams.get('gte'),null);
  assert.deepEqual(calls[0].searchParams.getAll('scheduled_at'),['gte.2026-11-17T00:00:00.000Z','lte.2026-12-02T12:00:00.000Z']);
  assert.equal(calls[0].searchParams.getAll('scheduled_at').length,2,'Both window bounds precede the game cap');
  assert.equal(calls[0].searchParams.get('limit'),'500');assert.equal(calls[0].searchParams.get('order'),'scheduled_at.asc.nullslast,id.asc');
  assert.equal(calls.find(url=>url.pathname.endsWith('/teams')).searchParams.get('basketball_type'),'eq.womens');
  assert.ok(!/email|salary/.test(calls[0].searchParams.get('select')));
});
test('free player listing uses existing bearer prediction API and never bypasses game-table RLS',async()=>{
  const calls=[];
  const db=client(async input=>{const url=new URL(String(input));calls.push(url.pathname);return Response.json([{id:id(10),name:'Home'}]);});
  let call;
  const result=await readLiveGames(db,'mens',{origin:'https://api.test',token:'fixture'},now,async(...args)=>{call=args;return Response.json({games:[game(1)]});});
  assert.equal(result.games.length,1);assert.ok(!calls.includes('/rest/v1/fan_live_games'));
  assert.equal(call[0],'https://api.test/api/game-predictions?mode=games');assert.equal(call[1].headers.Authorization,'Bearer fixture');assert.equal(call[1].cache,'no-store');assert.equal(call[1].redirect,'error');
  await assert.rejects(readLiveGames(db,'mens',{origin:'https://api.test/path',token:'fixture'},now));
});
test('chat trusts authoritative boolean room state, owns controls, and excludes hidden authors',async()=>{
  const calls=[];
  const messages=[{id:id(5),body:'Visible',user_id:id(20),created_at:'2026-11-18T12:00:00Z'},{id:id(6),body:'Hidden',user_id:id(21),created_at:'2026-11-18T11:59:00Z'},{id:id(7),body:'Globally blocked',user_id:id(22),created_at:'2026-11-18T11:58:00Z'}];
  const db=client(async(input,options)=>{const url=new URL(String(input));calls.push({url,options});return Response.json(url.pathname.endsWith('/fan_live_chat_room_open')?true:url.pathname.endsWith('/fan_live_chat_user_controls')?[{target_user_id:id(21),is_muted:true,is_blocked:false}]:url.pathname.endsWith('/fan_live_chat_messages')?messages:url.pathname.endsWith('/user_blocks')?[{blocked_id:id(22)}]:[{id:id(20),display_name:'Visible member'}]);});
  const room=await readGameRoom(withSession(db),id(1),id(30));assert.equal(room.open,true);assert.deepEqual(room.messages.map(x=>x.body),['Visible']);
  const controls=calls.find(c=>c.url.pathname.endsWith('/fan_live_chat_user_controls')).url.searchParams;assert.equal(controls.get('user_id'),`eq.${id(30)}`);
  const query=calls.find(c=>c.url.pathname.endsWith('/fan_live_chat_messages')).url.searchParams;assert.equal(query.get('game_id'),`eq.${id(1)}`);assert.equal(query.get('order'),'created_at.desc,id.desc');assert.equal(query.get('limit'),'200');
  assert.ok(!calls.at(-1).url.searchParams.get('id').includes(id(21)));assert.ok(!calls.at(-1).url.searchParams.get('id').includes(id(22)));assert.equal(calls.find(c=>c.url.pathname.endsWith('/user_blocks')).url.searchParams.get('blocker_id'),`eq.${id(30)}`);
  for(const flag of [false,'true']){
    const paths=[];const closed=client(async input=>{const p=new URL(String(input)).pathname;paths.push(p);return Response.json(p.endsWith('/fan_live_chat_room_open')?flag:[]);});
    if(flag===false)assert.equal((await readGameRoom(withSession(closed),id(1),id(30))).messages.length,0);else await assert.rejects(readGameRoom(withSession(closed),id(1),id(30)));
    assert.ok(!paths.includes('/rest/v1/fan_live_chat_messages'));
  }
});
test('sending checks room, retains server slow-mode and owns exact game/user body',async()=>{
  const calls=[];const db=client(async(input,options)=>{const url=new URL(String(input));calls.push({url,options});return Response.json(url.pathname.includes('/rpc/')?true:{id:id(5),user_id:id(30),body:'Hello',created_at:now.toISOString()});});
  await sendGameMessage(withSession(db),id(1),id(30),' Hello ');assert.deepEqual(JSON.parse(calls[1].options.body),{game_id:id(1),user_id:id(30),body:'Hello'});
  await assert.rejects(sendGameMessage(db,id(1),id(30),'x'.repeat(501)));assert.equal(calls.length,2);
  const slow=client(async input=>String(input).includes('/rpc/')?Response.json(true):Response.json({message:'SLOW_MODE'},{status:400}));await assert.rejects(sendGameMessage(withSession(slow),id(1),id(30),'Hello'),/two seconds.*retained/);
  const closed=client(async()=>Response.json(false));await assert.rejects(sendGameMessage(withSession(closed),id(1),id(30),'Hello'),/closed/);
});
test('block/mute and reporting preserve owned identity and reject invalid/self targets before writes',async()=>{
  const calls=[];const db=client(async(input,options)=>{calls.push({url:new URL(String(input)),options});return new Response(null,{status:204});});
  await setGameChatControl(withSession(db),id(30),id(20),true,false);let body=JSON.parse(calls[0].options.body);assert.equal(body.user_id,id(30));assert.equal(body.target_user_id,id(20));assert.equal(body.is_blocked,true);assert.equal(body.is_muted,false);
  const message={id:id(5),user_id:id(20),body:'Text',created_at:now.toISOString()};
  await reportGameMessage(db,id(1),id(30),message,'spam',' context ');assert.deepEqual(JSON.parse(calls[1].options.body),{game_id:id(1),reporter_id:id(30),message_id:id(5),reported_user_id:id(20),reason:'spam',details:'context'});
  await assert.rejects(setGameChatControl(db,id(30),id(30),true,false));await assert.rejects(reportGameMessage(db,id(1),id(20),message,'spam',''));await assert.rejects(reportGameMessage(db,id(1),id(30),message,'anything',''));assert.equal(calls.length,2);
});
test('predictions use verified server state and never fabricate lock, counts or results',async()=>{
  const data={my_pick:null,locked:false,total_picks:0,results:null};const calls=[];const fetcher=async(url,options)=>{calls.push({url,options});return Response.json(data);};
  assert.deepEqual(await readPrediction('https://api.test','token',id(1),fetcher),data);
  assert.equal(calls[0].options.headers.Authorization,'Bearer token');
  for(const invalid of [{...data,locked:'false'},{...data,total_picks:-1},{...data,results:{winner_team_id:id(10),total_picks:1,correct_picks:1,winner_percent:101}}])await assert.rejects(readPrediction('https://api.test','token',id(1),async()=>Response.json(invalid)));
  await pickGameWinner('https://api.test','token',id(1),id(10),async(_,options)=>{assert.deepEqual(JSON.parse(options.body),{gameId:id(1),pickedTeamId:id(10)});return Response.json({ok:true,picked_team_id:id(10)});});
  await assert.rejects(pickGameWinner('https://api.test','token',id(1),id(10),async()=>Response.json({error:'locked'},{status:409})),/locked/);
});


test('basketball preference reads and explicit saves target only the caller and confirm durable result',async()=>{
  const calls=[];const db=client(async(input,options)=>{calls.push({url:new URL(String(input)),options});return Response.json({preferred_basketball_side:'womens'});});
  assert.equal(await readBasketballSide(withSession(db),id(30)),'womens');await saveBasketballSide(db,id(30),'womens');
  for(const call of calls)assert.equal(call.url.searchParams.get('id'),`eq.${id(30)}`);
  assert.equal(calls[0].options.method,'GET');assert.equal(calls[1].options.method,'PATCH');assert.deepEqual(JSON.parse(calls[1].options.body),{preferred_basketball_side:'womens'});
  await assert.rejects(saveBasketballSide(withSession(client(async()=>Response.json(null))),id(30),'womens'));
  for(const call of calls)assert.equal(new Headers(call.options.headers).get('authorization'),'Bearer fixture-account-token');
});

test('unresponsive game requests abort after the native deadline instead of leaving an infinite loader',async(t)=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let started;const registered=new Promise(resolve=>{started=resolve;});
  const db=client(async(_,options)=>new Promise((resolve,reject)=>{options.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});started();}));
  const pending=readBasketballSide(withSession(db),id(30));await registered;t.mock.timers.tick(15000);await assert.rejects(pending,/could not load/);
});

test("predictions require both distinct mapped team IDs",()=>{
 assert.equal(predictionMatchupReady(game(1)),true);
 for(const opponent_team_id of [null,"", "unknown",id(10)])assert.equal(predictionMatchupReady(game(1,{opponent_team_id})),false);
 assert.equal(predictionMatchupReady(game(1,{team_id:"invalid"})),false);
 assert.equal(predictionMatchupReady({team_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",opponent_team_id:"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"}),false);
});

test('native score source presentation hides expired, future, unverified and final fallback scores',async()=>{
  const {nativeScoreDisplay,gameDisplayState}=await import('../src/native/gameFreshness.ts');
  const stamp=now.getTime();
  const row={...game(1,{status:'live',started_at:'2026-11-18T11:00:00Z',home_score:91,away_score:98,score_updated_at:new Date(stamp-60000).toISOString()}),score_source:'balldontlie-nba'};
  assert.deepEqual(nativeScoreDisplay(row,stamp),{homeScore:91,awayScore:98,sourceLabel:'BALLDONTLIE · Backup source',warning:null,showPeriod:false});
  assert.equal(gameDisplayState(row,stamp,stamp).isLive,true);
  for(const change of [{score_updated_at:new Date(stamp-300001).toISOString()},{score_updated_at:new Date(stamp+1).toISOString()},{status:'final'},{home_score:null},{score_source:'unrecognized'}]){
    const display=nativeScoreDisplay({...row,...change},stamp);
    assert.equal(display.homeScore,null);assert.equal(display.awayScore,null);assert.ok(display.warning);
  }
  assert.equal(gameDisplayState(row,stamp+300000,stamp+300000).isLive,false);
  const primary={...row,score_source:'primary',provider_source:'api-sports-basketball',home_score:80,away_score:90};
  assert.deepEqual(nativeScoreDisplay(primary,stamp),{homeScore:80,awayScore:90,sourceLabel:'API-Sports',warning:null,showPeriod:true});
  assert.equal(nativeScoreDisplay({...primary,home_score:-1},stamp).homeScore,null);
  assert.equal(nativeScoreDisplay({...primary,score_source:undefined,provider_source:undefined},stamp).sourceLabel,null);
});

test("exact linked game verifies identity and includes legacy women's away teams outside discovery", async () => {
 const calls = [];
 const db = withSession(client(async (input, options) => {
   const url=new URL(String(input)); calls.push(url);
   assert.equal(new Headers(options.headers).get("authorization"),"Bearer fixture-account-token");
   if(url.pathname.endsWith("/fan_live_games")){
     assert.equal(url.searchParams.get("id"),`eq.${id(1)}`);
     assert.equal(url.searchParams.has("scheduled_at"),false);
     return Response.json(game(1,{scheduled_at:"2025-01-01T00:00:00Z"}));
   }
   assert.equal(url.searchParams.has("basketball_type"),false);
   return Response.json(url.pathname.endsWith("/womens_teams")?[{id:id(11),name:"Away women"}]:[]);
 }));
 const result=await readLinkedLiveGame(db,id(1),id(30),"fixture-account-token");
 assert.equal(result.games[0].id,id(1));
 assert.equal(result.teams[id(11)].name,"Away women");
 assert.equal(calls.length,3);
 await assert.rejects(readLinkedLiveGame(db,id(1),id(31),"fixture-account-token"),/session changed/);
 assert.equal(calls.length,3);
 const foreign=withSession(client(async()=>Response.json(game(2))));
 await assert.rejects(readLinkedLiveGame(foreign,id(1),id(30),"fixture-account-token"),/Invalid game response/);
});


test("game chat uses one bearer across room, blocks, controls, history and names",async()=>{
 const calls=[];
 const db=withSession(client(async(input,options)=>{
  const path=new URL(String(input)).pathname;calls.push(path);
  assert.equal(new Headers(options.headers).get("authorization"),"Bearer fixture-account-token");
  if(path.endsWith("/fan_live_chat_room_open"))return Response.json(true);
  if(path.endsWith("/fan_live_chat_messages"))return Response.json([{id:id(6),body:"Fixture",user_id:id(20),created_at:now.toISOString()}]);
  return Response.json([]);
 }));
 assert.equal((await readGameRoom(db,id(1),id(30))).messages.length,1);
 assert.equal(calls.length,5);
});
test("account replacement or token refresh during room authorization denies history and mutation",async()=>{
 for(const mutation of [false,true]){
  let reads=0;const calls=[];
  const db=client(async input=>{calls.push(new URL(String(input)).pathname);return Response.json(String(input).includes("/rpc/")?true:[]);});
  db.auth.getSession=async()=>({data:{session:{user:{id:id(30)},access_token:++reads===1?"fixture-token":"replacement-token"}},error:null});
  await assert.rejects(mutation?sendGameMessage(db,id(1),id(30),"Hello"):readGameRoom(db,id(1),id(30)),/session changed/);
  assert.ok(!calls.some(path=>path.endsWith("/fan_live_chat_messages")));
 }
});
test("different owner and invalid bearer cannot read or write a game chat",async()=>{
 let requests=0;const db=withSession(client(async()=>{requests++;return Response.json(true);}),id(31));
 await assert.rejects(readGameRoom(db,id(1),id(30)),/session changed/);
 await assert.rejects(sendGameMessage(db,id(1),id(30),"Hello"),/session changed/);
 await assert.rejects(setGameChatControl(db,id(30),id(20),true,false),/session changed/);
 await assert.rejects(reportGameMessage(db,id(1),id(30),{id:id(7),user_id:id(20),body:"Fixture",created_at:now.toISOString()},"spam",""),/session changed/);
 assert.equal(requests,0);
});

test("game room rejects malformed safety controls or history rather than displaying unverified messages",async()=>{
 const visible={id:id(5),body:"Fixture",user_id:id(20),created_at:now.toISOString()};
 for(const [badControls,badMessages] of [[[{target_user_id:id(20),is_muted:null,is_blocked:false}],[visible]],[[],[{...visible,user_id:"invalid"}]],[[],[{...visible,created_at:"invalid"}]]]){
  const db=client(async input=>{const path=new URL(String(input)).pathname;return Response.json(path.endsWith("/fan_live_chat_room_open")?true:path.endsWith("/fan_live_chat_user_controls")?badControls:path.endsWith("/fan_live_chat_messages")?badMessages:[]);});
  await assert.rejects(readGameRoom(withSession(db),id(1),id(30)),/could not be verified/);
 }
});

test("prediction responses reject impossible counts, malformed bearer tokens and null payloads",async()=>{
 const base={my_pick:null,locked:true,total_picks:3,results:{winner_team_id:id(10),total_picks:3,correct_picks:2,winner_percent:66.67}};
 assert.deepEqual(await readPrediction("https://api.test","token",id(1),async()=>Response.json(base)),base);
 for(const bad of [null,{...base,results:{...base.results,correct_picks:4}},{...base,results:{...base.results,total_picks:2}},{...base,my_pick:id(10),total_picks:0,results:null},{...base,my_pick:42}])await assert.rejects(readPrediction("https://api.test","token",id(1),async()=>Response.json(bad)));
 for(const token of ["", "two tokens", "x".repeat(16385)]){
  let requests=0;const fetcher=async()=>{requests++;return Response.json(base);};
  await assert.rejects(readPrediction("https://api.test",token,id(1),fetcher));
  await assert.rejects(pickGameWinner("https://api.test",token,id(1),id(10),fetcher));
  assert.equal(requests,0);
 }
});

test("basketball preferences reject foreign sessions and discard changed-token receipts",async()=>{
 for(const write of [false,true]){
  const run=db=>write?saveBasketballSide(db,id(30),"womens"):readBasketballSide(db,id(30));
  let calls=0;const db=withSession(client(async()=>{calls++;return Response.json({preferred_basketball_side:"womens"});}),id(31));
  await assert.rejects(run(db),/session changed/);assert.equal(calls,0);
  let reads=0;db.auth.getSession=async()=>({data:{session:{user:{id:id(30)},access_token:++reads===1?"initial":"replaced"}},error:null});
  await assert.rejects(run(db),/session changed/);assert.equal(calls,1);
 }
 await assert.rejects(readBasketballSide(withSession(client(async()=>Response.json({preferred_basketball_side:"invalid"}))),id(30)),/could not be verified/);
});


test("linked game rejects oversized tokens and discards empty or populated results after session replacement",async()=>{
 for(const row of [null,game(1)]){
  let calls=0,reads=0;
  const db=client(async()=>{calls++;return Response.json(row);});
  // Supabase's fetch wrapper may also call getSession. Replace the token only
  // after the actual game read, not on a particular SDK-internal call count.
  db.auth.getSession=async()=>{reads++;return {data:{session:{user:{id:id(30)},access_token:calls===0?"fixture-account-token":"replacement-token"}},error:null};};
  await assert.rejects(readLinkedLiveGame(db,id(1),id(30),"x".repeat(16385)),/Verify access again/);
  assert.equal(calls,0);assert.equal(reads,0);
  await assert.rejects(readLinkedLiveGame(db,id(1),id(30),"fixture-account-token"),/session changed/);
  assert.equal(calls,1);assert.ok(reads>=2);
 }
});


test("prediction transport and parsing settle at the deadline even when cancellation is ignored",async(t)=>{
 t.mock.timers.enable({apis:["setTimeout"]});
 for(const mode of ["catalog","read","pick"])for(const stage of ["fetch","json"]){
  let enter,release,calls=0,parsed=0;
  const entered=new Promise(resolve=>{enter=resolve;});
  const stall=()=>{enter();return new Promise(resolve=>{release=resolve;});};
  const request=async()=>{calls++;return stage==="fetch"?stall():{ok:true,json:()=>{parsed++;return stall();}};};
  const pending=mode==="catalog"?readLiveGames({}, "mens",{origin:"https://api.test",token:"token"},now,request):mode==="read"?readPrediction("https://api.test","token",id(1),request):pickGameWinner("https://api.test","token",id(1),id(10),request);
  const rejected=assert.rejects(pending,/could not (load|be confirmed)/);
  await entered;t.mock.timers.tick(15000);await rejected;
  release(stage==="fetch"?{ok:true,json:()=>{parsed++;return Promise.resolve({});}}:{});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);assert.equal(parsed,stage==="json"?1:0);
 }
});

test("linked game tolerates same-session token rotation but not a replacement session",async()=>{
 const sid='55555555-5555-4555-8555-555555555555', otherSid='66666666-6666-4666-8666-666666666666';
 const jwt=(session_id,serial)=>'header.'+Buffer.from(JSON.stringify({session_id,serial})).toString('base64url')+'.fixture';
 for(const [next,ok] of [[jwt(sid,1),true],[jwt(otherSid,1),false]]){
  let calls=0;const first=jwt(sid,0);
  const db=client(async()=>{calls++;return Response.json(null);});
  // Mirror the existing linked-game fixture: the token rotates only after
  // the actual game read, not on a particular SDK-internal call count.
  db.auth.getSession=async()=>({data:{session:{user:{id:id(30)},access_token:calls===0?first:next}},error:null});
  if(ok)assert.deepEqual(await readLinkedLiveGame(db,id(1),id(30),first),{games:[],teams:{}});
  else await assert.rejects(readLinkedLiveGame(db,id(1),id(30),first),/session changed/);
 }
});

test("closed web history is scoped to the exact room and captured owner while writes remain closed",async()=>{
 const calls=[];
 const rows=[
  {id:id(41),body:"Retained",user_id:id(31),created_at:now.toISOString()},
  {id:id(42),body:"Hidden reply",user_id:id(32),created_at:now.toISOString()},
 ];
 const db=withSession(client(async(input,request)=>{
  const url=new URL(String(input));calls.push(url);
  assert.equal(new Headers(request.headers).get("authorization"),"Bearer fixture-account-token");
  if(url.pathname.endsWith("/fan_live_chat_room_open"))return Response.json(false);
  if(url.pathname.endsWith("/fan_live_chat_messages")){
   assert.equal(url.searchParams.get("game_id"),"eq."+id(1));
   return Response.json(rows);
  }
  if(url.pathname.endsWith("/user_blocks"))return Response.json([{blocked_id:id(32)}]);
  if(url.pathname.endsWith("/profiles")){
   assert.equal(url.searchParams.get("id"),'in.('+id(31)+')');
   return Response.json([{id:id(31),display_name:"Visible player",avatar_url:"https://fixture.test/avatar.png"}]);
  }
  return Response.json([]);
 }));
 const read=await readGameRoom(db,id(1),id(30),{includeClosedHistory:true,includeAvatars:true});
 assert.equal(read.open,false);
 assert.deepEqual(read.messages.map(row=>row.body),["Retained"]);
 assert.deepEqual(read.avatars,{[id(31)]:"https://fixture.test/avatar.png"});
 const before=calls.length;
 await assert.rejects(readGameRoom(db,id(1),id(200),{includeClosedHistory:true}),/session changed/);
 assert.equal(calls.length,before);
 await assert.rejects(sendGameMessage(db,id(1),id(30),"Closed"),/closed/);
 assert.equal(calls.length,before+1);
});
