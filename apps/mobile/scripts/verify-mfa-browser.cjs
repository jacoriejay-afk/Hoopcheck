/* eslint-disable @typescript-eslint/no-require-imports -- Local synthetic Auth fixture. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');const fs=require('node:fs');
const base=process.env.NATIVE_TEST_URL||'http://127.0.0.1:8104';if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local fixture only');
async function verify(browser,theme){
 const context=await browser.newContext({viewport: require("./compact-layout.cjs").viewport,colorScheme:theme});const uid='11111111-1111-4111-8111-111111111111',primary='22222222-2222-4222-8222-222222222222',backup='33333333-3333-4333-8333-333333333333',extra='44444444-4444-4444-8444-444444444444';
 let factors=[{id:primary,factor_type:'totp',status:'verified',friendly_name:'Primary'},{id:backup,factor_type:'totp',status:'verified',friendly_name:'Backup'}],level='aal1',bootstrap=0;const verifications=[];
 const exp=Math.floor(Date.now()/1000)+3600,jwt=()=>Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,exp,aal:level,role:'authenticated'})).toString('base64url')+'.fixture';const user=()=>({id:uid,aud:'authenticated',email:'fixture@example.test',factors});
 const session=()=>({access_token:jwt(),refresh_token:'fixture',expires_in:3600,expires_at:exp,token_type:'bearer',user:user()});const initial=session(),errors=[];
 await context.routeWebSocket('**/*',socket=>socket.close());
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),method=request.method();if(url.origin===new URL(base).origin)return route.continue();
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(body)});
  if(method==='OPTIONS')return json({});
  if(url.hostname==='api.test'&&url.pathname==='/api/mobile/bootstrap'){assert.ok(level==='aal2'||!factors.some(f=>f.status==='verified'),'bootstrap must wait for challenge');bootstrap++;return json({user:{id:uid,displayName:'Fixture',accountType:'player'},entitlements:{tier:'free',hasPaidMembership:false}});}
  if(url.hostname==='fixture.supabase.co'){
   if(url.pathname==='/auth/v1/user')return json(user());
   if(url.pathname==='/rest/v1/rpc/is_current_user_admin_or_moderator'){
    assert.equal(method,'POST');
    const bearer=request.headers().authorization||'';assert.match(bearer,/^Bearer /);
    const claims=JSON.parse(Buffer.from(bearer.slice(7).split('.')[1],'base64url').toString('utf8'));
    assert.equal(claims.sub,uid);assert.equal(claims.aal,'aal2');
    return json(false);
   }
   if(url.pathname==='/rest/v1/rpc/get_own_profile'){
    assert.equal(method,'POST');assert.deepEqual(request.postDataJSON()||{},{});
    const bearer=request.headers().authorization||'';assert.match(bearer,/^Bearer /);
    const claims=JSON.parse(Buffer.from(bearer.slice(7).split('.')[1],'base64url').toString('utf8'));
    assert.equal(claims.sub,uid);
    if(factors.some(f=>f.status==='verified')&&(claims.aal!=='aal2'||level!=='aal2'))return json({code:'42501',message:'MFA required'},403);
    return json({id:uid,account_type:'player',display_name:'Fixture',preferred_language:'en'});
   }
   if(url.pathname==='/auth/v1/token')return json(session());
   if(url.pathname==='/auth/v1/factors'&&method==='POST'){const body=request.postDataJSON();const id=factors.some(f=>f.id===extra)?primary:extra;factors.push({id,factor_type:'totp',status:'unverified',friendly_name:body.friendly_name});return json({id,type:'totp',totp:{secret:'JBSWY3DPEHPK3PXP',qr_code:'<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><rect width="220" height="220" fill="white"/></svg>'}});}
   if(url.pathname.endsWith('/challenge'))return json({id:'55555555-5555-4555-8555-555555555555',expires_at:Math.floor(Date.now()/1000)+60});
   if(url.pathname.endsWith('/verify')){const id=url.pathname.split('/')[4],code=request.postDataJSON().code;verifications.push(id);if(code!=='123456')return json({code:'mfa_verification_failed',message:'Fixture incorrect code'},400);const factor=factors.find(f=>f.id===id);assert.ok(factor);factor.status='verified';level='aal2';return json(session());}
   if(url.pathname.startsWith('/auth/v1/factors/')&&method==='DELETE'){const id=url.pathname.split('/')[4];factors=factors.filter(f=>f.id!==id);if(!factors.some(f=>f.status==='verified'))level='aal1';return json({id});}
  }
  throw Error(`Unexpected external request ${url.origin}${url.pathname}`);
 });
 await context.addInitScript(({initial})=>{localStorage.setItem('sb-fixture-auth-token',JSON.stringify(initial));localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({appLock:false,haptics:false,onboardingDone:true}));},{initial});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(`${base}/account/security`);await page.getByText('Verify your authenticator',{exact:true}).waitFor();assert.equal(bootstrap,0);
  const code=page.getByRole('textbox',{name:'Six-digit authenticator code',exact:true});await code.fill('000000');await page.getByRole('button',{name:'Verify and continue',exact:true}).click();await page.getByText('The code was not accepted. Use a fresh code and try again.',{exact:true}).waitFor();assert.equal(await code.inputValue(),'');assert.equal(bootstrap,0);
  await page.getByRole('radio',{name:'Backup',exact:true}).click();await code.fill('123456');await page.getByRole('button',{name:'Verify and continue',exact:true}).click();await page.getByText('Verify your authenticator',{exact:true}).waitFor({state:'hidden'});await page.getByText('Two-factor authentication',{exact:true}).waitFor();assert.equal(verifications.at(-1),backup);
  await page.getByRole('textbox',{name:'Authenticator device name',exact:true}).fill('Travel backup');await page.getByRole('button',{name:'Add backup authenticator',exact:true}).click();await page.getByRole('button',{name:'Show setup key',exact:true}).click();await page.getByText('JBSWY3DPEHPK3PXP',{exact:true}).waitFor();
  await page.getByRole('textbox',{name:'Six-digit authenticator code',exact:true}).fill('123456');await page.getByRole('button',{name:'Verify and enable authenticator',exact:true}).click();await page.getByText('3 verified authenticators',{exact:true}).waitFor();assert.equal(await page.getByText('JBSWY3DPEHPK3PXP',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Remove Primary',exact:true}).click();await page.getByRole('radio',{name:'Backup',exact:true}).click();await page.getByRole('textbox',{name:'Six-digit authenticator code',exact:true}).fill('123456');await page.getByRole('button',{name:'Verify and remove authenticator',exact:true}).click();await page.getByText('2 verified authenticators',{exact:true}).waitFor();assert.equal(factors.some(f=>f.id===primary),false);assert.equal(verifications.at(-1),backup);
  await page.getByRole('button',{name:'Remove Travel backup',exact:true}).click();await page.getByRole('textbox',{name:'Six-digit authenticator code',exact:true}).fill('123456');await page.getByRole('button',{name:'Verify and remove authenticator',exact:true}).click();await page.getByText('1 verified authenticator',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Remove Backup',exact:true}).click();
  const consent=page.getByRole('switch',{name:'I understand this disables two-factor protection.',exact:true});
  assert.equal(await consent.isChecked(),false);
  const beforeUnconfirmedRemoval=verifications.length;
  await code.fill('123456');
  assert.equal(await page.getByRole('button',{name:'Verify and remove authenticator',exact:true}).isDisabled(),true);
  assert.equal(factors.length,1);
  assert.equal(verifications.length,beforeUnconfirmedRemoval);
  assert.equal(await consent.isChecked(),false);
  await consent.check();assert.equal(await consent.isChecked(),true);await page.getByRole('textbox',{name:'Six-digit authenticator code',exact:true}).fill('123456');await page.getByRole('button',{name:'Verify and remove authenticator',exact:true}).click();await page.getByText('Authenticator removed. Security settings refreshed.',{exact:true}).waitFor();await page.getByText('Confirming security change…',{exact:true}).waitFor({state:'hidden'});await page.getByText('Preparing HoopCheck…',{exact:true}).waitFor({state:'hidden'});await page.getByText('No authenticator enabled',{exact:true}).waitFor();assert.equal(factors.length,0);
  await page.getByRole('button',{name:'Set up authenticator',exact:true}).click();await page.getByRole('button',{name:'Show setup key',exact:true}).click();await page.getByText('JBSWY3DPEHPK3PXP',{exact:true}).waitFor();
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
  await page.getByText('The setup key was cleared for your security. If you added it to your authenticator app, enter its current six-digit code below. If not, cancel and start again.',{exact:true}).waitFor();assert.equal(await page.getByText('JBSWY3DPEHPK3PXP',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Refresh security settings',exact:true}).click();
  await page.getByRole('button',{name:'Resume setup',exact:true}).click();
  assert.equal(await page.getByText('JBSWY3DPEHPK3PXP',{exact:true}).count(),0);
  await page.getByRole('textbox',{name:'Six-digit authenticator code',exact:true}).fill('123456');
  await page.getByRole('button',{name:'Verify and enable authenticator',exact:true}).click();
  await page.getByText('1 verified authenticator',{exact:true}).waitFor();assert.equal(verifications.at(-1),extra);assert.equal(factors.length,1);
  await page.getByRole('button',{name:'Add backup authenticator',exact:true}).click();
  await page.getByRole('button',{name:'Cancel incomplete setup',exact:true}).click();
  await page.getByText('Incomplete setup cancelled.',{exact:true}).waitFor();assert.equal(factors.length,1);
  await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/mfa-${theme}.png`,fullPage:true});assert.deepEqual(errors,[]);console.log(`PASS ${theme}: cold MFA gate/wrong code/backup recovery/enrollment/fresh-code removal/last-factor confirmation/background secret clearing/resume/verification/cancellation`);
 }catch(error){console.log(await page.locator('body').innerText());console.log(errors);throw error;}finally{await context.close();}
}
(async()=>{fs.mkdirSync('/tmp/hoopcheck-native-ui',{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});try{for(const theme of ['light','dark'])await verify(browser,theme);}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
