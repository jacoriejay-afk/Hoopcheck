/* eslint-disable @typescript-eslint/no-require-imports -- Isolated native-web visual and navigation regression. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const gate=fs.readFileSync(require('node:path').join(__dirname,'../../../lib/game-schedule/release.ts'),'utf8').match(/export const gameSchedulePublished: boolean = (true|false);/);
assert.ok(gate,'Missing Game Schedule release switch');
const gameSchedulePublished=gate[1]==='true';
const base = process.env.NATIVE_TEST_URL || 'http://127.0.0.1:8092';
if (!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Local fixture only');
const output=process.env.DESIGN_SCREENSHOTS || '/tmp/hoopcheck-native-ui';
const noticeFixture=Array.from({length:102},(_,i)=>({id:`00000000-0000-4000-8000-${String(i+1).padStart(12,"0")}`,target_type:"team",target_id:"22222222-2222-4222-8222-222222222222",notification_type:"team_update",title:`Fixture alert ${i+1}`,body:"Fixture alert body",read_at:"2026-01-02T00:00:00Z",created_at:new Date(Date.UTC(2026,0,1,0,0,-i)).toISOString()}));
const uid='11111111-1111-4111-8111-111111111111', team='22222222-2222-4222-8222-222222222222';
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const png=await require('sharp')({create:{width:180,height:80,channels:3,background:'#FF5A1F'}}).png().toBuffer();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
 try {for(const theme of ['light','dark']) {
  const context=await browser.newContext({viewport: require("./compact-layout.cjs").viewport,colorScheme:theme});const errors=[];let fail=true;let rpcCalls=0;let useLargeInbox=false;let alertsOlder=0;
  const user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.test',user_metadata:{account_type:'fan'}};
  const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})).toString('base64url')+'.fixture';
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());if(url.origin===new URL(base).origin)return route.continue();
   const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(url.origin==='https://api.test'&&url.pathname==='/api/network/creator-studio'){
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization','access-control-allow-methods':'GET'}});
    assert.equal(route.request().method(),'GET');
    assert.equal(url.search,'');
    assert.equal(route.request().headers().authorization,'Bearer '+token);
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({profile:{id:uid,account_type:'fan',moderation_status:'normal'},creator:null})});
   }
   if(url.hostname==='api.test' && url.pathname==='/api/mobile/bootstrap')return json({user:{id:uid,displayName:'Design Member',accountType:'fan'},entitlements:{tier:'free',hasPaidMembership:false,canReadHoopFeed:false,canWriteHoopFeed:false,canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:true}});
   if(url.hostname==='api.test'&&url.pathname==='/api/watchlist'){assert.equal(route.request().method(),'GET');assert.match(route.request().headers().authorization||'',/^Bearer /);assert.equal(url.searchParams.get('targetType'),'team');assert.equal(url.searchParams.get('targetId'),team);return json({entries:[]});}
   if(url.hostname==='fixture.supabase.co') {
    if(url.pathname==='/auth/v1/user')return json(user);
    if(url.pathname==='/rest/v1/notifications'&&useLargeInbox) {
     assert.equal(url.searchParams.get('user_id'),`eq.${uid}`);
     assert.match(route.request().headers().authorization||'',/^Bearer /);
     if(route.request().method()==='HEAD')return route.fulfill({status:200,headers:{'content-range':'*/0'}});
     const before=url.searchParams.get('or');
     if(before){assert.ok(before.includes(noticeFixture[99].id));alertsOlder++;return json(noticeFixture.slice(100));}
     return json(noticeFixture.slice(0,100));
    }
    if(url.pathname==='/rest/v1/rpc/get_own_profile'){
     assert.equal(route.request().method(),'POST');assert.deepEqual(JSON.parse(route.request().postData()||'{}'),{});
     const bearer=route.request().headers().authorization||'';assert.match(bearer,/^Bearer /);
     const claims=JSON.parse(Buffer.from(bearer.slice(7).split('.')[1],'base64url').toString('utf8'));assert.equal(claims.sub,uid);
     return json({id:uid,username:'design',display_name:'Design Member',account_type:'fan',preferred_language:'en',profile_visibility:'public',avatar_url:null,avatar_moderation_status:null});
    }
    if(url.pathname==='/rest/v1/rpc/get_public_follow_list'){
     rpcCalls++; const body=JSON.parse(route.request().postData()||'{}');assert.equal(body.p_mode==='following'?body.p_user_id:body.p_target_id,uid);assert.equal(body.p_target_type,body.p_mode==='followers'?'fan':null);
     // Use a terminal rejection so transport 503 retries cannot race the UI assertion.
     if(fail){return json({message:'Synthetic connection rejection'},400);}
     if(body.p_mode==='followers')return json([]);
     return json([{target_type:'team',target_id:team,display_name:'Design Club'},{target_type:'fan',target_id:uid,id:uid,display_name:'Design Fan'},{target_type:'player',target_id:uid,id:uid,account_type:'player',display_name:'MUST NOT SHOW PLAYER'}]);
    }
    if(url.pathname==='/rest/v1/teams'){const row={id:team,name:'Design Club',city:'Paris',country:'France',league_name:'Design League',logo_url:'https://media.test/logo.png',logo_bg:'light'};return json(route.request().headers().accept?.includes('vnd.pgrst.object')?row:[row]);}
    if(url.pathname==='/rest/v1/womens_teams')return json({id:team,name:'Design Women',city:'Paris',country:'France',league_name:'Design League',logo_url:'https://media.test/missing.png'});
    if(url.pathname.startsWith('/rest/v1/'))return json([]);
   }
   if(url.hostname==='media.test' && url.pathname==='/logo.png')return route.fulfill({contentType:'image/png',body:png});
   return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push({url:page.url(),error:e.stack||e.message}));
  await page.addInitScript(theme=>{const key='hoopcheck:device-preferences:v1';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({haptics:false,appLock:false,onboardingDone:false,theme}));},theme);
  // Fresh launch: the sole startup presentation must dismiss and release input.
  await page.goto(base);await page.getByRole('button',{name:'Skip',exact:true}).click();
  await page.getByRole('button',{name:'Create an account',exact:true}).waitFor();
  await page.getByRole('img',{name:'HoopCheck™',exact:true}).waitFor();
  const guestBanner=page.getByTestId('home-welcome-banner');
  await guestBanner.getByRole('heading',{name:/welcome to hoopcheck/i}).waitFor();
  const guestPane=guestBanner.getByTestId('guest-welcome-glass');
  const guestImages=await guestBanner.locator('img').evaluateAll(images=>images.map(image=>image.getAttribute('src')));
  assert.equal(guestImages.length,1,'Guest Home uses one bundled mark, not background artwork');
  assert.match(guestImages[0] || '',/hoopcheck-mark(?:-light)?[.]/,'The guest mark is the original bundled artwork');
  assert.equal(await guestBanner.getByRole('img').count(),0,'Decorative artwork stays out of the accessibility tree');
  await page.waitForFunction(() => {
    const pane=document.querySelector('[data-testid="guest-welcome-glass"]');
    return pane && getComputedStyle(pane).backgroundColor==='rgba(0, 0, 0, 0)';
  });
  await guestPane.getByRole('heading',{name:/welcome to hoopcheck/i}).waitFor();
  assert.equal(await guestBanner.getByRole('link').count(),0,'Guests never see a member-only action');
  assert.equal(await page.getByText(/know who you.re signing with/i).count(),0,'Guest Home omits the old promo');

  await require("./compact-layout.cjs").capture(page, {path:`${output}/welcome-arena-${theme}.png`,fullPage:true});
  await page.getByRole('link',{name:'About HoopCheck™ →',exact:true}).click();await page.getByText('Our mission',{exact:true}).waitFor();
  await require("./compact-layout.cjs").capture(page, {path:`${output}/about-${theme}.png`,fullPage:true});
  await page.goto(base);await page.getByRole('textbox',{name:'Search players, coaches, teams, or leagues',exact:true}).fill('Olympia');await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('textbox',{name:'Email',exact:true}).waitFor();assert.equal(new URL(page.url()).pathname,'/sign-in');
  await page.getByRole('button',{name:'Show password',exact:true}).waitFor();
  await page.getByRole('button',{name:'Show password',exact:true}).click();
  await page.getByRole('button',{name:'Hide password',exact:true}).waitFor();
  await page.getByRole('button',{name:'Hide password',exact:true}).click();
  await page.getByRole('button',{name:'Continue with Google',exact:true}).waitFor();
  // Capture only after the Reanimated entrance settles.
  await page.waitForTimeout(850);
  await require("./compact-layout.cjs").capture(page, {path:`${output}/sign-in-arena-${theme}.png`,fullPage:true});
  await page.addInitScript(({token,user})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600,user})),{token,user});
  // Restored auth with unfinished onboarding reproduces the reported startup
  // conditions in RN Web. This cannot establish UIKit touch delivery on iPhone.
  await page.evaluate(theme=>localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({haptics:false,appLock:false,onboardingDone:false,theme})),theme);
  await page.goto(base+'/dashboard');await page.getByRole('button',{name:'Skip',exact:true}).click();
  await page.getByRole('link',{name:'Explore directory',exact:true}).filter({visible:true}).waitFor();
  const memberBanner=page.getByTestId('home-welcome-banner').filter({visible:true});
  await memberBanner.getByRole('heading',{name:/welcome back/i}).waitFor();
  await memberBanner.getByText('Design Member',{exact:true}).first().waitFor();
  await memberBanner.getByText(/welcome back/i).waitFor();
  await memberBanner.getByRole('link',{name:'Account & membership',exact:true}).waitFor();
  assert.equal(await memberBanner.count(),1,'Home renders a single member greeting');
  const shortcuts=page.getByTestId('home-social-shortcuts');
  await shortcuts.getByRole('link',{name:'HoopFeed',exact:true}).waitFor();
  await shortcuts.getByRole('link',{name:'HoopReels',exact:true}).waitFor();
  assert.ok((await shortcuts.boundingBox()).y>(await memberBanner.boundingBox()).y,'Shortcuts follow the member greeting');
  assert.equal(await page.getByText(/know who you.re signing with/i).count(),0,'Member Home omits the old promo');
  const chrome=page.getByTestId('tip-off-clear-header');
  await chrome.getByRole('button',{name:'Search',exact:true}).click();
  await chrome.getByRole('textbox',{name:'Search basketball directory'}).waitFor();
  await chrome.getByRole('button',{name:'Cancel search',exact:true}).click();
  const scroll=page.getByTestId('dashboard-scroll');
  const dock=page.getByTestId('native-tab-bar');
  assert.ok((await scroll.boundingBox()).y + (await scroll.boundingBox()).height > (await dock.boundingBox()).y,'Home content extends underneath the dock');
  await chrome.getByTestId('web-clear-chrome-backdrop').waitFor();
  assert.equal(await dock.getByTestId('web-clear-chrome-backdrop').count(),2);
  const shader=await chrome.getByTestId('web-clear-chrome-backdrop').evaluate(e=>getComputedStyle(e).backdropFilter);
  assert.ok(shader.includes('blur(8px)'),shader);

  await page.getByRole('button',{name:'Account tools & support',exact:true}).click();
  await page.getByText('Sign out',{exact:true}).scrollIntoViewIfNeeded();
  await page.getByRole('link',{name:'Explore directory',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/search');
  await page.getByRole('textbox',{name:'Search players, coaches, teams, or leagues',exact:true}).fill('');
  await page.getByTestId('directory-teams').filter({visible:true}).click();
  await page.waitForURL(url=>url.pathname==='/teams');
  await page.getByTestId('orange-dock-home').click();
  await page.getByRole('link',{name:'Explore directory',exact:true}).filter({visible:true}).waitFor();
  await page.getByRole('heading',{name:'My Teams',exact:true}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await require("./compact-layout.cjs").capture(page, {path:`${output}/dashboard-${theme}.png`,fullPage:true});
  console.log(`PASS ${theme}: fresh/restored-auth onboarding dismissal, dashboard scroll and directory/tab input`);
  await page.goto(base+'/account');
  await page.getByTestId('account-open-settings').waitFor();
  await require("./compact-layout.cjs").capture(page, {path:`${output}/account-${theme}.png`,fullPage:true});
  await page.getByTestId('account-open-settings').click();
  await page.getByRole('button',{name:'Manage membership',exact:true}).waitFor();
  await require("./compact-layout.cjs").capture(page, {path:`${output}/settings-${theme}.png`,fullPage:true});
  await page.getByRole('button',{name:'Manage membership',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/membership');
  await page.getByTestId('native-page-header').getByRole('heading',{name:'Membership',exact:true}).waitFor();
  await require("./compact-layout.cjs").capture(page, {path:`${output}/membership-${theme}.png`,fullPage:true});
  await page.goto(base+'/account');
  assert.equal(await page.getByRole('button',{name:'Owner HQ',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Ambassador HQ',exact:true}).count(),0);
  const community=page.getByRole('button',{name:'Community',exact:true});
  const hoopChat=page.getByRole('button',{name:'HoopChat',exact:true});
  await hoopChat.waitFor({state:'visible'});
  assert.equal(await community.getAttribute('aria-expanded'),'true','Community shortcuts are visible by default');
  await community.click();
  await hoopChat.waitFor({state:'hidden'});
  await community.click();
  await hoopChat.click();
  await page.waitForURL(url=>url.pathname==='/messages');
  await page.getByTestId('orange-header-alerts').filter({visible:true}).click();
  await page.waitForURL(url=>url.pathname==='/notifications'&&url.searchParams.get('tab')==='activity');
  await page.getByText('No notifications yet',{exact:true}).waitFor();
  await require('./compact-layout.cjs').capture(page,{path:`${output}/notifications-${theme}.png`,fullPage:true});
  await page.getByRole('button',{name:'Trust & pay',exact:true}).click();
  await page.getByText('No alerts in this category',{exact:true}).waitFor();
  const alertSearch=page.getByRole('textbox',{name:'Search loaded alerts',exact:true});
  await alertSearch.fill('no matching alert');
  await page.getByText('No matching alerts',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Clear filters',exact:true}).click();
  await page.getByText('No notifications yet',{exact:true}).waitFor();
  assert.equal(await alertSearch.inputValue(),'');
  if(theme==='dark'){
    useLargeInbox=true;
    await page.goto(base+'/notifications?tab=activity');
    await page.getByText('Fixture alert 1',{exact:true}).waitFor();
    assert.equal(alertsOlder,0,'No background inbox history reads at entry');
    const last=await page.getByText('Fixture alert 1',{exact:true}).evaluateHandle(el=>{
      let container=el.parentElement;
      while(container&&(!/auto|scroll/.test(getComputedStyle(container).overflowY)||container.scrollHeight<=container.clientHeight)){container=container.parentElement;}
      return container;
    });
    assert.ok(await last.evaluate(el=>el!=null),'Virtualized inbox keeps a single scrolling viewport');
    await last.evaluate(el=>el.scrollTop=el.scrollHeight);
    await page.getByText('Fixture alert 99',{exact:true}).waitFor();
    await last.evaluate(el=>el.scrollTop=el.scrollHeight);
    await page.getByText('Fixture alert 102',{exact:true}).waitFor();
    assert.equal(alertsOlder,1,'Only one scoped older-page request is made for the cursor');
    assert.ok(await page.getByText('Fixture alert 1',{exact:true}).count()===0,'Distant offscreen alert is not kept in the row pool');
  }
  await page.goto(base+'/account');
  fail=true; // Home now reads the same follow contract; inject this failure at the intended screen.
  await page.getByRole('link',{name:'Followers and following',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/connections');
  await page.getByText('Connections could not be loaded. Please try again.',{exact:true}).waitFor();
  fail=false; // Retain failure through focus/auth revalidation until the explicit retry.
  await page.getByRole('button',{name:'Try again',exact:true}).click();await page.getByText('Design Club',{exact:true}).waitFor();
  assert.equal(await page.getByText('MUST NOT SHOW PLAYER',{exact:true}).count(),0);
  await require("./compact-layout.cjs").capture(page, {path:`${output}/connections-${theme}.png`,fullPage:true});
  await page.getByRole('tab',{name:'Followers',exact:true}).click();await page.getByText('No public connections yet',{exact:true}).waitFor();
  await require("./compact-layout.cjs").capture(page, {path:`${output}/connections-empty-${theme}.png`,fullPage:true});
  await page.getByRole('tab',{name:'Following',exact:true}).click();await page.getByRole('link',{name:/Design Club/}).click();
  const image=page.getByRole('img',{name:'Design Club logo',exact:true});await image.waitFor();await image.evaluate(async el=>{const img=el.tagName==='IMG'?el:el.querySelector('img');if(img)await img.decode();});
  await require("./compact-layout.cjs").capture(page, {path:`${output}/team-artwork-${theme}.png`,fullPage:true});
  await page.goto(base+'/womens/'+team);await page.getByRole('img',{name:'Design Women initials badge',exact:true}).waitFor();
  await require("./compact-layout.cjs").capture(page, {path:`${output}/team-artwork-fallback-${theme}.png`,fullPage:true});
  await page.setViewportSize({width:320,height:740});await page.goto(base+'/dashboard');await page.getByRole('link',{name:'Explore directory',exact:true}).filter({visible:true}).waitFor();
  await page.getByRole('heading',{name:'My Teams',exact:true}).filter({visible:true}).waitFor();
  const court=page.getByRole('heading',{name:'MY COURT',exact:true}).locator('..').locator('..');
  await court.getByRole('heading',{name:'MY COURT',exact:true}).filter({visible:true}).waitFor();
  assert.equal(await page.getByRole('img',{name:'HoopCheck™',exact:true}).count(),1,'Dashboard renders one official brand header');
  await court.getByRole('link',{name:'Check teams',exact:true}).waitFor();
  const scheduleShortcut=court.getByRole('link',{name:'Game Schedule',exact:true});
  if(gameSchedulePublished) await scheduleShortcut.waitFor();
  else assert.equal(await scheduleShortcut.count(),0,'My Court must not expose the held Game Schedule shortcut');
  await court.getByRole('link',{name:'Fan groups',exact:true}).waitFor();
  await court.getByRole('button',{name:'Customize My Court',exact:true}).click();
  await court.getByRole('checkbox',{name:'Leagues',exact:true}).waitFor();
  assert.equal(await court.getByRole('checkbox',{name:'Find players',exact:true}).count(),0,'Fans cannot customize a shortcut to an unauthorized player directory');
  await court.getByRole('button',{name:'Finish customizing My Court',exact:true}).click();
  await court.getByRole('link',{name:'HoopChat',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/messages');
  await page.getByTestId('orange-dock-home').click();
  await page.getByRole('link',{name:'Explore directory',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/search');
  await page.getByRole('heading',{name:'Browse categories',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Community & games',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Professional network & safety',exact:true}).waitFor();
  assert.equal(await page.getByTestId('directory-players').count(),0,'Fan discovery excludes inaccessible player directory');
  await page.getByTestId('orange-dock-home').click();
  await page.getByRole('heading',{name:'MY COURT',exact:true}).waitFor();
  const menu=page.getByRole('button',{name:'Open account menu',exact:true});
  const settings=page.getByRole('menuitem',{name:'Settings',exact:true});
  await menu.click();
  await settings.waitFor();
  await menu.click();
  await settings.waitFor({state:'detached'});
  assert.equal(await page.getByText('43%',{exact:false}).count(),0,'Do not show mockup profile metrics');
  assert.equal(await page.getByRole('link',{name:'Review a Team',exact:true}).count(),0,'Fans never receive player-review CTA');

  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await require("./compact-layout.cjs").capture(page, {path:`${output}/dashboard-320-${theme}.png`,fullPage:true});
  assert.ok(rpcCalls>=3);assert.deepEqual(errors,[]);console.log(`PASS ${theme}: public About/search gate, native connections retry/fan scope/tabs/empty/navigation, decoded logo/failure fallback, 320px layout`);
  await context.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
