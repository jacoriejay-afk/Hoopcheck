/* eslint-disable @typescript-eslint/no-require-imports -- Synthetic localhost fixture. */
const {fulfillUnreadCount}=require("./notification-count-fixture.cjs");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
const captures=process.env.PROFILE_SCREENSHOTS||'/tmp/hoopcheck-native-ui';
const base=process.env.NATIVE_TEST_URL||'http://127.0.0.1:8096';if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local fixture only');
async function verify(browser,theme,role='player'){
 const context=await browser.newContext({viewport: require("./compact-layout.cjs").viewport,colorScheme:theme});
 const uid='11111111-1111-4111-8111-111111111111',exp=Math.floor(Date.now()/1000)+3600;
 let user={id:uid,aud:'authenticated',email:'fixture@example.test',user_metadata:{hoopcheck_profile_cover:'court'}};
 const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,exp,role:'authenticated'})).toString('base64url')+'.fixture';
 let profile={id:uid,account_type:role,first_name:'Locked',last_name:'Identity',username:'fixture',years_pro:4,display_name:'Fixture Member',bio:'Fixture bio',hometown:'Town',nationality:'US',favorite_teams:'Club',favorite_leagues:'League',interests:'Interests',experience_summary:'Coach background',position:'PG',height:'193 cm',current_country:'France',current_team:'Fixture Club',free_agent:false,current_country_public:false,profile_visibility:'players_only'};
 let failed=false;const writes=[],errors=[];
 let finishInitialProfile;
 const initialProfileGate = new Promise(resolve=>{finishInitialProfile=resolve;});
 await context.routeWebSocket('**/*',socket=>socket.close());
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),method=request.method();if(url.origin===new URL(base).origin)return route.continue();
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(data)});
  if(method==='OPTIONS')return json({});
  if(url.hostname==='api.test'&&url.pathname==='/api/mobile/bootstrap')return json({user:{id:uid,displayName:'Fixture Member',accountType:role},entitlements:{tier:'free',hasPaidMembership:false,canReadHoopFeed:role==='player',canWriteHoopFeed:role==='player',canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:role==='fan'}});
  if(url.origin==='https://api.test'&&url.pathname==='/api/network/creator-studio'){
   assert.equal(request.method(),'GET');
   assert.equal(url.search,'');
   assert.equal(request.headers().authorization,'Bearer '+token);
   return json({profile:{id:uid,account_type:role,moderation_status:'normal'},creator:null});
  }
  if(url.hostname==='fixture.supabase.co'){
   if(url.pathname==='/auth/v1/user'){
    if(method==='PUT'){assert.equal(request.headers().authorization,`Bearer ${token}`);const body=request.postDataJSON();assert.deepEqual(Object.keys(body.data).sort(),['hoopcheck_profile_cover','hoopcheck_profile_layout','hoopcheck_social_links']);assert.equal(body.data.hoopcheck_profile_cover,'rose');assert.equal(body.data.hoopcheck_profile_layout,'compact');assert.equal(body.data.hoopcheck_social_links.website,'https://example.test/');user={...user,user_metadata:{...user.user_metadata,...body.data}};}
    return json(user);
   }
   if(url.pathname==="/rest/v1/notifications")return fulfillUnreadCount(route,{uid,token,count:0});
   if(url.pathname==='/rest/v1/user_blocks')return json([]);
   if(url.pathname==='/rest/v1/rpc/is_admin')return json(false);
   if(url.pathname==='/rest/v1/rpc/get_public_follow_list'){assert.equal(method,'POST');assert.deepEqual(request.postDataJSON(),{p_mode:'following',p_target_type:null,p_target_id:null,p_user_id:uid});return json([]);}
   if(url.pathname==='/rest/v1/rpc/get_own_review_count'){assert.equal(role,'player');assert.equal(method,'POST');assert.deepEqual(request.postDataJSON(),{p_expected_owner:uid});assert.equal(request.headers().authorization,`Bearer ${token}`);return json({owner_id:uid,count:3});}
   if(url.pathname==='/rest/v1/rpc/get_follow_count'){assert.equal(role,'player');assert.equal(method,'POST');assert.deepEqual(request.postDataJSON(),{p_target_type:'player',p_target_id:uid});assert.equal(request.headers().authorization,`Bearer ${token}`);return json(3);}
   if(url.pathname==='/rest/v1/feed_posts'){
    assert.equal(method,'HEAD');assert.equal(role,'player');assert.equal(url.searchParams.get('author_id'),'eq.'+uid);assert.equal(url.searchParams.get('select'),'id');
    return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'*/0'}});
   }
   if(url.pathname==='/rest/v1/rpc/get_own_profile'){assert.equal(request.headers().authorization,`Bearer ${token}`);assert.deepEqual(request.postDataJSON(),{});await initialProfileGate;return json(profile);}
   if(url.pathname==='/rest/v1/teams'){
    assert.equal(method,'GET');assert.equal(role,'player');
    assert.equal(url.searchParams.get('active'),'eq.true');assert.equal(url.searchParams.get('basketball_type'),'eq.mens');
    return json([{id:'22222222-2222-4222-8222-000000000001',name:'Fixture Tigers',country:'Portugal'}]);
   }
   if(url.pathname==='/rest/v1/womens_teams'){
    assert.equal(method,'GET');assert.equal(role,'player');
    assert.equal(url.searchParams.get('active'),'eq.true');
    return json([{id:'22222222-2222-4222-8222-000000000002',name:'Fixture Tigers Women',country:'Portugal'}]);
   }
   if(url.pathname==='/rest/v1/profiles'){
    assert.equal(url.searchParams.get('id'),`eq.${uid}`);
    if(method==='PATCH'){
     const body=request.postDataJSON();writes.push(body);for(const key of ['id','first_name','last_name','years_pro','player_verified','coach_verified','account_type','admin_role'])assert.equal(key in body,false);
     if(!failed){failed=true;return json({message:'Fixture rejected save' },403);}profile={...profile,...body};return json({id:uid});
    }
    return json({...profile,avatar_moderation_status:'approved',avatar_url:null,player_verified:role==='player'});
   }
  }
  throw Error(`Unexpected external fixture request ${url.origin}${url.pathname}`);
 });
 await context.addInitScript(({token,user,exp})=>{localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:exp,user}));localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({appLock:false,haptics:false,onboardingDone:true}));},{token,user,exp});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(`${base}/account`);await page.getByRole('button',{name:'Edit profile',exact:true}).click();
  try {
    await page.getByRole('progressbar',{name:'Loading your profile…',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Retry profile',exact:true}).count(),0);
  } finally { finishInitialProfile(); }
  await page.getByRole('textbox',{name:'Display name',exact:true}).waitFor();
  assert.equal(await page.getByTestId('orange-dock-profile').count(),0);
  if(role==='player'&&theme==='dark'){
    await page.screenshot({path:`${captures}/edit-profile-draft-preview.png`,animations:'disabled'});
  }
  assert.equal(await page.getByRole('textbox',{name:'Display name',exact:true}).inputValue(),'Fixture Member');assert.equal(await page.getByRole('textbox',{name:'First name',exact:true}).count(),0);
  if(role==='player'){
    await page.getByRole('button',{name:'Basketball career',exact:true}).click();
    const freeAgent=page.getByRole('switch',{name:'Free agent',exact:true});
    await freeAgent.click();
    assert.equal(await freeAgent.isChecked(),true);
    await page.getByRole('button',{name:'Choose from team directory',exact:true}).click();
    await page.getByRole('textbox',{name:'Search current team',exact:true}).fill('Tigers');
    await page.getByRole('button',{name:/Fixture Tigers Women/}).click();
    const team=page.getByRole('textbox',{name:'Current team',exact:true});
    assert.equal(await team.inputValue(),'Fixture Tigers Women');
    assert.equal(await freeAgent.isChecked(),false);
    assert.equal(writes.length,0,'Selecting a directory label only changes the signed-owner draft');
    await team.fill('Fixture club not in directory');assert.equal(await team.inputValue(),'Fixture club not in directory');
    await page.getByRole('button',{name:'Position',exact:true}).click();
    await page.getByRole('radio',{name:'Shooting guard (SG)',exact:true}).click();
    await freeAgent.click();assert.equal(await freeAgent.isChecked(),true);assert.equal(await team.count(),0);
    await page.getByRole('button',{name:'Choose from team directory',exact:true}).click();
    await page.getByRole('textbox',{name:'Search current team',exact:true}).fill('Tigers');
    await page.getByRole('button',{name:/Fixture Tigers Women/}).click();
    assert.equal(await freeAgent.isChecked(),false);
  }
  if(role==='coach'){await page.getByRole('button',{name:'Coaching career',exact:true}).click();await page.getByRole('textbox',{name:'Coaching experience',exact:true}).fill('Fixture coach experience');assert.equal(await page.getByRole('button',{name:'Position',exact:true}).count(),0);}
  if(role==='fan'){await page.getByText('Your account uses a private profile.',{exact:true}).waitFor();assert.equal(await page.getByRole('radio',{name:'Public profile',exact:true}).count(),0);}
  const bio=page.getByRole('textbox',{name:'Bio',exact:true});await bio.fill('Fixture retained biography');assert.equal(await bio.inputValue(),'Fixture retained biography');await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Profile details: Profile save could not be confirmed. Your draft is unchanged.',{exact:true}).waitFor();assert.equal(await bio.inputValue(),'Fixture retained biography');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Changes saved.',{exact:true}).waitFor();assert.equal(profile.bio,'Fixture retained biography');
  if(role==='player'){assert.equal(profile.current_team,'Fixture Tigers Women');assert.equal(profile.free_agent,false);assert.equal(profile.position,'SG');}
  if(role==='fan')assert.equal('profile_visibility' in writes.at(-1),false);
  if(role==='coach')assert.equal(profile.experience_summary,'Fixture coach experience');
  await page.getByRole('button',{name:'Edit member cover and style',exact:true}).click();await page.getByRole('radio',{name:'Rose cover',exact:true}).click();await page.getByRole('radio',{name:'Compact · more on screen',exact:true}).click();await page.getByRole('textbox',{name:'Website URL',exact:true}).fill('https://example.test/');await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Changes saved.',{exact:true}).waitFor();assert.equal(user.user_metadata.hoopcheck_profile_cover,'rose');assert.equal(user.user_metadata.hoopcheck_profile_layout,'compact');assert.equal(user.user_metadata.hoopcheck_social_links.website,'https://example.test/');
  await bio.fill('Fixture draft after navigation');assert.equal(await page.getByTestId('orange-dock-profile').count(),0);await page.getByRole('button',{name:'Back',exact:true}).click();await page.getByRole('button',{name:'Leave & keep draft',exact:true}).click();await page.getByRole('button',{name:'Community',exact:true}).waitFor();await page.getByRole('button',{name:'Saved & following',exact:true}).waitFor();await page.getByRole('button',{name:'Edit profile',exact:true}).click();await bio.waitFor();assert.equal(await bio.inputValue(),'Fixture draft after navigation');
  await page.getByRole('button',{name:'Discard draft and reload',exact:true}).click();await page.waitForFunction(()=>document.querySelector('textarea[aria-label="Bio"]')?.value==='Fixture retained biography');
  await require("./compact-layout.cjs").capture(page, {path:`${captures}/profile-editor-${role}-${theme}.png`,fullPage:true});if(role==='player'){
    await page.goto(`${base}/account`);
    await page.getByText('Fixture retained biography',{exact:true}).waitFor();
    await page.getByTestId('account-member-card').getByLabel('Verified player',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Manage membership',exact:true}).count(),0);
    await require("./compact-layout.cjs").capture(page,{path:`${captures}/account-profile-${theme}.png`});
    await page.getByTestId('account-open-settings').click();
    await page.getByRole('button',{name:'Manage membership',exact:true}).waitFor();
    await page.getByRole('button',{name:'Privacy Request Center',exact:true}).waitFor();
    await page.getByRole('button',{name:'Sign out of this device',exact:true}).waitFor();
    await require("./compact-layout.cjs").capture(page,{path:`${captures}/settings-${theme}.png`});
    await page.getByRole('button',{name:'See membership benefits',exact:true}).click();
    await page.getByRole('heading',{name:'Your membership access',exact:true}).waitFor();
  }
  assert.deepEqual(errors,[]);console.log(`PASS ${theme} ${role}: own profile/locked identity/role fields/failure draft/save/cover/navigation/reload`);
 }catch(error){console.log(await page.locator('body').innerText());console.log(errors);throw error;}finally{await context.close();}
}
(async()=>{fs.mkdirSync(captures,{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});try{for(const theme of ['light','dark'])await verify(browser,theme);await verify(browser,'light','fan');await verify(browser,'dark','coach');}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
