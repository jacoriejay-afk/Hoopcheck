// CI browser checks use fixture records only; no live accounts are modified.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const baseURL = process.env.THEME_TEST_BASE_URL || 'http://127.0.0.1:3000';
for (let attempt=0; attempt<30; attempt++) {
  try { if ((await fetch(`${baseURL}/robots.txt`)).ok) break; } catch { /* server startup */ }
  if (attempt===29) throw new Error('Production test server did not start');
  await new Promise(resolve=>setTimeout(resolve,1000));
}
const browser = await chromium.launch({ ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : { channel: 'chrome' }), headless:true, args:['--no-sandbox'] });
const uid='11111111-1111-4111-8111-111111111111', tid='22222222-2222-4222-8222-222222222222';
try {
 for (const gender of ['mens','womens']) for (const width of [390,1440]) {
  const user={id:uid,aud:'authenticated',role:'authenticated',email:'profile-test@hoopcheck.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
  const now=Math.floor(Date.now()/1000), jwt=btoa(JSON.stringify({sub:uid,aud:'authenticated',role:'authenticated',iat:now,exp:now+3600}));
  const session={access_token:`eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${jwt}.fixture-signature`,refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,expires_at:now+3600,user};
  let profile={id:uid,account_type:'player',basketball_type:gender,display_name:'QA Player',first_name:'QA',last_name:'Player',position:'SG',years_pro:4,current_team:null,current_country:'Old country',height:null,profile_visibility:'players_only',player_verified:false,selected_team_id:null,selected_womens_team_id:null,free_agent:false,avatar_moderation_status:'approved',professional_experience:true,bio:'A player profile',preferred_language:'en',theme_preference:'light',current_country_public:false};
  const team={id:tid,name:`${gender==='mens'?'Men':'Women'} QA Club`,country:'QA Country',city:'QA City',league_name:'QA League',basketball_type:gender,active:true,created_at:'2020-01-01T00:00:00Z'};
  let subscription={plan:'pro',status:'active',access_status:'active',current_period_end:null};
  let eligible=false,patches=[];
  let blocked=[{blocked_id:tid}],blockReads=0,unblocks=0,confirmUnblock=false;
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await context.addCookies([{name:'sb-ci-auth-token',value:'base64-'+Buffer.from(JSON.stringify(session)).toString('base64url'),url:baseURL}]);
  await context.addInitScript(session=>{localStorage.setItem('sb-ci-auth-token',JSON.stringify(session));if(!localStorage.getItem('hoopcheck-theme'))localStorage.setItem('hoopcheck-theme','light');localStorage.setItem('hoopcheck-language','en');},session);
  const page=await context.newPage();
  await page.route('https://ci.invalid/**',async route=>{
   const req=route.request(),url=new URL(req.url());
   const headers={'access-control-allow-origin':baseURL,'access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','access-control-allow-headers':req.headers()['access-control-request-headers']||'*','cache-control':'no-store'};
   if(req.method()==='OPTIONS') return route.fulfill({status:204,headers});
   let data=[];
   if(url.pathname==='/auth/v1/user') {
    if(req.method()==='PUT') user.user_metadata={...user.user_metadata,...req.postDataJSON().data};
    data=user;
   }
   else if(url.pathname.endsWith('/rpc/get_own_profile')) data=profile;
   else if(url.pathname.endsWith('/rpc/get_own_reviews_page')){
    assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,`Bearer ${session.access_token}`);
    assert.deepEqual(req.postDataJSON(),{p_expected_owner:uid,p_after:null});
    data={owner_id:uid,rows:[]};
   }
   else if(url.pathname.endsWith('/rpc/has_own_review')){
    assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,`Bearer ${session.access_token}`);
    assert.equal(req.postDataJSON().p_expected_owner,uid);data=false;
   }
   else if(url.pathname.endsWith('/profiles')){
    if(req.method()==='PATCH'){const patch=req.postDataJSON();patches.push(patch);profile={...profile,...patch};data={id:uid};}
    else if(url.searchParams.get('id')===`in.(${tid})`)data=[{id:tid,display_name:'Blocked fixture member'}];
    else data=profile;
   } else if (url.pathname.endsWith('/user_blocks')) {
    assert.equal(req.headers().authorization,`Bearer ${session.access_token}`);
    assert.equal(url.searchParams.get('blocker_id'),`eq.${uid}`);
    if (req.method()==='DELETE') {
      assert.equal(url.searchParams.get('blocked_id'),`eq.${tid}`);
      unblocks++;
      data=confirmUnblock?blocked:[];
      if (confirmUnblock) blocked=[];
    } else {
      blockReads++;
      data=blocked;
    }
   } else if(url.pathname.endsWith('/subscriptions'))data=subscription;
   else if(url.pathname.endsWith('/rpc/can_user_review_team'))data=eligible;
   else if(url.pathname.includes('/rpc/get_current_user_admin_role'))data=null;
   else if(url.pathname.includes('/rpc/is_current_user_admin_or_moderator'))data=false;
   else if(url.pathname.endsWith('/teams'))data=[{...team,name:'Men QA Club',basketball_type:'mens'}];
   else if(url.pathname.endsWith('/womens_teams'))data=[{...team,name:'Women QA Club',basketball_type:'womens'}];
   else if(url.pathname.endsWith('/leagues')||url.pathname.endsWith('/womens_leagues'))data=[{id:'33333333-3333-4333-8333-333333333333',name:'QA League',country:'QA Country',basketball_type:gender}];
   await route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.route('**/api/membership', route => route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({owner:uid,subscription:{...subscription,cancel_at_period_end:false,billing_interval:'month',provider:'stripe'}})}));
  await page.goto(`${baseURL}/account`);
  await page.locator('.hc-account-minimal-header').waitFor();
  assert.equal(await page.locator('.hc-account-panel[open]').count(),0,'Account initially shows compact navigation, not the full editor/settings stack');
  await page.locator('.hc-account-simple-nav a[href="#profile-editor"]').click();
  await page.locator('#profile-editor').waitFor();
  assert.equal(await page.locator('#profile-editor').isVisible(),true,'Editor deep link opens its disclosure');
  assert.equal(await page.locator('#account-settings').isVisible(),false,'Unrelated settings remain collapsed');
  // The compact Account UI stores styling controls within an accessible disclosure.
  const appearanceSummary=page.locator('.hc-account-tools > summary').filter({hasText:'Profile appearance and social links'});
  await appearanceSummary.click();
  await page.getByRole('radio',{name:'Violet'}).check();
  await page.getByRole('radio',{name:/Showcase/}).check();
  await page.getByRole('textbox',{name:'Instagram'}).fill('https://instagram.com/qa_player');
  await page.getByRole('button',{name:'Save profile style'}).click();
  await page.getByRole('status').filter({hasText:'Profile style and links saved.'}).waitFor();
  assert.equal(user.user_metadata.hoopcheck_profile_cover,'violet');
  assert.equal(user.user_metadata.hoopcheck_profile_layout,'showcase');
  assert.equal(user.user_metadata.hoopcheck_social_links?.instagram,'https://instagram.com/qa_player');
  assert.equal(await page.locator('.hc-account-minimal-header').count(),1,'Account uses a compact identity header');
  assert.equal(await page.getByRole('radio',{name:'Violet'}).isChecked(),true,'Saved cover is still selected');
  const extraDetails=page.locator('#profile-editor .hc-profile-edit-extra');
  assert.equal(await extraDetails.getAttribute('open'),null,'Advanced details start collapsed');
  assert.equal(await page.locator('#position').isVisible(),false,'Advanced fields are hidden initially');
  assert.equal(await page.locator('#profile-editor-field-display_name').isVisible(),true,'Primary display name remains visible');
  assert.equal(await page.locator('#profile-editor-field-bio').isVisible(),true,'Primary bio remains visible');
  await extraDetails.locator('summary').click();
  await page.locator('#position').selectOption('PG');
  await page.locator('#player-height').fill('193 cm');
  await page.locator('#current-team .hc-shared-picker-trigger').click();
  const picker=page.getByRole('dialog',{name:'Current team',exact:true});
  await picker.locator('input').first().fill('QA');
  await picker.locator('.hc-shared-picker-row').filter({hasText:team.name}).click();
  await page.locator('.hc-shared-picker').filter({hasText:'Favorite teams'}).locator('.hc-shared-picker-trigger').click();
  const favorites=page.getByRole('dialog',{name:'Favorite teams',exact:true});
  await favorites.locator('input').first().fill('QA');
  await favorites.locator('.hc-shared-picker-row').filter({hasText:team.name}).click();
  await page.locator('#profile-editor button[type="submit"]').click();
  await page.waitForFunction(()=>!document.querySelector('#profile-editor button[type="submit"]').disabled);
  assert.ok(patches.length>0,'Profile update was sent');
  const saved=patches.find(p=>p.height==='193 cm');
  assert.ok(saved, `Expected profile PATCH containing height 193 cm; observed PATCH keys: ${JSON.stringify(patches.map(p=>Object.keys(p).sort()))}; observed heights: ${JSON.stringify(patches.map(p=>p.height ?? null))}`);
  assert.equal(saved.position,'PG');assert.equal(saved.current_team,team.name);assert.equal(saved.current_country,'QA Country');assert.equal(saved.favorite_teams,team.name);
  assert.equal(saved.profile_visibility,'players_only','Editing preserves private visibility');
  for(const key of ['player_verified','selected_team_id','selected_womens_team_id','years_pro'])assert.ok(!(key in saved),`${key} is not self-assigned`);
  const checklist=page.locator('#team-review-checklist');
  await checklist.locator('input[type="checkbox"]').check();
  assert.equal(await checklist.getByRole('link',{name:'Continue to review'}).count(),0,'Selection alone cannot unlock review writing');
  profile={...profile,player_verified:true,[gender==='mens'?'selected_team_id':'selected_womens_team_id']:tid};eligible=true;
  await page.reload();await page.locator('#team-review-checklist').waitFor();
  await page.locator('#team-review-checklist input[type="checkbox"]').check();
  const reviewLink=page.getByRole('link',{name:'Continue to review'});await reviewLink.waitFor();
  assert.equal(await reviewLink.getAttribute('href'),`/${gender==='mens'?'teams':'womens'}/${tid}/review`);
  subscription={...subscription,status:'canceled'};
  await page.reload();await page.locator('#team-review-checklist').waitFor();
  await page.locator('#team-review-checklist input[type="checkbox"]').check();
  await page.waitForFunction(()=>document.querySelector('#team-review-checklist ul').getAttribute('aria-busy')==='false');
  assert.equal(await reviewLink.count(),0,'Inactive membership does not unlock reviews');
  subscription={...subscription,status:'active'};
  await page.goto(`${baseURL}/feed`);await page.locator('.hc-feed-slim-composer').waitFor();
  const header=await page.locator('header.site-header-global').boundingBox(),composer=await page.locator('.hc-feed-slim-composer').boundingBox();
  assert.ok(header.height>0,'HoopFeed app bar is visible');assert.ok(composer.y>header.y,'Composer follows the HoopFeed app bar');
  assert.equal(await page.locator('header.site-header-global a[aria-label="HoopFeed™"] .hc-header-feed-artwork use[href="/hoopfeed-header-lettering.svg#hoopfeed-artwork"]').count(),1,'Exactly one branded HoopFeed top-bar logo');
  assert.equal(await page.locator('.hc-hoopfeed-brand-header').count(),0,'No duplicate HoopFeed page banner');
  assert.equal(await page.locator('button.global-back-button').count(),0,'HoopFeed has no global back control');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'No horizontal overflow');
  await page.goto(`${baseURL}/profile`);
  await page.locator('.hc-social-profile[data-profile-cover="violet"]').waitFor();
  await page.locator('.hc-member-profile-page[data-profile-layout="showcase"]').waitFor();
  assert.equal(await page.locator('.hc-social-profile').getByText(user.email,{exact:false}).count(),0);
  const sectionNav=page.getByRole('navigation',{name:'Profile sections'});
  await sectionNav.getByRole('link',{name:'Posts',exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.hc-social-profile-nav a[href="#profile-posts"]')?.getAttribute('aria-current')==='location');
  assert.equal(await page.locator('#profile-about').isVisible(),false,'Posts are the default social view');
  await sectionNav.getByRole('link',{name:'About',exact:true}).click();
  await page.locator('#profile-about').waitFor();
  assert.equal(await page.locator('#profile-posts').isVisible(),false,'Only selected profile content is visible');
  await sectionNav.getByRole('link',{name:'Career',exact:true}).click();
  await page.locator('#career-passport').waitFor();
  assert.equal(await page.locator('#profile-about').isVisible(),false,'Career has its own panel');
  await page.goto(`${baseURL}/profile`);
  await page.locator('.hc-social-profile').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Profile fits the viewport');
  await page.getByRole('navigation',{name:'Profile quick links'}).getByRole('link',{name:'Settings',exact:true}).click();
  await page.waitForURL(`${baseURL}/settings`);
  await page.locator('main.hc-settings-page h1').waitFor();
  assert.match(await page.locator('main.hc-settings-page h1').textContent(), /^settings$/i);
  if (width===390 && gender==='mens') {
    const settings=page.getByRole('region',{name:'Blocked accounts'});
    await settings.locator('summary').waitFor();
    assert.equal(blockReads,0,'Blocked account data loads only when opened');
    await settings.locator('summary').click();
    const unblock=settings.getByRole('button',{name:'Unblock Blocked fixture member'});
    await unblock.click();
    await settings.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.equal(unblocks,0,'Cancel sends no unblock request');
    await unblock.click();
    await settings.getByRole('button',{name:'Confirm unblock'}).click();
    await settings.getByRole('alert').filter({hasText:'Unblock could not be confirmed'}).waitFor();
    assert.equal(unblocks,1);
    await settings.getByRole('button',{name:'Refresh blocked accounts'}).click();
    await unblock.click();
    confirmUnblock=true;
    await settings.getByRole('button',{name:'Confirm unblock'}).click();
    await settings.getByText('No blocked accounts.').waitFor();
    await settings.getByRole('status').filter({hasText:'Account unblocked.'}).waitFor();
    assert.equal(unblocks,2);
    const edits=patches.length;
    await page.getByRole('button',{name:/Midnight Black/}).click();
    await page.locator('html.theme-dark.theme-midnight').waitFor();
    const surface=await page.evaluate(()=>{
      const probe=document.createElement('span');
      probe.style.backgroundColor='var(--hc-dark-surface)';
      document.body.append(probe);
      const color=getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    });
    assert.equal(surface,'rgb(17, 17, 17)');
    const response=await page.reload();
    assert.match(await response.text(),/class="[^"]*theme-dark theme-midnight/);
    await page.getByRole('button',{name:/Midnight Black/,pressed:true}).waitFor();
    assert.equal(patches.length,edits,'Selecting the device appearance sends no profile changes');
    await page.goto(`${baseURL}/account#account-settings`);
    await page.getByRole('switch',{name:'Dark Mode',checked:true}).waitFor();
    assert.equal(await page.locator('html.theme-midnight').count(),1);
    await page.goBack();
    await page.waitForURL(`${baseURL}/settings`);
    await page.getByRole('button',{name:/Light Mode/}).click();
    await page.locator('html.theme-light').waitFor();
    assert.equal(await page.locator('html.theme-midnight').count(),0);
  }
  await page.goBack();
  await page.waitForURL(`${baseURL}/profile`);
  await page.getByRole('navigation',{name:'Profile quick links'}).waitFor();
  console.log(`PASS ${gender} ${width}px: editable profile, team dropdown, privacy preservation, review eligibility, compact feed, Settings navigation`);
  await context.close();
 }
} finally {await browser.close();}
