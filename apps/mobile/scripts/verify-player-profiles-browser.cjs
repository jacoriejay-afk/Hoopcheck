/* eslint-disable @typescript-eslint/no-require-imports -- Synthetic local player-role and privacy fixture only. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.NATIVE_TEST_URL||'http://127.0.0.1:8102';if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local fixture only');
const uid='11111111-1111-4111-8111-111111111111',target='22222222-2222-4222-8222-222222222222',privateId='33333333-3333-4333-8333-333333333333';
async function verify(browser,theme,role='player'){
 const context=await browser.newContext({viewport: require("./compact-layout.cjs").viewport,colorScheme:theme});await context.routeWebSocket('**/*',socket=>socket.close());
 const exp=Math.floor(Date.now()/1000)+3600,user={id:uid,aud:'authenticated',user_metadata:{account_type:'player'}},token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,exp,role:'authenticated'})).toString('base64url')+'.fixture';
 const card={id:target,display_name:'Fixture Visible Player',username:'player_one',country:'Public country',current_country:null,current_team:'Fixture Club',position:'PG',years_pro:3,free_agent:true,avatar_url:'https://fixture.supabase.co/storage/v1/object/public/profile-avatars/approved.jpg',player_verified:true};
 let countryPublic=false,following=false;const queries=[],errors=[],followWrites=[];
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());if(url.origin===new URL(base).origin)return route.continue();const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(data)});
  if(request.method()==='OPTIONS'){
   if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/follow_relationships'){
    return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, DELETE, OPTIONS'}});
   }
   return json({});
  }
  if(url.hostname==='api.test'&&url.pathname==='/api/mobile/bootstrap')return json({user:{id:uid,displayName:'Fixture viewer',accountType:role},entitlements:{tier:'free',hasPaidMembership:false,canReadHoopFeed:role==='player',canWriteHoopFeed:role==='player',canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:role==='fan'}});
  if(url.hostname==='fixture.supabase.co'){
   if(url.pathname==='/auth/v1/user')return json(user);
   if(url.pathname==='/rest/v1/rpc/get_own_profile'){assert.equal(request.method(),'POST');assert.equal(request.headers().authorization,'Bearer '+token);assert.deepEqual(request.postDataJSON()||{},{});return json({id:uid,account_type:role,username:'fixture',display_name:'Fixture viewer',preferred_language:'en'});}
   if(url.pathname.includes('/storage/v1/object/public/profile-avatars/'))return route.fulfill({status:200,contentType:'image/png',body:fs.readFileSync('/tmp/hoopcheck-fixture-avatar.png')});
   queries.push(url.pathname);assert.notEqual(role,'fan','Fan must not query any player data');
   if(url.pathname==='/rest/v1/user_blocks'){assert.equal(url.searchParams.get('blocker_id'),'eq.'+uid);assert.ok(['eq.'+target,'eq.'+privateId].includes(url.searchParams.get('blocked_id')));assert.equal(request.headers().authorization,'Bearer '+token);return json([]);}
   if(url.pathname.endsWith('/search_public_players_by_username'))return json([card]);
   if(url.pathname.endsWith('/get_public_player_profile')){const body=request.postDataJSON();return json(body.p_user_id===privateId?[]:[{...card,id:body.p_user_id,player_position:'PG',current_country:'Hidden exact location',bio:'Public fixture biography'}]);}
   if(url.pathname.endsWith('/is_player_country_public'))return json(countryPublic);
  if(url.pathname.endsWith('/get_follow_count')){
    const body=request.postDataJSON();
    assert.equal(request.method(),'POST');
    assert.equal(body.p_target_type,'player');
    assert.ok(body.p_target_id===target||body.p_target_id===uid,'Follower counts are only read for the visible or own profile');
    return json(12);
  }
   if(url.pathname==='/rest/v1/rpc/get_public_following_count'){
    assert.equal(request.method(),'POST');
    assert.equal(request.headers().authorization,'Bearer '+token);
    const body=request.postDataJSON();
    assert.ok(body.p_user_id===target||body.p_user_id===uid,'Following counts are only read for a visible or own profile');
    assert.deepEqual(body,{p_user_id:body.p_user_id});
    return json(body.p_user_id===uid?1:7);
   }
   if(url.pathname==='/rest/v1/player_career_stops'){assert.equal(url.searchParams.get('player_id'),'eq.'+uid);assert.equal(request.headers().authorization,'Bearer '+token);assert.equal(url.searchParams.has('is_public'),false);return json([{id:'44444444-4444-4444-8444-444444444441',team_name:'Fixture Club',country:'Spain',seasons:'2025–26',position:'PG',is_public:true},{id:'44444444-4444-4444-8444-444444444442',team_name:'Fixture Club',country:'Spain',seasons:'2026–27',position:'PG',is_public:false}]);}
   if(url.pathname==='/rest/v1/player_team_affiliations'){assert.equal(url.searchParams.get('user_id'),'eq.'+uid);assert.equal(url.searchParams.get('verified'),'eq.true');return json([]);}
   if(url.pathname==='/rest/v1/player_contact_requests'){assert.equal(url.searchParams.get('player_id'),'eq.'+target);assert.equal(url.searchParams.get('requester_id'),'eq.'+uid);assert.equal(url.searchParams.get('status'),'eq.accepted');return json(null);}
   if(url.pathname==='/rest/v1/follow_relationships'){
    assert.equal(request.headers().authorization,'Bearer '+token);
    const method=request.method();
    if(method==='POST'){
      assert.deepEqual(request.postDataJSON(),{follower_id:uid,target_type:'player',target_id:target,notify_reviews:true,notify_ratings:true,notify_updates:true});
      assert.equal(following,false,'Never create a duplicate follow');
      following=true;followWrites.push('follow');
      return json(null,201);
    }
    assert.equal(url.searchParams.get('follower_id'),'eq.'+uid);
    assert.equal(url.searchParams.get('target_type'),'eq.player');
    assert.equal(url.searchParams.get('target_id'),'eq.'+target,'Never query a private or unrelated player follow');
    if(method==='DELETE'){
      assert.equal(following,true);
      following=false;followWrites.push('unfollow');
      return json(null);
    }
    assert.equal(method,'GET');
    assert.equal(url.searchParams.get('select'),'id','Only relationship presence is read');
    return json(following?[{id:'55555555-5555-4555-8555-555555555555'}]:[]);
   }
   if(url.pathname==='/rest/v1/feed_posts'){
    assert.equal(request.method(),'HEAD');
    assert.equal(url.searchParams.get('select'),'id');
    assert.ok(url.searchParams.get('author_id')==='eq.'+target||url.searchParams.get('author_id')==='eq.'+uid,'Post counts are only read for the visible or own profile');
    assert.equal(url.searchParams.get('status'),'eq.approved');
    assert.ok((request.headers().prefer??'').includes('count=exact'));
    assert.ok(/^\(expires_at\.is\.null,expires_at\.gt\./.test(url.searchParams.get('or')??''));
    return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'0-4/5'}});
  }
  if(url.pathname==='/rest/v1/rpc/get_public_follow_list'){
    assert.equal(request.method(),'POST');
    assert.equal(request.headers().authorization,'Bearer '+token);
    assert.deepEqual(request.postDataJSON(),{p_mode:'following',p_target_type:null,p_target_id:null,p_user_id:uid});
    return json([{target_type:'player',target_id:target},{target_type:'player',target_id:target},{target_type:'team',target_id:privateId}]);
  }
  throw Error('Raw profile query is forbidden in this fixture: '+url.pathname);
  }
  throw Error(`Unexpected external player fixture request ${url.origin}${url.pathname}`);
 });
 await context.addInitScript(({token,user,exp})=>{localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:exp,user}));localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({appLock:false,haptics:false,onboardingDone:true}));},{token,user,exp});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(`${base}/players`);
  if(role==='fan'){
   await page.getByText('Player profiles are unavailable for fan accounts.',{exact:true}).waitFor();assert.deepEqual(queries,[]);await page.goto(`${base}/players/${target}`);await page.getByText('Player profiles are unavailable for fan accounts.',{exact:true}).waitFor();assert.deepEqual(queries,[]);
  }else{
   await page.getByPlaceholder('Enter a name or @username').fill('@player_one');await page.getByText('Fixture Visible Player',{exact:true}).waitFor();assert.equal(await page.getByText('Hidden exact location',{exact:false}).count(),0);await page.getByText('Fixture Visible Player',{exact:true}).click();await page.getByText('Public fixture biography',{exact:true}).waitFor();assert.equal(await page.getByText('Hidden exact location',{exact:false}).count(),0);await page.getByTestId('player-registry-hero').getByLabel('Verified player',{exact:true}).waitFor();await page.getByLabel('7 Following',{exact:true}).waitFor();await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/player-profile-${theme}.png`,fullPage:true});
   const relationWrite=method=>page.waitForResponse(response=>{
     const url=new URL(response.url());
     return url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/follow_relationships'&&response.request().method()===method&&response.ok();
   });
   const followAction=page.getByTestId('player-profile-follow-action');
   await Promise.all([relationWrite('POST'),followAction.getByRole('button',{name:'Follow',exact:true}).click()]);
   await Promise.all([relationWrite('DELETE'),followAction.getByRole('button',{name:'Following',exact:true}).click()]);
   await followAction.getByRole('button',{name:'Follow',exact:true}).waitFor();
   assert.equal(await page.getByRole('tab',{name:'Overview',exact:true}).count(),0);await page.getByText('Professional player · PG',{exact:true}).waitFor();
   assert.deepEqual(followWrites,['follow','unfollow']);
   await page.getByRole('tab',{name:'Career',exact:true}).click();await page.getByText('Connect with this player to view their career history.',{exact:true}).waitFor();
   assert.ok(!queries.includes('/rest/v1/player_career_stops'),'unconnected peers must not query career history');assert.equal(await page.getByRole('button',{name:'Preview Player Passport',exact:true}).count(),0,'the owner passport must not mount on a peer profile');
   countryPublic=true;await page.reload();await page.getByRole('tab',{name:'Career',exact:true}).click();await page.getByText('Hidden exact location · Now',{exact:true}).waitFor();await page.getByRole('tab',{name:'Career',exact:true}).click();await page.getByText('Connect with this player to view their career history.',{exact:true}).waitFor();
   const privateStart=queries.length;
   await page.goto(`${base}/players/${privateId}`);await page.getByText('This profile is unavailable for your account.',{exact:true}).waitFor();assert.ok(queries.slice(privateStart).every(path=>path.includes('/rpc/')||path==='/rest/v1/user_blocks'));assert.ok(!queries.slice(privateStart).includes('/rest/v1/rpc/get_public_following_count'),'Private legacy profile must not request a following count');assert.ok(!queries.slice(privateStart).includes('/rest/v1/rpc/get_follow_count'),'Private legacy profile must not request a follower count');
   await page.goto(`${base}/players/${uid}`);await page.getByLabel('1 Following',{exact:true}).waitFor();await page.getByRole('tab',{name:'Career',exact:true}).click();await page.getByRole('heading',{name:'HoopMilestones · Career history',exact:true}).scrollIntoViewIfNeeded();assert.equal(await page.getByRole('heading',{name:'Profile highlights'}).count(),0);await page.getByText('Recorded stops',{exact:true}).waitFor();await page.getByText('Private career stop · visible to you',{exact:true}).waitFor();await require("./compact-layout.cjs").capture(page,{path:`/tmp/hoopcheck-native-ui/career-stats-${theme}.png`,fullPage:true});assert.equal(await page.getByRole('tab',{name:'Career Passport',exact:true}).count(),0);await page.getByRole('heading',{name:'Career Passport',exact:true}).waitFor();await page.getByRole('button',{name:'Preview Player Passport',exact:true}).click();await page.getByText('Your Player Passport',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Export & share PDF',exact:true}).click();await page.getByText('Passport file sharing is available in the iOS and Android app.',{exact:true}).waitFor();
   await require("./compact-layout.cjs").capture(page,{path:`/tmp/hoopcheck-native-ui/passport-owner-${theme}.png`,fullPage:true});
  }
  assert.deepEqual(errors,[]);await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/player-privacy-${role}-${theme}.png`,fullPage:true});console.log(`PASS ${theme} ${role}: verified role/canonical RPC/current-country opt-in/approved avatar/private-profile denial`);
 }catch(error){console.log(await page.locator('body').innerText());console.log(errors);throw error;}finally{await context.close();}
}
(async()=>{fs.mkdirSync('/tmp/hoopcheck-native-ui',{recursive:true});await require('sharp')({create:{width:80,height:80,channels:3,background:'#ff790b'}}).png().toFile('/tmp/hoopcheck-fixture-avatar.png');const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});try{for(const theme of ['light','dark'])await verify(browser,theme);await verify(browser,'light','fan');}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
