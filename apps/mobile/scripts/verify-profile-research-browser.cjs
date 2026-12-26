/* eslint-disable @typescript-eslint/no-require-imports -- Synthetic localhost authorization fixtures. */
const {fulfillUnreadCount}=require("./notification-count-fixture.cjs");
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.NATIVE_TEST_URL||'http://127.0.0.1:8098';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local fixtures only');
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`,uid=id(1),team=id(2),player=id(3),hidden=id(4);
const output=process.env.PROFILE_RESEARCH_SCREENSHOTS||'/tmp/phase3c-profile-screens';
async function verify(browser,theme,role){
 const context=await browser.newContext({viewport:require('./compact-layout.cjs').viewport,colorScheme:theme});await context.routeWebSocket('**/*',socket=>socket.close());
 const exp=Math.floor(Date.now()/1000)+3600,user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.test',factors:[]};
 const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,exp,role:'authenticated',aal:'aal1'})).toString('base64url')+'.fixture';
 const calls=[],errors=[];let followed=false;const watchId=id(8);
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin===new URL(base).origin)return route.continue();
  const json=data=>route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(data)});
  if(req.method()==='OPTIONS')return json({});calls.push(url.pathname);
  if(url.origin==='https://api.test'&&url.pathname==='/api/network/creator-studio'){
   assert.equal(req.method(),'GET');
   assert.equal(url.search,'');
   assert.equal(req.headers().authorization,'Bearer '+token);
   return json({profile:{id:uid,account_type:role,moderation_status:'normal'},creator:null});
  }
  if(url.hostname==='api.test'&&url.pathname==='/api/watchlist'){
   assert.equal(req.headers().authorization,'Bearer '+token);
   const row={id:watchId,targetType:'team',targetId:team,targetName:'Research Club',targetSide:'mens',notify:false,follow:followed,createdAt:'2026-12-06',alerts:Object.fromEntries(['alert_reviews','alert_ratings','alert_updates','alert_trust_score','alert_roster_spots','alert_pay_warning'].map(k=>[k,false]))};
   if(req.method()==='GET'){assert.equal(url.searchParams.get('targetType'),'team');assert.equal(url.searchParams.get('targetId'),team);return json({entries:followed?[row]:[]});}
   if(req.method()==='POST'){assert.deepEqual(req.postDataJSON(),{targetType:'team',targetId:team});followed=true;return json({entry:{...row,follow:true}});}
   assert.equal(req.method(),'PATCH');assert.deepEqual(req.postDataJSON(),{id:watchId,patch:{follow:false}});followed=false;return json({entry:{...row,follow:false}});
  }
  if(url.hostname==='api.test'&&url.pathname==='/api/trust-score'){
   assert.equal(req.method(),'GET');assert.equal(req.headers().authorization,`Bearer ${token}`);
   assert.equal(url.searchParams.get('entityType'),'team');assert.equal(url.searchParams.get('entityIds'),team);assert.equal(url.searchParams.has('entityId'),false);
   return json({scores:{[team]:{locked:true}}});
  }
  if(url.hostname==='api.test'&&url.pathname==='/api/game-predictions'){assert.equal(role,'player');assert.equal(url.searchParams.get('mode'),'games');return json({games:[]});}
  if(url.hostname==='api.test'&&url.pathname==='/api/mobile/bootstrap')return json({user:{id:uid,displayName:'Research member',accountType:role},entitlements:{tier:'free',hasPaidMembership:false,canReadHoopFeed:false,canWriteHoopFeed:false,canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:role==='fan'}});
  if(url.hostname==='fixture.supabase.co'){
   if(url.pathname==="/rest/v1/notifications")return fulfillUnreadCount(route,{uid,token,count:0});
   const table=url.pathname.split('/').pop();
   if(url.pathname==='/auth/v1/user')return json(user);
   if(url.pathname==='/rest/v1/rpc/get_own_profile'){assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,'Bearer '+token);assert.deepEqual(req.postDataJSON()||{},{});return json({id:uid,account_type:role,username:'research_member',display_name:'Research member',preferred_language:'en',avatar_url:null,avatar_moderation_status:'approved'});}
   if(table==='follow_relationships'){
    assert.equal(role,'player');
    assert.equal(req.method(),'GET');
    assert.equal(req.headers().authorization,'Bearer '+token);
    assert.equal(url.searchParams.get('follower_id'),'eq.'+uid);
    assert.equal(url.searchParams.get('target_type'),'eq.player');
    assert.equal(url.searchParams.get('target_id'),'eq.'+player);
    assert.equal(url.searchParams.get('select'),'id');
    return json([]);
   }
   if(table==='user_blocks'){assert.equal(role,'player');assert.equal(req.method(),'GET');assert.equal(req.headers().authorization,'Bearer '+token);assert.equal(url.searchParams.get('blocker_id'),'eq.'+uid);assert.equal(url.searchParams.get('blocked_id'),'eq.'+player);assert.equal(url.searchParams.get('select'),'blocked_id');return json([]);}
   if(table==='profiles'){
    assert.equal(url.searchParams.get('id'),'eq.'+uid,'Account avatar query must stay scoped to the signed-in owner');
    assert.equal(req.headers().authorization,'Bearer '+token);
    assert.equal(url.searchParams.get('select'),'username,avatar_url,avatar_moderation_status,player_verified','Only public identity fields are permitted in the signed owner lookup');
    return json({username:'research_member',avatar_url:null,avatar_moderation_status:'approved',player_verified:role==='player'});
   }
   if(table==='teams')return json({id:team,name:'Research Club',country:'Spain',city:'Madrid',league_name:'Research League',website:null});
   if(table==='get_public_follow_list'){assert.equal(req.method(),'POST');assert.deepEqual(req.postDataJSON(),{p_mode:'following',p_target_type:null,p_target_id:null,p_user_id:uid});return json([]);}
   if(table==='get_own_review_count'){assert.equal(role,'player');assert.equal(req.method(),'POST');assert.deepEqual(req.postDataJSON(),{p_expected_owner:uid});assert.equal(req.headers().authorization,'Bearer '+token);return json({owner_id:uid,count:3});}
  if(table==='get_follow_count'){assert.equal(role,'player','Only player accounts query follower counts');assert.equal(req.method(),'POST');const body=req.postDataJSON();assert.ok(body.p_target_id===uid||body.p_target_id===player,'Only own or verified visible player follower counts are permitted');assert.deepEqual(body,{p_target_type:'player',p_target_id:body.p_target_id});assert.equal(req.headers().authorization,'Bearer '+token);return json(body.p_target_id===uid?3:12);}
   if(url.pathname==='/rest/v1/rpc/get_public_following_count'){assert.equal(role,'player');assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,'Bearer '+token);const body=req.postDataJSON();assert.ok(body.p_user_id===player||body.p_user_id===uid);assert.deepEqual(body,{p_user_id:body.p_user_id});return json(body.p_user_id===player?7:1);}
   if(table==='reviews'){assert.equal(req.method(),'GET');assert.equal(url.searchParams.has('author_id'),false,'No raw review-author filters');return json([]);}
   if(['player_career_stops','team_roster_spots','get_public_player_profile','is_player_country_public','player_contact_requests'].includes(table))assert.notEqual(role,'fan','Fan must not query player research');
   if(table==='player_career_stops'){assert.equal(url.searchParams.get('team_id'),'eq.'+team);assert.equal(url.searchParams.get('is_public'),'eq.true');assert.equal(req.headers().authorization,'Bearer '+token);return json([{player_id:player,team_name:'Research Club',seasons:'2025–26',team_id:team,is_public:true},{player_id:hidden,team_name:'Research Club',seasons:'PRIVATE',team_id:team,is_public:false}]);}
   if(table==='team_roster_spots'){assert.equal(url.searchParams.get('team_id'),'eq.'+team);assert.equal(url.searchParams.get('status'),'eq.open');assert.equal(req.headers().authorization,'Bearer '+token);return json([{id:id(5),title:'Import guard opening',description:'Ask the club about the 2026–27 season.',season:'2026–27',expires_at:'2099-01-01T00:00:00Z',team_id:team,status:'open'}]);}
   if(table==='get_public_player_profile')return json(req.postDataJSON().p_user_id===player?[{id:player,display_name:'Visible career player',player_position:'PG',years_pro:3,player_verified:true,player_verified_at:'2025-01-01T00:00:00Z',bio:'Profile-reported career',current_country:'HIDDEN LOCATION'}]:[]);
   if(table==='is_player_country_public')return json(false);
   if(table==='player_contact_requests'){assert.equal(url.searchParams.get('requester_id'),'eq.'+uid);assert.equal(url.searchParams.get('player_id'),'eq.'+player);return json(null);}
  }
  throw Error('Unexpected data request '+url.origin+url.pathname);
 });
 await context.addInitScript(({user,token,exp})=>{localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:exp,user}));localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({appLock:false,onboardingDone:true,haptics:false}));},{user,token,exp});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(base+'/teams/'+team);await page.getByRole('heading',{name:'Research Club',exact:true}).waitFor();
  await page.getByRole('tab',{name:'Stats',exact:true}).click();
  await page.getByText('Trust Index access follows your HoopCheck membership.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Follow',exact:true}).click();await page.getByRole('button',{name:'Following · Unfollow',exact:true}).waitFor();assert.equal(followed,true);
  await page.getByRole('button',{name:'Following · Unfollow',exact:true}).click();await page.getByRole('button',{name:'Follow',exact:true}).waitFor();assert.equal(followed,false);
  if(role==='player'){
   assert.equal(await page.getByRole('tab',{name:'Roster',exact:true}).count(),0);
   assert.equal(calls.filter(path=>/player_career_stops|team_roster_spots/.test(path)).length,0);
   await page.goto(base+'/players/'+player);await page.getByRole('tab',{name:'Career',exact:true}).click();await page.getByText('Connect with this player to view their career history.',{exact:true}).waitFor();
   assert.equal(await page.getByRole('tab',{name:'Overview',exact:true}).count(),0);await page.getByTestId('player-registry-hero').getByLabel('Verified player',{exact:true}).scrollIntoViewIfNeeded();await page.getByLabel('7 Following',{exact:true}).waitFor();await require('./compact-layout.cjs').capture(page,{path:`${output}/verification-${theme}.png`,fullPage:true});
  }
  const ownerIdentity=page.waitForResponse(response=>new URL(response.url()).pathname==='/rest/v1/profiles'&&response.request().method()==='GET'&&response.ok());
  await page.goto(base+'/account');await ownerIdentity;
  await page.getByTestId('account-open-settings').click();await page.getByRole('button',{name:'See membership benefits',exact:true}).click();await page.getByRole('heading',{name:'Your membership access',exact:true}).scrollIntoViewIfNeeded();
  assert.equal(await page.getByText('Included',{exact:true}).count(),role==='fan'?1:0);
  if(role==='fan')assert.equal(calls.filter(path=>/player_career_stops|team_roster_spots|get_public_player_profile/.test(path)).length,0);
  await require('./compact-layout.cjs').capture(page,{path:`${output}/membership-${role}-${theme}.png`,fullPage:true});
  if(role==='fan')assert.equal(calls.filter(path=>['/rest/v1/rpc/get_follow_count','/rest/v1/rpc/get_public_following_count'].includes(path)).length,0);
  assert.deepEqual(errors,[]);assert.equal(calls.filter(path=>path==='/rest/v1/profiles').length,1,'Only the exact owner-avatar lookup is allowed');
  console.log(`PASS ${theme} ${role}: retired roster absent, private profile denial, canonical verification, server membership preview`);
 }finally{await context.close();}
}
(async()=>{fs.mkdirSync(output,{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});try{for(const theme of ['light','dark']){await verify(browser,theme,'player');await verify(browser,theme,'fan');}}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
