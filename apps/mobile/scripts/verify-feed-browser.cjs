/* eslint-disable @typescript-eslint/no-require-imports -- Isolated browser fixture; no real account or backend. */
const {fulfillUnreadCount}=require("./notification-count-fixture.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.NATIVE_TEST_URL || 'http://127.0.0.1:8092';
if (!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Local fixture only');
const uid='11111111-1111-4111-8111-111111111111';
const id=n=>`22222222-2222-4222-8222-${String(n).padStart(12,'0')}`;
const user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.test',user_metadata:{}};
const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})).toString('base64url')+'.fixture';
const videoPath=process.env.FIXTURE_VIDEO || require('node:path').join(__dirname,'fixtures/orange.webm');
let png;
async function fixture(browser,theme,allowed=true,state='normal'){
  const startedInError=state==='error';
  const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:theme});
  let releaseComment,releaseCheck;
  const heldComment=new Promise(resolve=>{releaseComment=resolve;});
  const heldCheck=new Promise(resolve=>{releaseCheck=resolve;});
  const calls=[],errors=[];let mediaFailed=false,followingFailed=false;let denied=false,checked=false,saved=false,vote=null,read=false;const blocked=new Set();
  const posts=[
    {id:id(1),body:'Fixture community discussion #Courtside',image_url:'protected/photo.png',post_kind:'discussion'},
    {id:id(2),body:'Fixture poll',post_kind:'poll',poll_options:['Home team','Away team']},
    {id:id(3),author_id:id(5),body:'Fixture reel',post_kind:'discussion',video_url:'protected/video.webm'},
  ].map((p,i)=>({author_id:uid,created_at:`2026-11-18T10:00:0${i}Z`,expires_at:null,profiles:{display_name:'Fixture Member',account_type:'player'},...p}));
  const comments=[{id:id(8),post_id:id(1),author_id:uid,body:'Original fixture comment',parent_id:null,created_at:'2026-11-18T11:00:00Z',profiles:{display_name:'Fixture Member'}}];
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin===new URL(base).origin)return route.continue();
    const method=request.method();
    const body=request.postData()||'';
    calls.push({host:url.hostname,path:url.pathname,method,body,query:url.search});
    const json=(data,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},contentType:'application/json',body:JSON.stringify(data)});
    if(method==='OPTIONS')return json({});
    if(url.origin==='https://api.test'&&url.pathname==='/api/network/creator-studio'){
     assert.equal(request.method(),'GET');
     assert.equal(url.search,'');
     assert.equal(request.headers().authorization,'Bearer '+token);
     return json({profile:{id:uid,account_type:'player',moderation_status:'normal'},creator:null});
    }
    if(url.hostname==='api.test'){
      assert.ok(request.headers().authorization?.startsWith('Bearer '),'API must receive bearer');
      if(url.pathname==='/api/mobile/bootstrap')return json({user:{id:uid,displayName:'Fixture Member',accountType:'player'},entitlements:{tier:allowed?'pro':'free',hasPaidMembership:allowed,canReadHoopFeed:allowed,canWriteHoopFeed:allowed,canUseLiveGameHub:allowed,canUseLiveGameChat:allowed,canSwitchBasketballSide:allowed,canUseFanGroups:allowed}});
      if(url.pathname==='/api/hoopfeed/media'&&body.includes('photo.png')&&!mediaFailed){mediaFailed=true;return json({error:'Synthetic media failure'},503);}
      if(url.pathname==='/api/hoopfeed/media')return json({url:`https://fixture.supabase.co/storage/v1/object/sign/feed/${body.includes('video.webm')?'video.webm':'photo.png'}?token=synthetic`,expires_in:60});
      if(url.pathname==='/api/hoopfeed/moderate'){
        const fields=Object.fromEntries([...body.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n/g)].map(m=>[m[1],m[2]]));
        if(fields.kind==='bookmark'){saved=fields.saved==='true';return json({allowed:true});}
        if(fields.kind==='vote'){vote=Number(fields.option_index);return json({allowed:true});}
        if(fields.kind==='comment'){
          await heldComment;
          const comment={id:id(9),post_id:fields.post_id,author_id:uid,body:fields.text,parent_id:fields.parent_id||null,created_at:'2026-11-18T12:00:00Z'};
          assert.equal(comment.parent_id,id(8));comments.push(comment);return json({allowed:true,comment});
        }
        if(!denied){denied=true;return json({allowed:false,message:'Fixture moderation declined; draft retained.'},400);}
        assert.equal(fields.text,'Fixture draft stays');return json({allowed:true});
      }
    }
    if(url.hostname==='fixture.supabase.co'){
      if(url.pathname==='/auth/v1/user')return json(user);
      if(url.pathname.startsWith('/storage/v1/object/sign/'))return route.fulfill({status:200,contentType:url.pathname.endsWith('.webm')?'video/webm':'image/png',headers:{'access-control-allow-origin':'*'},body:url.pathname.endsWith('.webm')?fs.readFileSync(videoPath):png});
      const table=url.pathname.split('/').pop();
      if(url.pathname==='/rest/v1/rpc/get_own_profile'){
        assert.equal(method,'POST');assert.deepEqual(JSON.parse(body||'{}'),{});
        assert.equal(request.headers().authorization,`Bearer ${token}`);
        return json({id:uid,username:'fixture',display_name:'Fixture Member',account_type:'player',preferred_language:'en',profile_visibility:'public',avatar_url:null,avatar_moderation_status:null});
      }
      if(table==='get_own_review_count'){
        assert.equal(method,'POST');assert.deepEqual(JSON.parse(body),{p_expected_owner:uid});
        assert.equal(request.headers().authorization,`Bearer ${token}`);return json({owner_id:uid,count:3});
      }
      if(table==='get_follow_count'){
        assert.equal(method,'POST');assert.deepEqual(JSON.parse(body),{p_target_type:'player',p_target_id:uid});assert.equal(request.headers().authorization,`Bearer ${token}`);return json(3);
      }
      if(method==='HEAD'&&table==='feed_posts'){
        assert.ok(allowed,'Denied fixture must not query protected activity counts');
        assert.equal(url.searchParams.get('select'),'id');
        assert.equal(url.searchParams.get('author_id'),`eq.${uid}`,'Account counts must stay owner-scoped');
        assert.ok((request.headers().prefer||'').includes('count=exact'));
        if(table==='feed_posts')assert.equal(url.searchParams.get('status'),'eq.approved');
        return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'*/0'}});
      }
      if(table==='follow_relationships'){
        assert.ok(allowed,'Denied viewers cannot read the follow graph');
        assert.equal(url.searchParams.get('follower_id'),`eq.${uid}`);
        assert.equal(url.searchParams.get('target_type'),'in.(player,fan)');
        assert.equal(request.headers().authorization,`Bearer ${token}`);
        if(!followingFailed){followingFailed=true;return json({message:'Following failed in fixture'},400);}
        return json([{follower_id:uid,target_type:'player',target_id:id(5)}]);
      }
      if(table==='feed_posts'){
        assert.ok(allowed,'Denied viewer must never query protected posts');
        if(state==='error'){state='empty';return json({message:'Feed provider unavailable in test'},400);}
        const authors=url.searchParams.get('author_id');
        if(authors?.startsWith('in.')){
          assert.equal(authors,`in.(${uid},${id(5)})`);
          assert.equal(url.searchParams.get('post_kind'),'neq.story');
          return json(posts.filter(post=>post.author_id===uid||post.author_id===id(5)));
        }
        const postId=url.searchParams.get('id');
        if(postId?.startsWith('eq.')) return json(state==='empty'?[]:posts.filter(p=>p.id===postId.slice(3)));
        return json(state==='empty'?[]:url.searchParams.has('video_url')?posts.filter(p=>p.video_url):posts);
      }
      if(table==='feed_post_archives')return json([]);
      if(table==='user_blocks'){
        assert.ok(allowed,'Denied viewer cannot access account blocks');
        if(method==='POST'){assert.ok(!String(request.headers().prefer||'').includes('resolution=merge-duplicates'),'Reel blocking must use INSERT, not UPDATE-requiring upsert');const record=JSON.parse(body);assert.equal(record.blocker_id,uid);assert.equal(record.blocked_id,id(5));blocked.add(record.blocked_id);return json({},201);}
        assert.equal(url.searchParams.get('blocker_id'),`eq.${uid}`,'Only owner block list can be read');
        return json([...blocked].map(blocked_id=>({blocked_id})));
      }
      if(table==='feed_post_bookmarks')return json(saved?[{post_id:id(1)}]:[]);
      if(table==='fan_live_games'){
        // Optional HomeCourt live score rail: no scheduled games in the
        // synthetic fixture, without changing LIVE/final authority.
        assert.equal(method,'GET');
        return json([]);
      }
      if(table==='get_public_follow_list'){
        // Read-only public follow rail is optional. No synthetic accounts are
        // following in this fixture, and no private relation rows are exposed.
        assert.equal(method,'POST');
        assert.deepEqual(JSON.parse(body),{p_mode:'following',p_target_type:null,p_target_id:null,p_user_id:uid});
        return json([]);
      }
      if(table==='search_directory_overview'){
        // CF-8 SM-03: the Search screen reads the country-filter overview
        // on focus. No synthetic countries in this fixture.
        assert.equal(method,'POST');
        return json({countries:[]});
      }
      if(table==='get_hoopfeed_check_totals')return json(JSON.parse(body).post_ids.map(post_id=>({post_id,checks_count:checked?1:0,checked_by_me:checked})));
      if(table==='feed_post_checks'){await heldCheck;checked=method==='POST';return route.fulfill({status:204});}
      if(table==='get_hoopfeed_poll_totals')return json([0,1].map(option_index=>({option_index,votes_count:vote===option_index?1:0,voted_by_me:vote===option_index})));
      if(table==='feed_post_comments')return json(comments);
      if(table==='notifications'){
        if(method==="HEAD")return fulfillUnreadCount(route,{uid,token,count:read?0:1});
        assert.equal(request.headers().authorization,"Bearer "+token);
        assert.equal(url.searchParams.get('user_id'),`eq.${uid}`);
        if(method==='PATCH'){assert.equal(url.searchParams.get('read_at'),'is.null');read=true;return json([{id:id(7)}]);}
        return json([{id:id(7),target_type:'team',target_id:id(6),notification_type:'review',title:'Fixture team review',body:'A team you follow has a new review.',read_at:read?'2026-11-18T12:00:00Z':null,created_at:'2026-11-18T11:00:00Z'}]);
      }
      if(table==='profiles')return json([{id:uid,username:'fixture',display_name:'Fixture Member'}]);
    }
    throw new Error(`Unexpected external request: ${url.origin}${url.pathname}`);
  });
  await context.addInitScript(({token,user})=>{
    Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.__sharedFeed=data;}});
    localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600,user}));
    localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({haptics:false,appLock:false,onboardingDone:true}));
  },{token,user});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  async function verifyReelsHold(testId,since){
    const hold=page.getByTestId(testId);
    if(testId==="hoopreels-rollout-hold"){
      await hold.getByText("Playback is paused. Open Creator Studio to check upload access or manage your Reels.",{exact:true}).waitFor();
      await hold.getByRole("button",{name:"Open Creator Studio",exact:true}).waitFor();
    }else await hold.getByText("HoopReels playback isn’t available in this build yet.",{exact:true}).waitFor();
    assert.equal(await page.getByTestId("hoopreels-curated-viewer").count(),0,"Direct Reel route must fail closed");
    assert.ok(!calls.slice(since).some(c=>c.path.endsWith('/hoopreels/catalog')||
      c.path.endsWith('/api/hoopfeed/media')||c.path.startsWith('/storage/v1/object/sign/')||
      /^(?:stream|image)\.mux\.com$/.test(c.host)||
      c.path.endsWith('/feed_posts')&&new URLSearchParams(c.query).has('video_url')),
      "A visible Reel hold must not fetch the catalog or signed media");
    return hold;
  }
  try{
    await page.goto(`${base}/feed`);
    if(!allowed){await page.getByText('An active HoopCheck membership is required to use HoopFeed.',{exact:true}).waitFor();assert.ok(!calls.some(c=>c.path.endsWith('/feed_posts')||c.path.endsWith('/user_blocks')));return;}
    if(state!=='normal'){
      if(startedInError) await page.getByTestId('feed-state-error').getByRole('button',{name:'Try again'}).click();
      await page.getByTestId('feed-state-empty').waitFor();
      assert.ok(!calls.some(c=>c.path.endsWith('/get_hoopfeed_check_totals')),'Empty feed must not request Check totals');
      await page.screenshot({path:`/tmp/hoopcheck-native-ui/feed-empty-${theme}.png`});
      await page.getByRole('button',{name:'Explore posts',exact:true}).click();
      await page.getByTestId('hoopfeed-explore').waitFor();
      await page.getByTestId("feed-tab-reels").waitFor();
      const beforeTab=calls.length;
      await page.getByTestId("feed-tab-reels").click();
      await verifyReelsHold("hoopreels-provider-hold",beforeTab);
      const beforeDirect=calls.length;
      await page.goto(`${base}/reels`);
      await verifyReelsHold("hoopreels-rollout-hold",beforeDirect);
      assert.equal(new URL(page.url()).pathname,"/reels");
      console.log(`PASS ${theme}: empty/error recovery, authorized Explore and visible, network-quiet Reel hold`);return;
    }
    await page.getByText('Fixture community discussion',{exact:false}).first().waitFor();
    const mediaFallback=page.getByRole('button',{name:'Media unavailable. Tap to retry.',exact:true});
    const layoutCard=page.getByTestId(`feed-post-${id(1)}`);
    await mediaFallback.waitFor();
    const mediaBefore=await layoutCard.boundingBox();
    await mediaFallback.click();
    await page.getByRole('img',{name:'HoopFeed photo',exact:true}).waitFor();
    await page.waitForFunction(()=>{const image=document.querySelector('img[alt="HoopFeed photo"]');return image&&image.complete&&image.naturalWidth===640;});
    const photoBox=await page.getByRole('img',{name:'HoopFeed photo',exact:true}).boundingBox();assert.ok(photoBox.width>250&&photoBox.height>120,'Photo has visible dimensions');
    assert.ok(Math.abs((await layoutCard.boundingBox()).height-mediaBefore.height)<=1,'Decoded photo does not change its row height');
    await layoutCard.getByTestId('feed-open-photo').click();
    const fullPhoto=page.getByTestId('feed-fullscreen-photo');
    await fullPhoto.getByRole('img',{name:'HoopFeed full-screen photo',exact:true}).waitFor();
    await fullPhoto.getByRole('button',{name:'Close photo',exact:true}).click();
    await fullPhoto.waitFor({state:'hidden'});
    assert.ok(await page.getByRole('heading',{name:/^HoopFeed$/i}).count()<=1,'No duplicate headings');
    const masthead=page.getByTestId("orange-identity-header");
    await masthead.getByTestId("orange-header-home").waitFor();
    assert.equal(await masthead.getByTestId("orange-header-alerts").count(),1);
    assert.equal(await page.getByTestId("orange-dock-messages").count(),1);
    assert.equal(await page.getByTestId("orange-dock-reels").count(),0);
    for(const id of ["all","following","explore","saved","reels"])assert.equal(await page.getByTestId("feed-tab-"+id).count(),1);
    await page.screenshot({path:`/tmp/hoopcheck-native-ui/orange-glass-feed-${theme}.png`,animations:"disabled"});
    await page.screenshot({path:`/tmp/hoopcheck-native-ui/feed-posts-${theme}.png`,fullPage:true});
    await page.getByTestId('feed-tab-following').click();
    const followingError=page.getByTestId('feed-state-error');
    await followingError.waitFor();
    assert.equal(await page.getByTestId(`feed-post-${id(1)}`).count(),0,'Failed Following never displays All posts');
    await followingError.getByRole('button',{name:'Try again',exact:true}).click();
    await page.getByTestId(`feed-post-${id(3)}`).waitFor();
    await page.getByTestId('feed-tab-all').click();
    await page.getByRole('link',{name:'Explore #Courtside',exact:true}).first().click();
    await page.getByRole('textbox',{name:'Search authorized HoopFeed posts or creators'}).waitFor();
    assert.equal(await page.getByRole('textbox',{name:'Search authorized HoopFeed posts or creators'}).inputValue(),'#Courtside');
    await page.getByTestId('feed-tab-all').click();
    await page.getByRole('button',{name:'Create HoopFeed post',exact:true}).click();
    const composer=page.getByRole('textbox',{name:'Write a HoopFeed post'});
    await composer.fill('Fixture draft stays');await page.getByRole('button',{name:'Post',exact:true}).click();
    await page.getByText('Fixture moderation declined; draft retained.',{exact:true}).waitFor();assert.equal(await composer.inputValue(),'Fixture draft stays');
    await page.getByRole('button',{name:'Post',exact:true}).click();await page.getByText('Published after safety checks.',{exact:true}).waitFor();await composer.waitFor({state:'hidden'});await page.getByRole('button',{name:'Create HoopFeed post',exact:true}).click();await composer.waitFor();assert.equal(await composer.inputValue(),'');await page.getByRole('button',{name:'Close composer',exact:true}).click();await composer.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Comments',exact:true}).first().click();
    const inlineThread=page.getByTestId('feed-inline-comments');
    await inlineThread.getByText('Original fixture comment',{exact:true}).waitFor();
    assert.equal(await page.getByTestId('feed-comment-thread').count(),0,'Inline comments must not mount the protected editor');
    await inlineThread.getByTestId('feed-inline-comments-open').click();
    await page.getByTestId('feed-comment-thread').getByRole('button',{name:'Reply to Fixture Member',exact:true}).first().click();
    await page.getByRole('textbox',{name:'Add a comment',exact:true}).fill('Fixture reply');await page.getByRole('button',{name:'Comment',exact:true}).click();
    await page.getByText('Fixture reply',{exact:true}).waitFor();
    assert.equal(comments.length,1,'Only the sender sees an unconfirmed reply');
    releaseComment();
    await page.getByRole('button',{name:'Comment',exact:true}).waitFor();
    assert.equal(comments.length,2,'Moderation confirmation replaces the pending preview');
    const commentThread=page.getByTestId('feed-comment-thread');
    await commentThread.getByText('Checking safety…',{exact:true}).waitFor({state:'hidden'});
    await page.getByRole('heading',{name:'Comments',exact:true}).locator('..').getByRole('button',{name:'Close',exact:true}).click();
    await commentThread.waitFor({state:'hidden'});
    assert.deepEqual(errors,[],'Closing the comments sheet must not crash the timeline');
    await page.getByTestId('feed-tab-all').waitFor({state:'visible'});
    await page.getByRole('button',{name:'Check post, 0 Checks',exact:true}).first().click();const optimisticCheck=page.getByRole('button',{name:'Remove Check, 1 Checks',exact:true}).first();await optimisticCheck.waitFor();assert.equal(checked,false,'Check must render before the server response');assert.ok(await optimisticCheck.isDisabled());releaseCheck();await page.waitForFunction(()=>document.querySelector('[aria-label="Remove Check, 1 Checks"]')?.getAttribute('aria-disabled')!=='true');
    await page.getByRole('button',{name:'Save post',exact:true}).first().click();await page.getByRole('button',{name:'Remove saved post',exact:true}).first().waitFor();if(!saved)throw Error('Bookmark write was not confirmed by fixture');
    await page.getByRole('button',{name:'Share',exact:true}).first().click();
    await page.getByRole('heading',{name:'Share post',exact:true}).waitFor();
    await page.getByRole('button',{name:'Repost to HoopFeed',exact:true}).waitFor();
    await page.getByRole('textbox',{name:'Add a quote (optional)',exact:true}).fill('Fixture quote');
    await page.getByRole('button',{name:'Publish quote',exact:true}).waitFor();
    await page.screenshot({path:`/tmp/hoopcheck-native-ui/quote-${theme}.png`});
    await page.getByRole('button',{name:'Share link',exact:true}).click();
    assert.ok((await page.evaluate(()=>window.__sharedFeed))?.text?.includes('hoopcheck.online/feed#post-'),'Share uses canonical post link');
    assert.ok((await page.evaluate(()=>window.__sharedFeed))?.text?.includes('Shared via HoopFeed™ · HoopCheck'),'Share preserves HoopCheck attribution');
    await page.getByRole('heading',{name:'Share post',exact:true}).locator('..').getByRole('button',{name:'Close share panel',exact:true}).click();
    // The tall first post can leave the poll outside FlashList's render window.
    // Exercise the actual exact-post route before verifying the vote.
    await page.goto(`${base}/feed?post=${id(2)}&focus=1`);
    const poll=page.getByTestId(`feed-post-${id(2)}`);
    const option=poll.getByRole('button',{name:'Home team · 0',exact:true});
    await option.click();
    await poll.getByRole('button',{name:'Home team · 1 ✓',exact:true}).waitFor();
    assert.equal(await page.getByTestId(`feed-post-${id(1)}`).count(),0,'Focused post shows only the requested poll');
    assert.ok(calls.some(c=>c.path.endsWith('/feed_posts')&&new URLSearchParams(c.query).get('id')===`eq.${id(2)}`),'Focused post uses an exact protected read');
    const beforeDirect=calls.length;
    await page.goto(`${base}/reels?post=${id(2)}`);
    const directHold=await verifyReelsHold("hoopreels-rollout-hold",beforeDirect);
    assert.equal(new URL(page.url()).pathname,"/reels","Disabled watch entry keeps the requested destination visible");
    await directHold.getByRole('button',{name:'Open HoopFeed',exact:true}).click();
    await page.waitForURL(url=>url.pathname==="/feed");
    await page.getByTestId('feed-tab-reels').waitFor();
    // Let normal Feed fixture media settle before checking only the hold lane.
    await page.getByText('Fixture community discussion',{exact:false}).first().waitFor();
    const beforeTab=calls.length;
    await page.getByTestId('feed-tab-reels').click();
    const tabHold=await verifyReelsHold("hoopreels-provider-hold",beforeTab);
    await tabHold.getByRole('button',{name:'Open HoopFeed',exact:true}).click();
    assert.ok(!calls.some(c=>c.path.endsWith('/feed_posts')&&new URLSearchParams(c.query).has('video_url')),'No legacy Reel catalog requests');
    const bell=page.getByTestId('orange-header-alerts').filter({visible:true});
    await bell.getByTestId('header-unread-alert-count').getByText('1',{exact:true}).waitFor();
    await bell.click();await page.getByText('Fixture team review',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Mark all as read',exact:true}).click();await page.getByRole('button',{name:'Unread',exact:true}).click();await page.getByText('No alerts in this category',{exact:true}).waitFor();
    await page.getByTestId('orange-dock-profile').click();await page.getByTestId('account-open-settings').click();await page.getByRole('button',{name:'Manage membership',exact:true}).waitFor();
    await page.getByTestId('orange-dock-explore').click();await page.getByRole('heading',{name:'Browse categories',exact:true}).waitFor();
    await page.getByRole('button',{name:'Home',exact:true}).and(page.getByTestId('orange-header-home')).click();await page.getByRole('heading',{name:'Quick access',exact:true}).waitFor();
    const homeBell=page.getByTestId('tip-off-clear-header').getByTestId('orange-header-alerts');
    await homeBell.waitFor();
    await homeBell.getByTestId('header-unread-alert-count').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);await page.screenshot({path:`/tmp/hoopcheck-native-ui/feed-${theme}.png`,fullPage:true});
    console.log(`PASS ${theme}: native feed moderation/draft/reply/check/save/poll/Reels provider hold/alerts/account/search/home`);
  }catch(error){console.log('Fixture failure URL:',page.url());console.log('Browser runtime errors:',errors);console.log(await page.locator('body').innerText());throw error;}finally{releaseComment();releaseCheck();await context.close();}
}
(async()=>{png=await require('sharp')({create:{width:640,height:360,channels:3,background:'#FF5A1F'}}).png().toBuffer();fs.mkdirSync('/tmp/hoopcheck-native-ui',{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});try{for(const theme of ['light','dark'])await fixture(browser,theme,true,process.env.FEED_EMPTY_ONLY==='1'?'error':'normal');await fixture(browser,'light',false);console.log('PASS denied membership: protected feed queries never started');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
