/* eslint-disable @typescript-eslint/no-require-imports -- Isolated browser fixtures only. */
const {fulfillUnreadCount}=require("./notification-count-fixture.cjs");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const publishedMatch=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../../lib/game-schedule/release.ts'),'utf8').match(/export const gameSchedulePublished: boolean = (true|false);/);
assert.ok(publishedMatch,'Missing Game Schedule release switch');
const gameSchedulePublished=publishedMatch[1]==='true';
const base=process.env.NATIVE_TEST_URL||'http://127.0.0.1:8093';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('Local fixture only');
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
async function verify(browser,theme,role='fan',paid=true){
 const context=await browser.newContext({viewport: require("./compact-layout.cjs").viewport,colorScheme:theme});
 const uid=id(30),other=id(31),errors=[],calls=[];
 const canUseGames=paid&&['fan','player'].includes(role);
 const user={id:uid,aud:'authenticated',email:'fixture@example.test',user_metadata:{}};
 const expires=Math.floor(Date.now()/1000)+3600;
 const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,exp:expires,role:'authenticated'})).toString('base64url')+'.fixture';
 const tip=new Date(Date.now()+30*60000).toISOString();
 const games=[{id:id(1),team_id:id(10),opponent_team_id:id(11),opponent_name:'Away Men'}, {id:id(2),team_id:id(12),opponent_team_id:id(13),opponent_name:'Away Women'}].map(g=>({...g,status:'scheduled',scheduled_at:tip,home_score:null,away_score:null,ends_at:null,started_at:null,league_name:'Fixture League',country:'France',period_label:null}));
 if(paid)games.push({...games[0],id:id(3),team_id:id(14),status:'final',scheduled_at:new Date(Date.now()-3600000).toISOString(),period_label:'Q1',home_score:15,away_score:12});
 let side='mens',muted=false,blocked=false,declined=false,myPick=null,homeEmpty=false,fixtureUnavailable=false;
 let reminderSaved=false;
 const chat=[{id:id(5),user_id:other,body:'Fixture room message',created_at:new Date().toISOString()}];
 await context.routeWebSocket('**/*',socket=>socket.close()); // No real realtime connection; verify polling/reload fallback.
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),method=request.method();
  if(url.origin===new URL(base).origin)return route.continue();
  const body=request.postData()||'';calls.push({path:url.pathname,method,body,exact:url.searchParams.get("id")});
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS'},body:JSON.stringify(data)});
  if(method==='OPTIONS')return json({});
  if(url.hostname==='api.test'){
   assert.ok(request.headers().authorization?.startsWith('Bearer '));
   if(url.pathname==='/api/mobile/bootstrap')return json({user:{id:uid,displayName:'Fixture Member',accountType:role},entitlements:{tier:paid?'pro':'free',hasPaidMembership:paid,canReadHoopFeed:paid,canWriteHoopFeed:paid,canUseLiveGameHub:canUseGames,canUseLiveGameChat:canUseGames,canSwitchBasketballSide:paid&&role==='fan',canUseFanGroups:role==='fan'}});
   if(url.pathname==='/api/game-predictions'){
    if(url.searchParams.get('mode')==='games'){assert.equal(role,'player');assert.equal(paid,false);return json({games});}
    if(method==='POST'){myPick=JSON.parse(body).pickedTeamId;return json({ok:true,picked_team_id:myPick});}
    return json({my_pick:myPick,locked:false,total_picks:myPick?1:0,results:null});
   }
  }
  if(url.hostname==='fixture.supabase.co'){
   if(url.pathname==='/auth/v1/user')return json(user);
   if(url.pathname==='/rest/v1/rpc/get_own_profile'){assert.equal(request.method(),'POST');assert.equal(request.headers().authorization,'Bearer '+token);assert.deepEqual(request.postDataJSON()||{},{});return json({id:uid,account_type:role,display_name:'Fixture Member',preferred_language:'en',preferred_basketball_side:side});}
   if(url.pathname==='/rest/v1/rpc/get_public_follow_list' && homeEmpty){
    assert.equal(method,'POST');assert.equal(JSON.parse(body).p_user_id,uid);return json([]);
   }
   if(url.pathname==="/rest/v1/notifications")return fulfillUnreadCount(route,{uid,token,count:0});
   const table=url.pathname.split('/').pop();
   if(table==='feed_posts' && homeEmpty){
    assert.equal(paid,true);assert.equal(method,'GET');assert.equal(request.headers().authorization,'Bearer '+token);return json([]);
   }
   if(table==='profiles'){
    if(url.searchParams.get('select')==='preferred_basketball_side'){
     assert.equal(url.searchParams.get('id'),`eq.${uid}`);if(method==='PATCH')side=JSON.parse(body).preferred_basketball_side;
     return json({preferred_basketball_side:side});
    }
    return json([{id:other,display_name:'Other member'},{id:uid,display_name:'Fixture Member'}]);
   }
   if(table==='fan_live_games'){
    assert.equal(paid,true);
    if(fixtureUnavailable)return json({message:'Fixture unavailable'},503);
    const exact=url.searchParams.get('id')?.slice(3);
    if(exact){
     assert.equal(request.headers().authorization,'Bearer '+token);
     assert.equal(url.searchParams.has('scheduled_at'),false);
     return json(games.filter(game=>game.id===exact));
    }
    return json(homeEmpty ? [] : games);
   }
   if(table==='follow_relationships'){
    assert.equal(canUseGames,true);assert.equal(method,'GET');
    assert.equal(request.headers().authorization,'Bearer '+token);
    assert.equal(url.searchParams.get('follower_id'),`eq.${uid}`);
    assert.equal(url.searchParams.get('target_type'),'eq.team');
    return route.fulfill({status:200,contentType:'application/json',headers:{
     'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'0-0/1',
    },body:JSON.stringify([{target_id:id(10)}])});
   }
   if(table==='fan_live_game_reminders'){
    assert.equal(canUseGames,true);
    assert.equal(request.headers().authorization,'Bearer '+token);
    const row={game_id:id(1)};
    if(method==='POST'){
     assert.deepEqual(JSON.parse(body),{user_id:uid,game_id:id(1)});
     reminderSaved=true;return json(row);
    }
    assert.equal(url.searchParams.get('user_id'),`eq.${uid}`);
    assert.equal(url.searchParams.get('game_id'),`eq.${id(1)}`);
    if(method==='DELETE'){
     assert.equal(reminderSaved,true);reminderSaved=false;return json(row);
    }
    assert.equal(method,'GET');return json(reminderSaved?[row]:[]);
   }
   if(table==='fan_live_chat_presence'){assert.equal(paid,true);return json([{game_id:id(1)}]);}
   if(table==='teams'){
    const lookup=url.searchParams.get('id')||'';
    const rows=[{id:id(10),name:'Home Men'},{id:id(11),name:'Away Men'},{id:id(14),name:'Pending Men'}];
    return json(url.searchParams.get('basketball_type')==='eq.womens'?[]:rows.filter(row=>lookup.includes(row.id)));
   }
   if(table==='womens_teams')return json([{id:id(13),name:'Away Women'}]);
   if(table==='user_blocks'){assert.equal(paid,true);assert.equal(method,'GET');assert.equal(url.searchParams.get('blocker_id'),`eq.${uid}`);assert.equal(request.headers().authorization,'Bearer '+token);return json([]);}
   if(table==='fan_live_chat_room_open'){assert.equal(paid,true);return json(true);}
   if(table==='fan_live_chat_user_controls'){
    assert.equal(paid,true);
    if(method==='POST'){const data=JSON.parse(body);assert.equal(data.user_id,uid);assert.equal(data.target_user_id,other);blocked=data.is_blocked;muted=data.is_muted;return route.fulfill({status:204});}
    assert.equal(url.searchParams.get('user_id'),`eq.${uid}`);return json([{target_user_id:other,is_blocked:blocked,is_muted:muted}]);
   }
   if(table==='fan_live_chat_messages'){
    assert.equal(paid,true);
    if(method==='POST'){
     const data=JSON.parse(body);assert.equal(data.user_id,uid);assert.equal(data.game_id,id(1));
     if(!declined){declined=true;return json({message:'SLOW_MODE'},400);}
     const saved={id:id(6),user_id:uid,body:data.body,created_at:new Date().toISOString()};chat.push(saved);return json(saved);
    }
    return json([...chat].reverse());
   }
   if(table==='fan_live_chat_reports'){assert.equal(method,'POST');const data=JSON.parse(body);assert.equal(data.reporter_id,uid);assert.equal(data.reported_user_id,other);assert.equal(data.message_id,id(5));assert.equal(data.reason,'harassment');return route.fulfill({status:204});}
  }
  throw new Error(`Unexpected external request: ${url.origin}${url.pathname}`);
 });
 await context.addInitScript(({token,user,expires})=>{
  localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:expires,user}));
  localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({appLock:false,haptics:false,onboardingDone:true}));
 },{token,user,expires});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 try{
  if(!gameSchedulePublished){
   homeEmpty=true;
   await page.goto(`${base}/fan-live?gameId=${id(1)}`);
   await page.waitForURL(url=>url.pathname==='/dashboard');
   await page.getByTestId('dashboard-scroll').waitFor();
   assert.equal(await page.getByRole('heading',{name:'Game center',exact:true}).count(),0);
   assert.equal(await page.getByTestId('scheduled-game-card').count(),0);
   assert.ok(!calls.some(c=>/fan_live_games|fan_live_chat|game-predictions/.test(c.path)));
   assert.deepEqual(errors,[]);
   console.log(`PASS ${role} ${paid?'paid':'free'}: schedule hold redirects without a fixture request`);
   return;
  }
  if(paid&&role==='fan'){
   fixtureUnavailable=true;
   await page.goto(`${base}/fan-live`);
   const unavailable=page.getByText('The game schedule could not load. That does not mean there are no games.',{exact:true});
   await unavailable.waitFor();
   assert.equal(await page.getByText(/No upcoming games in the current schedule/).count(),0);
   await require('./compact-layout.cjs').capture(page,{path:`/tmp/hoopcheck-native-ui/live-unavailable-${theme}.png`,fullPage:true});
   fixtureUnavailable=false;
   await page.getByRole('button',{name:'Try again',exact:true}).click();
   await page.getByText('Home Men',{exact:true}).waitFor();
   await page.goto(`${base}/player-market`);
   await page.getByText('Player Market is not available yet',{exact:true}).waitFor();
   assert.equal(await page.getByText('No verified opportunities found.',{exact:true}).count(),0);
   await require('./compact-layout.cjs').capture(page,{path:`/tmp/hoopcheck-native-ui/market-held-${theme}.png`,fullPage:true});
   if(process.env.VERIFY_LIVE_STATUS_ONLY === '1') return;
   homeEmpty=true;
   await page.goto(`${base}/dashboard`);
   const browse=page.getByRole('link',{name:'Browse schedule',exact:true});
   await browse.waitFor();
   await page.getByText('No upcoming games right now.',{exact:true}).waitFor();
   const header=page.getByTestId('tip-off-clear-header');
   await header.getByRole('button',{name:'Search',exact:true}).click();
   await header.getByRole('textbox',{name:'Search basketball directory'}).waitFor();
   await header.getByRole('button',{name:'Cancel search',exact:true}).click();
   assert.equal(await page.getByTestId('directory-men’s basketball').count(),0);
   const nav=await page.getByTestId('native-tab-bar').boundingBox();
   const scroll=await page.getByTestId('dashboard-scroll').boundingBox();
   assert.ok(nav&&scroll&&scroll.y+scroll.height>nav.y,'Home viewport must extend beneath the floating dock');
   const clearance=await page.getByTestId('dashboard-scroll').evaluate(e=>parseFloat(getComputedStyle(e.firstElementChild).paddingBottom));
   assert.ok(clearance>=73,'Last items must scroll clear of the floating dock');
   await browse.click();
   await page.waitForURL(url=>url.pathname==='/fan-live');
   await page.getByTestId("native-page-header").getByRole("heading",{name:"Game Schedule"}).waitFor();
   homeEmpty=false;
  }
  await page.goto(`${base}/fan-live`);
  if(!canUseGames&&role!=='player'){await page.getByText('Game chat is available to eligible Pro and Premium members. Free players retain game predictions.',{exact:true}).waitFor();assert.ok(!calls.some(c=>/fan_live_games|fan_live_chat|game-predictions/.test(c.path)));console.log(`PASS ${role} ${paid?'paid':'free'}: game/chat permission gate`);return;}
  await page.getByText('Home Men',{exact:true}).waitFor();
  if(paid){
   await page.getByTestId("scheduled-game-card").first().waitFor();
   assert.equal(await page.getByText("RESULT PENDING",{exact:true}).count(),0);
   assert.equal(await page.getByText("FINAL",{exact:true}).count(),0);
   assert.equal(await page.getByText("15 : 12",{exact:true}).count(),0,"Historical score is not part of the schedule");
   assert.equal(await page.getByRole("tab",{name:/^Results/}).count(),0);
  }
  if(paid&&role==='fan'){
   await page.getByRole('tab',{name:'Women',exact:true}).click();await page.getByText('Away Women',{exact:true}).waitFor();assert.equal(await page.getByText('Home Men',{exact:true}).count(),0);
   await page.getByRole('tab',{name:'Men',exact:true}).click();await page.getByText('Home Men',{exact:true}).waitFor();
  }else assert.equal(await page.getByRole('tab',{name:'Women',exact:true}).count(),0);
  await require('./compact-layout.cjs').capture(page,{path:`/tmp/hoopcheck-native-ui/live-directory-${theme}.png`,fullPage:true});
  const checkScheduleReturn=canUseGames&&role==='fan'&&theme==='dark';
  if(checkScheduleReturn){
   await page.getByRole('tab',{name:'My Teams',exact:true}).click();
   await page.waitForURL(url=>url.searchParams.get('section')==='my-teams');
   await page.getByText('Home Men',{exact:true}).waitFor();
  }
  await page.getByText('Home Men',{exact:true}).click();
  if(!paid){
   await page.getByRole('heading',{name:'Pick the winner',exact:true}).waitFor();
   assert.ok(!calls.some(c=>/fan_live_chat|fan_live_game_reminders/.test(c.path)));
   assert.ok(calls.some(c=>c.path==='/api/game-predictions'&&c.method==='GET'));
  }else{
   await page.getByText('Fixture room message',{exact:true}).waitFor();
   const addReminder=page.getByRole('button',{name:'Remind me',exact:true});
   const removeReminder=page.getByRole('button',{name:'Remove reminder',exact:true});
   await addReminder.click();await removeReminder.waitFor();
   assert.equal(reminderSaved,true);
   await page.reload();await removeReminder.waitFor();await removeReminder.click();await addReminder.waitFor();
   assert.equal(reminderSaved,false);
   assert.ok(calls.some(call=>call.path==='/rest/v1/fan_live_games' && call.exact===`eq.${id(1)}`), 'Opening a paid room loads the exact game');
   const draft=page.getByRole('textbox',{name:'Game chat message',exact:true});await draft.fill('Fixture retained draft');
   await page.getByRole('button',{name:'Send message',exact:true}).click();await page.getByText('Wait two seconds between messages. Your draft is retained.',{exact:true}).waitFor();assert.equal(await draft.inputValue(),'Fixture retained draft');
   await page.getByRole('tab',{name:'Predictions',exact:true}).click();await page.getByRole('heading',{name:'Pick the winner',exact:true}).waitFor();await page.getByRole('tab',{name:'Chat',exact:true}).click();await draft.waitFor();assert.equal(await draft.inputValue(),'Fixture retained draft');
   await page.getByRole('button',{name:'Send message',exact:true}).click();await page.waitForFunction(()=>document.querySelector('textarea[aria-label="Game chat message"]')?.value==='');await page.getByText('Fixture retained draft',{exact:true}).waitFor();
   await page.getByRole('button',{name:'report Other member',exact:true}).click();await page.getByRole('textbox',{name:'Report details',exact:true}).fill('Fixture report context');await page.getByRole('button',{name:'Submit report',exact:true}).click();await page.getByText('Report sent to HoopCheck moderators.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'mute Other member',exact:true}).click();await page.getByRole('button',{name:'Manage hidden members',exact:true}).waitFor();assert.equal(await page.getByText('Fixture room message',{exact:true}).count(),0);
   await page.getByRole('button',{name:'Manage hidden members',exact:true}).click();await page.getByRole('button',{name:'Restore messages',exact:true}).click();await page.getByText('Fixture room message',{exact:true}).waitFor();
   await page.getByRole('button',{name:'block Other member',exact:true}).click();await page.getByRole('button',{name:'Manage hidden members',exact:true}).waitFor();assert.equal(await page.getByText('Fixture room message',{exact:true}).count(),0);
   await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/live-chat-${theme}.png`,fullPage:true});
   await page.getByRole('tab',{name:'Predictions',exact:true}).click();
  }
  const home=page.getByRole('button',{name:'Home Men',exact:true});await home.waitFor();await home.click();await page.getByRole('button',{name:'Home Men ✓ Your pick',exact:true}).waitFor();
  if(checkScheduleReturn){
   await page.getByRole('button',{name:'Back to My Teams',exact:true}).click();
   await page.waitForURL(url=>url.searchParams.get('section')==='my-teams'&&!url.searchParams.has('gameId'));
   await page.getByRole('heading',{name:'My Teams',exact:true}).waitFor();
   await page.getByText('Home Men',{exact:true}).waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log(`PASS ${theme} ${role} ${paid?'pro':'free'}: game listing, role gates, side preference, predictions${paid?', chat draft/error/send/report/mute/restore/block':''}`);
 }catch(error){console.log('Fixture failure:',page.url());console.log(await page.locator('body').innerText());console.log('ERRORS',errors);throw error;}finally{await context.close();}
}
(async()=>{fs.mkdirSync('/tmp/hoopcheck-native-ui',{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});try{for(const theme of ['light','dark'])await verify(browser,theme);if(process.env.VERIFY_LIVE_STATUS_ONLY !== '1'){await verify(browser,'light','player',false);await verify(browser,'dark','fan',false);await verify(browser,'light','coach',true);}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
