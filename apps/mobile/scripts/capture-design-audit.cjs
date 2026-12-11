/* eslint-disable @typescript-eslint/no-require-imports -- Isolated native-web design evidence, not acceptance. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const base = new URL(process.env.NATIVE_TEST_URL || 'http://127.0.0.1:8092');
if (!['127.0.0.1','localhost'].includes(base.hostname)) throw Error('Local fixture only');
const root = path.resolve(__dirname, '../app');
const output = process.env.DESIGN_SCREENSHOTS || '/tmp/hoopcheck-route-audit';
const ids = {player:'11111111-1111-4111-8111-111111111111',team:'22222222-2222-4222-8222-222222222222',league:'33333333-3333-4333-8333-333333333333',coach:'44444444-4444-4444-8444-444444444444'};
function walk(dir) { return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]); }
function routeFor(file) {
 const rel=path.relative(root,file).split(path.sep).join('/').replace(/\.(tsx|jsx|ts|js)$/,'');
 if(rel==='+not-found')return '/__phase16_missing_route__';
 const segments=rel.split('/').filter(s=>s!=='index'&&!/^\(.+\)$/.test(s));
 const id=rel.startsWith('players/')?ids.player:rel.startsWith('coaches/')?ids.coach:rel.includes('leagues/')?ids.league:ids.team;
 return '/'+segments.map(s=>s==='[id]'?id:s==='[teamId]'?ids.team:s==='[slug]'?'fixture-community':s).join('/');
}
const sources=walk(root).filter(f=>/\.(tsx|jsx|ts|js)$/.test(f)&&!['+native-intent','_layout','+html'].includes(path.basename(f).replace(/\.(tsx|jsx|ts|js)$/,''))).sort();
const entries=sources.map(file=>({source:path.relative(root,file).split(path.sep).join('/'),route:routeFor(file)}));
if(!entries.length||entries.some(e=>/[\[\]]/.test(e.route)))throw Error('Unresolved route inventory; add a fixture parameter explicitly');
const anonymous=new Set(['/','/sign-in','/sign-up','/forgot-password','/reset-password','/auth/callback','/choose-username','/legal','/about','/link-unavailable','/__phase16_missing_route__']);
function roleFor(route){return route.startsWith('/team-hub/groups')||route==='/fan-feed'?'fan':'player';}
const rows={
 profiles:[{id:ids.player,display_name:'Olympia Player With a Long Name',username:'olympia',account_type:'player',country:'France',years_pro:5,player_verified:true}],
 teams:[{id:ids.team,name:'Olympia Basketball Club',country:'France',city:'Paris',league_id:ids.league,league_name:'Olympia League'}],
 womens_teams:[{id:ids.team,name:'Olympia Women Basketball Club',country:'France',city:'Paris',league_id:ids.league,league_name:'Olympia Women League'}],
 leagues:[{id:ids.league,name:'Olympia League',country:'France',level:'Professional'}],
 womens_leagues:[{id:ids.league,name:'Olympia Women League',country:'France',level:'Professional'}],
 coaches:[{id:ids.coach,name:'Olympia Coach',country:'France'}],
};
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const report=[];
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try {
  for(const variant of [{theme:'light',width:320},{theme:'dark',width:320},{theme:'midnight',width:390}]){
   for(const entry of entries){
    const role=roleFor(entry.route), guest=anonymous.has(entry.route), exp=Math.floor(Date.now()/1000)+3600;
    const user={id:ids.player,aud:'authenticated',role:'authenticated',email:'fixture@example.test',user_metadata:{account_type:role}};
    const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,aud:'authenticated',exp,role:'authenticated'})).toString('base64url')+'.fixture';
    const context=await browser.newContext({viewport:{width:variant.width,height:844},colorScheme:variant.theme==='light'?'light':'dark',serviceWorkers:'block'});
    const faults=[],unhandled=[];
    const record={...entry,...variant,role:guest?'guest':role,status:'NOT_ACCEPTED',faults,unhandled};
    const name=entry.source.replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]/g,'-')+'-'+variant.theme+'-'+variant.width+'.png';
    try {
     await context.route('**/*',async request=>{
      const url=new URL(request.request().url());
      if(url.origin===base.origin)return request.continue();
      const json=(body,status=200)=>request.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
      if(url.hostname==='api.test'&&url.pathname==='/api/mobile/bootstrap'&&!guest)return json({user:{id:user.id,displayName:'Olympia Fixture',accountType:role},entitlements:{tier:'free',hasPaidMembership:false,canReadHoopFeed:false,canWriteHoopFeed:false,canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:role==='fan'}});
      if(url.hostname==='fixture.supabase.co'&&url.pathname==='/auth/v1/user'&&!guest)return json(user);
      if(url.hostname==='fixture.supabase.co'&&url.pathname.startsWith('/rest/v1/')&&request.request().method()==='GET'){
       const table=url.pathname.split('/').pop();
       const data=rows[table]||[];
       if(!rows[table])unhandled.push(table);
       return json(request.request().headers().accept?.includes('object+json')?(data[0]||null):data);
      }
      // No live calls or synthetic authorization grants; record missing fixture support.
      unhandled.push(url.hostname+url.pathname);
      return request.abort();
     });
     await context.addInitScript(({token,user,guest,exp,theme})=>{
      localStorage.clear();
      localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({haptics:false,appLock:false,onboardingDone:true,theme}));
      if(!guest)localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:exp,user}));
     },{token,user,guest,exp,theme:variant.theme});
     const page=await context.newPage();
     page.on('pageerror',e=>faults.push(String(e.message).slice(0,240)));
     await page.goto(new URL(entry.route,base).href,{waitUntil:'domcontentloaded',timeout:15000});
     await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,2000))]));
     await page.waitForTimeout(1200);
     const rendered=new URL(page.url()).pathname;
     record.rendered=rendered;
     record.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
     record.headings=await page.getByRole('heading').allTextContents();
     record.textSample=(await page.locator('body').innerText({timeout:3000})).slice(0,500);
     await page.screenshot({path:path.join(output,name),fullPage:true,timeout:10000});
     record.screenshot=name;
     const expectedRedirect=(entry.route==='/fan-feed'&&rendered==='/feed')||(guest&&entry.route==='/choose-username'&&rendered==='/sign-in');
     record.status=faults.length?'ERROR_NOT_ACCEPTED':record.overflow?'OVERFLOW_NOT_ACCEPTED':rendered!==entry.route&&!expectedRedirect?'REDIRECT_NOT_ACCEPTED':unhandled.length?'FIXTURE_LIMITED_NOT_ACCEPTED':expectedRedirect?'EXPECTED_REDIRECT_REVIEW_REQUIRED':'CAPTURED_REVIEW_REQUIRED';
    } catch(e){record.status='CAPTURE_FAILED_NOT_ACCEPTED';faults.push(String(e.message).slice(0,400));}
    finally{await context.close();record.unhandled=[...new Set(unhandled)];report.push(record);fs.writeFileSync(path.join(output,'route-audit.json'),JSON.stringify({sourceCount:entries.length,expected:entries.length*3,records:report},null,2));}
   }
  }
 }finally{await browser.close();}
 if(report.length!==entries.length*3)throw Error('Incomplete route evidence ledger');
 const counts=report.reduce((out,row)=>(out[row.status]=(out[row.status]||0)+1,out),{});
 console.log('Route evidence only:',entries.length,'sources,',report.length,'attempts; visual sign-off not inferred.',JSON.stringify(counts));
})().catch(e=>{console.error(e);process.exitCode=1;});
