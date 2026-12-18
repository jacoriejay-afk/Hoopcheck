/* eslint-disable @typescript-eslint/no-require-imports -- Isolated local browser regression. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');const fs=require('node:fs');
const base=process.env.NATIVE_TEST_URL||'http://127.0.0.1:8106';if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local fixture only');
async function verify(browser,theme,role){
 const context=await browser.newContext({viewport: require("./compact-layout.cjs").viewport,colorScheme:theme});const uid='11111111-1111-4111-8111-111111111111',exp=Math.floor(Date.now()/1000)+3600;
 const user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.test',factors:[]};const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,exp,role:'authenticated',aal:'aal1'})).toString('base64url')+'.fixture';
 const calls=[],errors=[];const post='22222222-2222-4222-8222-222222222222';let membershipReads=0,profileReads=0,failNextMembership=false;await context.routeWebSocket('**/*',socket=>socket.close());
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin===new URL(base).origin)return route.continue();
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(body)});
  if(route.request().method()==='OPTIONS')return json({});calls.push(url.pathname);
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/auth/v1/user')return json(user);
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/rpc/get_own_profile'){
    assert.equal(route.request().method(),'POST');
    assert.deepEqual(route.request().postDataJSON(),{});
    assert.equal(route.request().headers().authorization,`Bearer ${token}`);
    return json({id:uid,username:role==='player'?'fixture_player':'fixture_fan',display_name:'Fixture member',account_type:role,preferred_language:'en',profile_visibility:'public',avatar_url:null,avatar_moderation_status:'approved'});
  }
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/profiles'){
    assert.equal(url.searchParams.get('id'),'eq.'+uid,'Avatar lookup stays owner-scoped');
    assert.equal(url.searchParams.get('select'),'username,avatar_url,avatar_moderation_status,player_verified');
    assert.equal(route.request().headers().authorization,`Bearer ${token}`);
    return json({username:role==='player'?'fixture_player':'fixture_fan',avatar_url:null,avatar_moderation_status:'approved'});
  }
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/notifications'){
    assert.equal(route.request().method(),'HEAD','Dock badge requests an unread count only');
    assert.equal(url.searchParams.get('select'),'id');
    assert.equal(url.searchParams.get('user_id'),'eq.'+uid);
    assert.equal(url.searchParams.get('read_at'),'is.null');
    assert.equal(route.request().headers().authorization,`Bearer ${token}`);
    assert.ok((route.request().headers().prefer||'').includes('count=exact'));
    return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'*/0'}});
  }
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/user_blocks')return json([]);
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/rpc/is_admin')return json(false);
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/rpc/get_public_follow_list'){
    assert.equal(route.request().method(),'POST');
    assert.deepEqual(route.request().postDataJSON(),{p_mode:'following',p_target_type:null,p_target_id:null,p_user_id:uid});
    return json([]);
  }
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/rpc/get_own_review_count'){
    assert.equal(role,'player','Only player accounts query review counts');
    assert.equal(route.request().method(),'POST');
    assert.deepEqual(route.request().postDataJSON(),{p_expected_owner:uid});
    assert.equal(route.request().headers().authorization,`Bearer ${token}`);
    return json({owner_id:uid,count:3});
  }
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/rpc/get_follow_count'){
    assert.equal(role,'player','Only player accounts query follower counts');
    assert.equal(route.request().method(),'POST');
    assert.deepEqual(route.request().postDataJSON(),{p_target_type:'player',p_target_id:uid});
    assert.equal(route.request().headers().authorization,'Bearer '+token);
    return json(3);
  }
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/feed_posts'){
    const method=route.request().method();
    assert.equal(url.searchParams.get('author_id'),'eq.'+uid,'Posts stay owner-scoped');
    assert.equal(route.request().headers().authorization,`Bearer ${token}`);
    assert.equal(url.searchParams.get('status'),'eq.approved');
    if(method==='GET'){
      profileReads++;
      assert.equal(url.searchParams.get('post_kind'),'neq.story');
      assert.equal(url.searchParams.get('expires_at'),'is.null');
      assert.equal(url.searchParams.get('limit'),'7','Gallery reads one bounded page');
      return json([{id:post,author_id:uid,created_at:'2026-12-17T12:00:00Z',expires_at:null,post_kind:'discussion',body:'My profile gallery fixture'}]);
    }
    assert.equal(method,'HEAD','Account activity requests counts only');
    assert.equal(url.searchParams.get('select'),'id');
    assert.equal(url.searchParams.get('author_id'),'eq.'+uid,'Counts stay owner-scoped');
    assert.ok((route.request().headers().prefer||'').includes('count=exact'));
    assert.equal(url.searchParams.get('status'),'eq.approved');
    assert.match(url.searchParams.get('or')||'',/^\(expires_at\.is\.null,expires_at\.gt\./);
    return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'*/0'}});
  }
  if(url.hostname==='fixture.supabase.co'&&url.pathname==='/rest/v1/feed_post_archives'){
    assert.equal(route.request().method(),'GET');
    assert.equal(route.request().headers().authorization,`Bearer ${token}`);
    assert.equal(url.searchParams.get('user_id'),'eq.'+uid);
    assert.equal(url.searchParams.get('post_id'),`in.(${post})`);
    return json([]);
  }
  if(url.hostname==='api.test'&&url.pathname==='/api/mobile/bootstrap')return json({user:{id:uid,displayName:'Fixture member',accountType:role},entitlements:{tier:'pro',hasPaidMembership:true,canReadHoopFeed:true,canWriteHoopFeed:true,canUseLiveGameHub:role==='player'||role==='fan',canUseLiveGameChat:role==='player'||role==='fan',canSwitchBasketballSide:role==='fan',canUseFanGroups:role==='fan'}});
  if(url.origin==='https://api.test'&&url.pathname==='/api/network/creator-studio'){
   assert.equal(route.request().method(),'GET');
   assert.equal(url.search,'');
   assert.equal(route.request().headers().authorization,'Bearer '+token);
   return json({profile:{id:uid,account_type:role,moderation_status:role==='fan'&&theme==='dark'?'restricted':'normal'},creator:{public_name:'Fixture Studio',country:'',category:'media',headline:'',description:'',website_url:null,is_published:role==='player'||theme==='dark'}});
  }
  if(url.hostname==='api.test'&&url.pathname==='/api/membership'){
   membershipReads++;
   assert.equal(route.request().headers().authorization,`Bearer ${token}`);
   if(failNextMembership){failNextMembership=false;return json({error:'Fixture network update'},503);}
   return json({owner:uid,subscription:{plan:'pro',status:'active',access_status:'pro',current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,billing_interval:'month',provider:'stripe'}});}
  throw Error('Unexpected external request '+url.origin+url.pathname);
 });
 await context.addInitScript(({user,token,exp,theme})=>{localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:exp,expires_in:3600,token_type:'bearer',user}));localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({appLock:false,onboardingDone:true,haptics:false,theme}));},{user,token,exp,theme});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 try{
  const studioRead=page.waitForResponse(response=>new URL(response.url()).origin==='https://api.test'&&new URL(response.url()).pathname==='/api/network/creator-studio'&&response.request().method()==='GET'&&response.ok());
  await page.goto(base+'/account');await page.getByRole('heading',{name:'Fixture member',exact:true}).waitFor();
  await studioRead;
  const creatorBadge=page.getByTestId('account-member-card').filter({visible:true}).getByTestId('account-creator-profile-tag');
  // Match the label itself: the badge container includes the sparkles icon-font glyph on web.
  if(role==='player')await creatorBadge.getByTestId('account-creator-profile-tag-label').filter({hasText:/^Creator$/,visible:true}).first().waitFor();
  else assert.equal(await creatorBadge.count(),0,'unpublished or restricted showcases must not render a Creator tag');
  assert.equal(profileReads,0,'Account entry reads metadata only until Posts opens');
  const profilePosts=page.getByTestId('profile-posts-link');
  await profilePosts.click();
  await page.getByRole('link',{name:'Open post: My profile gallery fixture',exact:true}).waitFor();
  assert.equal(profileReads,1,'Opening Posts loads one approved, owner-scoped page');
  await profilePosts.click();
  await page.getByTestId('account-open-settings').click();await page.getByRole('button',{name:'Manage membership',exact:true}).waitFor();await page.getByRole('button',{name:'Manage membership',exact:true}).click();
  await page.getByRole('heading',{name:'Your membership',exact:true}).waitFor(); await page.getByText('HOOPCHECK MEMBERSHIP',{exact:true}).waitFor();await page.getByText('Stripe · active',{exact:true}).waitFor();
  for(const appOnly of ['Restore purchases','Manage Apple subscription'])assert.equal(await page.getByRole('button',{name:appOnly,exact:true}).count(),0);
  assert.equal(membershipReads,1,'opening the verified screen reads account billing status once');
  failNextMembership=true;
  await page.getByRole('button',{name:'Refresh membership',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Membership could not be verified. Refresh before making changes.'}).waitFor();
  assert.equal(await page.getByRole('button',{name:/^Review (Pro|Premium)/}).count(),0,'Unverified membership must not offer a purchase');
  await page.getByRole('button',{name:'Refresh membership',exact:true}).click();
  await page.getByText('Stripe · active',{exact:true}).waitFor();
  assert.equal(membershipReads,3,'each explicit refresh performs one read');
  assert.equal(await page.getByRole('button',{name:/^Review (Pro|Premium)/}).count(),0);
  if(role==='fan')await page.getByText('No paid fan products are offered. Existing membership access and purchase restoration are preserved.',{exact:true}).waitFor();
  for(const name of ['Refresh membership','Terms of Service','Privacy Policy']){const button=page.getByRole('button',{name,exact:true});await button.scrollIntoViewIfNeeded();const box=await button.boundingBox();assert.ok(box&&box.height>=48,name+' touch target');}
  const expected=theme==='dark'?'rgb(20, 22, 28)':'rgb(251, 248, 244)';
  const proHeadings=page.getByRole('heading',{name:'Pro',exact:true});
  assert.ok(await proHeadings.count()>=1,'Membership shows Pro plan details');
  const fillsByHeading=await proHeadings.evaluateAll(nodes=>nodes.map(el=>{const values=[];while(el){const value=getComputedStyle(el).backgroundColor;if(value!=='rgba(0, 0, 0, 0)'&&value!=='transparent')values.push(value);el=el.parentElement;}return values;}));
  for(const fills of fillsByHeading)assert.ok(fills.includes(expected),'Membership screen retains the theme background: '+fills.join(', '));
  assert.equal(calls.some(path=>path.startsWith('/api/mobile/purchases/')||path.startsWith('/api/stripe/')),false,'web/old native module absence must not begin billing');assert.deepEqual(errors,[]);
  await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/${theme}-membership-${role}.png`,fullPage:true});
  await page.getByRole('button',{name:'Terms of Service',exact:true}).click();
  await page.waitForURL(url=>url.origin===new URL(base).origin&&url.pathname==='/legal'&&url.searchParams.get('document')==='terms');
  await page.emulateMedia({reducedMotion:role==='fan'?'reduce':'no-preference'});
  await page.goto(base+'/pre-sign');
  const fillRatio = expected => page.waitForFunction(value => {
    const track=document.querySelector('[data-testid="pre-sign-progress"]');
    const fill=document.querySelector('[data-testid="pre-sign-progress-fill"]');
    if(!track||!fill)return false;
    const width=track.getBoundingClientRect().width;
    return width>0&&Math.abs(fill.getBoundingClientRect().width/width-value)<0.015;
  },expected);
  const check=page.getByRole('checkbox',{name:'Verify the club reviewed'});
  await check.click();
  await page.getByText('1 of 6 reviewed',{exact:true}).waitFor();
  assert.equal(await check.isChecked(),true);
  await fillRatio(1/6);
  await page.getByRole('button',{name:'Reset checklist',exact:true}).click();
  await page.getByText('0 of 6 reviewed',{exact:true}).waitFor();
  assert.equal(await check.isChecked(),false);
  await fillRatio(0);
  await page.goto(base+'/link-unavailable');
  await page.getByText('This page is unavailable',{exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Open page',exact:true}).count(),0);
  for(const workspace of ['owner-hq','ambassador-hq']){
    await page.goto(base+'/account/'+workspace);
    await page.getByText('This private workspace is not available to your account.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Admin Control Center (web)',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Share referral link',exact:true}).count(),0);
  }
  assert.equal(calls.includes('/api/mobile/workspaces'),false,'Direct navigation must not fetch a workspace without a verified grant');
  assert.equal(calls.includes('/rest/v1/reviews'),false,'Direct author-column review reads must stay removed');
  if(role==='fan')assert.equal(calls.includes('/rest/v1/rpc/get_own_review_count'),false,'Fans must not request owner review counts');
  if(role==='fan')assert.equal(calls.includes('/rest/v1/rpc/get_follow_count'),false,'Fans must not request follower counts');
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
}
(async()=>{fs.mkdirSync('/tmp/hoopcheck-native-ui',{recursive:true});const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});try{for(const theme of ['light','dark'])for(const role of ['player','fan']){await verify(browser,theme,role);console.log('PASS: native membership unsupported-module/restore safeguards, '+role+' '+theme);}}finally{await browser.close();}})().catch(error=>{console.error(error);process.exit(1);});
