/* eslint-disable @typescript-eslint/no-require-imports -- Isolated native-web design evidence, not acceptance. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const base = new URL(process.env.NATIVE_TEST_URL || 'http://127.0.0.1:8092');
if (!['127.0.0.1','localhost'].includes(base.hostname)) throw Error('Local fixture only');
const root = path.resolve(__dirname, '../app');
const output = process.env.DESIGN_SCREENSHOTS || '/tmp/hoopcheck-route-audit';
const ids = {player:'11111111-1111-4111-8111-111111111111',team:'22222222-2222-4222-8222-222222222222',league:'33333333-3333-4333-8333-333333333333',coach:'44444444-4444-4444-8444-444444444444'};
const peerId='55555555-5555-4555-8555-555555555555', threadId='66666666-6666-4666-8666-666666666666';
const syntheticDate='2026-11-20T17:00:00Z';
const richerSocial=process.env.DESIGN_RICH_SOCIAL==='true';
const shotPost='77777777-7777-4777-8777-777777777777';
const shotAlert='88888888-8888-4888-8888-888888888888';
const expectReelsOff=process.env.DESIGN_EXPECT_REELS_DISABLED==='true';
function walk(dir) { return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]); }
function routeFor(file) {
 const rel=path.relative(root,file).split(path.sep).join('/').replace(/\.(tsx|jsx|ts|js)$/,'');
 if(rel==='+not-found')return '/__phase16_missing_route__';
 const segments=rel.split('/').filter(s=>s!=='index'&&!/^\(.+\)$/.test(s));
 const id=rel.startsWith('players/')?ids.player:rel.startsWith('coaches/')?ids.coach:rel.includes('leagues/')?ids.league:ids.team;
 return '/'+segments.map(s=>s==='[id]'?id:s==='[teamId]'?ids.team:s==='[slug]'?'fixture-community':s).join('/');
}
const sources=walk(root).filter(f=>/\.(tsx|jsx|ts|js)$/.test(f)&&!['+native-intent','_layout','+html'].includes(path.basename(f).replace(/\.(tsx|jsx|ts|js)$/,''))).sort();
const inventory=sources.map(file=>({source:path.relative(root,file).split(path.sep).join('/'),route:routeFor(file)}));
if(!inventory.length||inventory.some(e=>/[\[\]]/.test(e.route)))throw Error('Unresolved route inventory; add a fixture parameter explicitly');
const requested=(process.env.DESIGN_ROUTES||'').split(',').map(item=>item.trim()).filter(Boolean);
const entries=requested.length?inventory.filter(entry=>requested.includes(entry.route)||requested.includes(entry.source)):inventory;
if(requested.some(key=>!entries.some(entry=>entry.route===key||entry.source===key)))throw Error('Unknown DESIGN_ROUTES entry');
const locales=new Set('en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk'.split(' '));
const variants=(process.env.DESIGN_VARIANTS||'light:320x844:en,dark:320x844:en,midnight:390x844:en').split(',').map(item=>{
 const match=item.trim().match(/^(light|dark|midnight):(\d{3,4})x(\d{3,4}):([a-z]{2})$/);
 if(!match||!locales.has(match[4]))throw Error('Unknown design fixture theme, viewport or language: '+item);
 const [,theme,w,h,language]=match;
 const width=Number(w),height=Number(h);
 if(width<280||width>1920||height<280||height>1600)throw Error('Fixture viewport out of range: '+item);
 return {theme,width,height,language};
});
if(new Set(variants.map(v=>JSON.stringify(v))).size!==variants.length)throw Error('Duplicate design fixture variant');
const anonymous=new Set(['/','/sign-in','/sign-up','/forgot-password','/reset-password','/auth/callback','/choose-username','/legal','/about','/link-unavailable','/__phase16_missing_route__']);
function roleFor(route){if(route.startsWith('/team-hub/groups')||route==='/fan-feed')return 'fan';if(route==='/account/agent-studio'||route==='/account/agents-hq')return 'agent';return 'player';}
const rows={
 profiles:[{id:ids.player,display_name:'Olympia Player With a Long Name',username:'olympia',account_type:'player',country:'France',years_pro:5,player_verified:true}],
 teams:[{id:ids.team,name:'Olympia Basketball Club',country:'France',city:'Paris',league_id:ids.league,league_name:'Olympia League'}],
 womens_teams:[{id:ids.team,name:'Olympia Women Basketball Club',country:'France',city:'Paris',league_id:ids.league,league_name:'Olympia Women League'}],
 leagues:[{id:ids.league,name:'Olympia League',country:'France',level:'Professional',season:'2026–27'}],
 womens_leagues:[{id:ids.league,name:'Olympia Women League',country:'France',level:'Professional'}],
 coaches:[{id:ids.coach,name:'Olympia Coach',country:'France'}],
};
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const report=[];
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
  for(const variant of variants){
   for(const entry of entries){
    const role=roleFor(entry.route), guest=anonymous.has(entry.route), exp=Math.floor(Date.now()/1000)+3600;
    const feedFixture=richerSocial&&entry.route==='/feed';
    const alertsFixture=richerSocial&&entry.route==='/notifications';
    const user={id:ids.player,aud:'authenticated',role:'authenticated',email:'fixture@example.test',user_metadata:{account_type:role}};
    const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,aud:'authenticated',exp,role:'authenticated'})).toString('base64url')+'.fixture';
    const context=await browser.newContext({viewport:{width:variant.width,height:variant.height},colorScheme:variant.theme==='light'?'light':'dark',serviceWorkers:'block'});
    const faults=[],unhandled=[],readReceipts=[];
    const record={...entry,...variant,role:guest?'guest':role,status:'NOT_ACCEPTED',faults,unhandled,readReceipts};
    const name=entry.source.replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]/g,'-')+'-'+variant.theme+'-'+variant.width+'x'+variant.height+'-'+variant.language+'.png';
    try {
     await context.routeWebSocket('**/*',socket=>socket.close());
     await context.route('**/*',async request=>{
      const url=new URL(request.request().url());
      if(url.origin===base.origin)return request.continue();
      const method=request.request().method();
      const json=(body,status=200,headers={})=>request.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*',...headers},body:JSON.stringify(body)});
      const authorized=!guest&&request.request().headers().authorization==='Bearer '+token;
      const receipt=(value)=>{readReceipts.push(method+' '+url.pathname);return json(value);};
      if(method==='OPTIONS'&&['api.test','fixture.supabase.co'].includes(url.hostname))return json({});
      if(url.hostname==='api.test'&&url.pathname==='/api/mobile/bootstrap'&&method==='GET'&&authorized)return json({user:{id:user.id,displayName:'Olympia Fixture',accountType:role},entitlements:{tier:feedFixture?'pro':'free',hasPaidMembership:feedFixture,canReadHoopFeed:feedFixture,canWriteHoopFeed:feedFixture,canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:role==='fan'}});
      if(url.hostname==='fixture.supabase.co'&&url.pathname==='/auth/v1/user'&&method==='GET'&&authorized)return json(user);
      if(url.hostname==='api.test'&&entry.route==='/account/network'&&method==='GET'&&!url.search&&!request.request().headers().authorization){
       if(url.pathname==='/api/network/agents')return receipt({people:[{id:peerId,account_type:'agent',display_name:'Olivia Court Agency',country:'France',agency_name:'Olympia Basketball',experience_summary:'International player representation',identity_checked:false,professionally_reviewed:false}]});
       if(url.pathname==='/api/network/creators')return receipt({creators:[]});
      }
      if(url.hostname==='api.test'&&authorized&&method==='GET'){
       if(url.pathname==='/api/verification/identity'&&entry.route==='/account/verification'&&!url.search)return receipt({status:'not_started',verified:false});
       if(url.pathname==='/api/membership'&&entry.route==='/membership'&&!url.search)return receipt({owner:user.id,subscription:null});
       if(url.pathname==='/api/review-access'&&url.searchParams.size===2){
        if([`/coaches/${ids.coach}`,`/coaches/${ids.coach}/review`].includes(entry.route)&&url.searchParams.get('entityType')==='coach'&&url.searchParams.get('entityId')===ids.coach)return receipt({canReadFull:false,canWrite:false,reviews:[]});
        if(entry.route==='/womens/'+ids.team&&url.searchParams.get('entityType')==='womens-team'&&url.searchParams.get('entityId')===ids.team)return receipt({canReadFull:false,canWrite:false,reviews:[]});
       }
       if(url.pathname==='/api/game-predictions'&&entry.route==='/leagues/'+ids.league&&url.search==='?mode=games')return receipt({games:[]});
       if(url.pathname==='/api/watchlist')return receipt({entries:[]});
       if(url.pathname==='/api/network/agent-studio'&&entry.route==='/account/agent-studio'&&role==='agent')return receipt({profile:{account_type:'agent',moderation_status:'approved',identity_checked:false},showcase:null});
       if(url.pathname==='/api/network/creator-studio'&&!url.search&&['/account','/account/creator-studio'].includes(entry.route))return receipt({profile:{id:user.id,account_type:role,moderation_status:'normal'},creator:null});
      }
      if(url.hostname==='fixture.supabase.co'&&authorized){
       const rpc=url.pathname.startsWith('/rest/v1/rpc/')?url.pathname.split('/').pop():null;
       if(rpc&&method==='POST'){
        const args=request.request().postDataJSON()||{};
        if(feedFixture&&rpc==='get_hoopfeed_check_totals'&&Array.isArray(args.post_ids)&&args.post_ids.length===1&&args.post_ids[0]===shotPost)
         return receipt([{post_id:shotPost,checks_count:8,checked_by_me:false}]);
        if(rpc==='get_own_profile'&&Object.keys(args).length===0)return receipt({id:user.id,account_type:role,preferred_language:variant.language,first_name:'Olympia',last_name:'Fixture',username:'olympia',display_name:'Olympia Fixture',years_pro:5,bio:'Synthetic profile',hometown:'Town',nationality:'US',position:'PG',height:'193 cm',current_country:'France',current_team:'Olympia Basketball Club',free_agent:false,current_country_public:false,profile_visibility:'players_only'});
        if(rpc==='get_public_follow_list'&&args.p_user_id===user.id&&['following','followers'].includes(args.p_mode))return receipt([]);
        if(rpc==='get_own_review_count'&&role==='player'&&args.p_expected_owner===user.id)return receipt({owner_id:user.id,count:0});
        if(rpc==='get_follow_count'&&role==='player'&&args.p_target_type==='player'&&args.p_target_id===user.id)return receipt(0);
        if(rpc==='get_public_following_count'&&role==='player'&&entry.route==='/players/'+user.id&&Object.keys(args).length===1&&args.p_user_id===user.id)return receipt(0);
        if(rpc==='search_directory_overview'&&Object.keys(args).length===0)return receipt({countries:['France']});
        if(rpc==='get_public_player_profile'&&args.p_user_id===ids.player)return receipt([{...rows.profiles[0],position:'PG',current_country:null,current_team:'Olympia Basketball Club',avatar_url:null,bio:'Synthetic public profile',free_agent:false}]);
        if(rpc==='is_player_country_public'&&args.p_user_id===ids.player)return receipt(false);
        if(rpc==='get_team_fan_group_summary'&&role==='fan'&&Object.values(args).includes(ids.team))return receipt([{group_name:'Olympia Club Group',member_count:2,join_mode:'open',is_member:false,has_pending_request:false}]);
        if(rpc==='is_team_fan_group_moderator'&&role==='fan'&&Object.values(args).includes(ids.team))return receipt(false);
       }
       if(method==='HEAD'&&entry.route==='/players/'+user.id&&url.pathname==='/rest/v1/follow_relationships'&&url.searchParams.get('follower_id')==='eq.'+user.id&&url.searchParams.get('select')==='id'&&(request.request().headers().prefer||'').includes('count=exact')){readReceipts.push('HEAD '+url.pathname);return request.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'*/0'}});}
       if(method==='HEAD'&&url.pathname==='/rest/v1/notifications'&&url.searchParams.get('user_id')==='eq.'+user.id){readReceipts.push('HEAD '+url.pathname);return request.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'*/0'}});}
       if(method==='GET'&&url.pathname.startsWith('/rest/v1/')){
        const table=url.pathname.split('/').pop();
        const eq=(field,value)=>url.searchParams.get(field)==='eq.'+value;
        if(feedFixture&&table==='feed_posts'&&eq('status','approved'))
         return receipt([{id:shotPost,shared_post_id:null,is_pinned:false,author_id:peerId,body:'First open run of the week. What are you working on this season?',image_url:null,image_urls:[],video_url:null,post_kind:'discussion',post_location:'Paris',poll_options:null,created_at:syntheticDate,expires_at:null,profiles:{display_name:'Olympia teammate',account_type:'player',avatar_url:null}}]);
        if(feedFixture&&['feed_post_archives','feed_post_bookmarks'].includes(table)&&eq('user_id',user.id))return receipt([]);
        if(alertsFixture&&table==='notifications'&&eq('user_id',user.id))
         return receipt([{id:shotAlert,user_id:user.id,notification_type:'feed_comment',target_type:'feed_post',target_id:shotPost,title:'New comment on your post',body:'Olympia teammate replied to your open run post.',created_at:syntheticDate,read_at:null}]);
        if(table==='coach_team_assignments'&&entry.route==='/coaches/'+ids.coach&&eq('coach_id',ids.coach)&&eq('active','true'))return receipt([{id:ids.coach,team_id:ids.team,role:'Head coach',season:'2026–27',start_date:'2026-09-01',end_date:null}]);
        if(table==='team_league_memberships'&&entry.route==='/leagues/'+ids.league&&eq('league_id',ids.league)){
         const fields=url.searchParams.get('select');
         if(fields==='season'&&url.searchParams.get('season')==='not.is.null')return receipt([{season:'2026–27'}]);
         if(fields==='team_id'&&(eq('active','true')||eq('season','2026–27')))return receipt([{team_id:ids.team}]);
        }
        if(table==='reviews'&&entry.route==='/leagues/'+ids.league&&eq('league_id',ids.league)&&eq('status','approved')&&url.searchParams.get('limit')==='3')return receipt([]);
        if(table==='player_team_affiliations'&&entry.route==='/players/'+user.id&&eq('user_id',user.id)&&eq('verified','true')&&url.searchParams.get('relationship')==='in.(current,former)')return receipt([]);
        if(entry.route==='/messages'){
         const scoped=(field,id)=>url.searchParams.get(field)===('in.('+id+')');
         if(table==='player_contact_requests'&&url.searchParams.get('or')===`(requester_id.eq.${user.id},player_id.eq.${user.id})`)return receipt([{id:threadId,requester_id:peerId,player_id:user.id,message:'Are you joining the next open run?',status:'pending',created_at:syntheticDate}]);
         if(table==='profiles'&&scoped('id',peerId)&&url.searchParams.get('select')==='id,display_name,username,avatar_url,avatar_moderation_status,player_verified')return receipt([{id:peerId,display_name:'Olympia teammate',username:'courtside',avatar_url:null,avatar_moderation_status:null,player_verified:false}]);
        }
        const ownerFields={privacy_requests:'requester_id',support_tickets:'requester_id',notifications:'user_id',user_blocks:'blocker_id'};
        if(Object.hasOwn(ownerFields,table)&&url.searchParams.get(ownerFields[table])==='eq.'+user.id)return receipt([]);
        if(table==='team_fan_group_members'&&role==='fan'&&url.searchParams.get('user_id')==='eq.'+user.id&&url.searchParams.get('team_id')==='eq.'+ids.team)return receipt(null);
        if(table==='team_fan_groups'&&role==='fan'){const joined=url.searchParams.get('team_fan_group_members.user_id');if(joined===null)return receipt([{team_id:ids.team,group_name:'Olympia Club Group'}]);if(joined==='eq.'+user.id)return receipt([]);}
       }
      }
      if(url.hostname==='fixture.supabase.co'&&url.pathname.startsWith('/rest/v1/')&&request.request().method()==='GET'){
       const table=url.pathname.split('/').pop();
       const data=rows[table]||[];
       if(!Object.hasOwn(rows,table)){unhandled.push(table);return json({message:'Unmodeled fixture read'},404);}
       return json(request.request().headers().accept?.includes('object+json')?(data[0]||null):data);
      }
      // No live calls or synthetic authorization grants; record missing fixture support.
      unhandled.push(url.hostname+url.pathname);
      return request.abort();
     });
     await context.addInitScript(({token,user,guest,exp,theme,language})=>{
      localStorage.clear();
      localStorage.setItem('hoopcheck:guest-language:v1',language);
      localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({haptics:false,appLock:false,onboardingDone:true,theme}));
      if(!guest)localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:exp,user}));
     },{token,user,guest,exp,theme:variant.theme,language:variant.language});
     const page=await context.newPage();
     page.on('pageerror',e=>faults.push(String(e.message).slice(0,240)));
     await page.goto(new URL(entry.route,base).href,{waitUntil:'domcontentloaded',timeout:15000});
     await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,2000))]));
     if (feedFixture || alertsFixture) {
      const fixtureWord=feedFixture?'First open run of the week.':'New comment on your post';
      await page.getByText(fixtureWord,{exact:false}).first().waitFor({state:'visible',timeout:8000});
     } else await page.waitForTimeout(1200);
     const rendered=new URL(page.url()).pathname;
     record.rendered=rendered;
     record.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
     record.headings=await page.getByRole('heading').allTextContents();
     record.typography=await page.evaluate(()=>{
      const headingFamilies=[...new Set([...document.querySelectorAll('h1,h2,h3,[role="heading"]')].slice(0,20)
       .filter(node=>node.getClientRects().length>0).map(node=>getComputedStyle(node).fontFamily))];
      const loadedBrandFonts=[...document.fonts].filter(face=>face.status==='loaded'&&/barlow|hoopcheckdisplay/i.test(face.family)).map(face=>face.family);
      return {headingFamilies,loadedBrandFonts:[...new Set(loadedBrandFonts)]};
     });
     record.textSample=(await page.locator('body').innerText({timeout:3000})).slice(0,500);
     await page.screenshot({path:path.join(output,name),fullPage:true,timeout:10000});
     record.screenshot=name;
     if(expectReelsOff&&entry.route==='/reels'&&(rendered!=='/reels'||!await page.getByTestId('hoopreels-rollout-hold').count()))faults.push('Expected disabled curated Reels to remain on the explicit rollout hold.');
     const expectedRedirect=(entry.route==='/fan-feed'&&rendered==='/feed')||(guest&&entry.route==='/choose-username'&&rendered==='/sign-in');
     record.status=faults.length?'ERROR_NOT_ACCEPTED':record.overflow?'OVERFLOW_NOT_ACCEPTED':rendered!==entry.route&&!expectedRedirect?'REDIRECT_NOT_ACCEPTED':unhandled.length?'FIXTURE_LIMITED_NOT_ACCEPTED':expectedRedirect?'EXPECTED_REDIRECT_REVIEW_REQUIRED':'CAPTURED_REVIEW_REQUIRED';
    } catch(e){record.status='CAPTURE_FAILED_NOT_ACCEPTED';faults.push(String(e.message).slice(0,400));}
    finally{await context.close();record.unhandled=[...new Set(unhandled)];report.push(record);fs.writeFileSync(path.join(output,'route-audit.json'),JSON.stringify({sourceCount:entries.length,expected:entries.length*variants.length,records:report},null,2));}
   }
  }
 }finally{await browser.close();}
 if(report.length!==entries.length*variants.length)throw Error('Incomplete route evidence ledger');
 const counts=report.reduce((out,row)=>(out[row.status]=(out[row.status]||0)+1,out),{});
 console.log('Route evidence only:',entries.length,'sources,',report.length,'attempts; visual sign-off not inferred.',JSON.stringify(counts));
})().catch(e=>{console.error(e);process.exitCode=1;});
