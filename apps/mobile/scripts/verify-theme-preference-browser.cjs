/* eslint-disable @typescript-eslint/no-require-imports -- Isolated local theme regression harness. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const base=process.env.NATIVE_TEST_URL || 'http://127.0.0.1:8091';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw new Error('Local fixture only');
const uid='11111111-1111-4111-8111-111111111111';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport: require("./compact-layout.cjs").viewport,colorScheme:'dark'});
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===new URL(base).origin)return route.continue();
  if(url.hostname==='fixture.supabase.co')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(url.pathname==='/auth/v1/user'?{id:uid,email:'fixture@example.test',user_metadata:{}}:[])});
  return route.abort();
 });
 await context.addInitScript(({uid})=>{
  if(!localStorage.getItem('hoopcheck:device-preferences:v1'))localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({haptics:false,appLock:false,onboardingDone:true,theme:'system'}));
  const exp=Math.floor(Date.now()/1000)+3600;
  const token=btoa(JSON.stringify({alg:'HS256'}))+'.'+btoa(JSON.stringify({sub:uid,exp,role:'authenticated'}))+'.fixture';
  localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:exp,user:{id:uid,aud:'authenticated',email:'fixture@example.test',user_metadata:{}}}));
 },{uid});
 const page=await context.newPage();page.on('pageerror',e=>console.log('PAGEERROR',e.message));
 await page.goto(`${base}/settings`);
 const group=page.getByRole('radiogroup',{name:'Appearance',exact:true});
 async function background(expected){await page.waitForFunction(expected=>{
  const surface=document.querySelector('[data-testid="settings-theme-surface"]');
  return surface !== null && getComputedStyle(surface).backgroundColor===expected;
 },expected).catch(async error=>{console.log('Expected settings background',expected,'actual',await page.getByTestId('settings-theme-surface').evaluate(el=>getComputedStyle(el).backgroundColor));throw error;});}
 async function choose(name,value,color){await page.getByRole('radio',{name,exact:true}).click();await page.locator(`[role="radio"][aria-label="${name}"][aria-checked="true"]`).waitFor({timeout:5000}).catch(async e=>{console.log('RADIOS',await page.locator('[role=radio]').evaluateAll(nodes=>nodes.map(n=>n.outerHTML)));console.log('PREFS',await page.evaluate(()=>localStorage.getItem('hoopcheck:device-preferences:v1')));console.log('BODY',await page.locator('body').innerText());throw e;});await background(color);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hoopcheck:device-preferences:v1')).theme),value);}
 async function captureAppearance(name){
  if(!process.env.ASPHALT_SCREENSHOT_DIR)return;
  const path=require('node:path').join(process.env.ASPHALT_SCREENSHOT_DIR,'appearance-'+name+'.png');
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path});
 }
 await group.waitFor();await background('rgb(21, 21, 21)');
 await choose('Light theme','light','rgb(218, 212, 198)');
 await captureAppearance('light');
 await page.reload();await background('rgb(218, 212, 198)');
 await choose('Asphalt · Standard theme','dark','rgb(21, 21, 21)');
 await choose('Asphalt · Darker theme','midnight','rgb(10, 10, 10)');
 await captureAppearance('midnight');
 await page.reload();await background('rgb(10, 10, 10)');
 await choose('Asphalt · Alternate theme','orange','rgb(44, 20, 8)');
 await captureAppearance('orange');
 await page.reload();await background('rgb(44, 20, 8)');
 assert.equal(await page.getByRole('radio',{name:'Asphalt · Alternate theme',exact:true}).getAttribute('aria-checked'),'true');
 await choose('Use device theme','system','rgb(21, 21, 21)');
 await page.emulateMedia({colorScheme:'light'});await background('rgb(218, 212, 198)');
 await page.evaluate(()=>{window.fixtureOriginalSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='hoopcheck:device-preferences:v1')throw new Error('Fixture storage failure');return window.fixtureOriginalSet.call(this,key,value);};});
 await page.getByRole('radio',{name:'Asphalt · Standard theme',exact:true}).click();
 await page.getByText('Couldn’t save appearance. Please try again.',{exact:true}).waitFor();await background('rgb(218, 212, 198)');
 assert.equal(await page.getByRole('radio',{name:'Use device theme',exact:true}).getAttribute('aria-checked'),'true');
 await page.evaluate(()=>{Storage.prototype.setItem=window.fixtureOriginalSet;});
 await page.getByRole('switch',{name:'Haptics',exact:true}).click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('hoopcheck:device-preferences:v1')).haptics===true);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hoopcheck:device-preferences:v1')).theme),'system');
 await require("./compact-layout.cjs").capture(page, {path:'/tmp/hoopcheck-theme-ui.png',fullPage:true});
 console.log('PASS: theme overrides, persistence/reload, system changes, failed-save isolation');
 await context.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
