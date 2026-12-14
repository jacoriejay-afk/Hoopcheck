/* eslint-disable @typescript-eslint/no-require-imports -- isolated Expo Web locale fixture. */
const { chromium }=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {capture,viewport}=require("./compact-layout.cjs");
const base=process.env.NATIVE_TEST_URL||"http://127.0.0.1:8178";
const output=process.env.LOCALE_SCREENSHOTS||"/tmp/hc-locale-shots";
assert.ok(["127.0.0.1","localhost"].includes(new URL(base).hostname));
const owner="11111111-1111-4111-8111-111111111111",alert="22222222-2222-4222-8222-222222222222",team="33333333-3333-4333-8333-333333333333";
const user={id:owner,aud:"authenticated",role:"authenticated",email:"fixture@example.test",factors:[],user_metadata:{account_type:"player"}};
const notice={id:alert,target_type:"team",target_id:team,notification_type:"review",title:"Coach arranged a session · المدرب",body:"Keep the original text @café",created_at:"2026-12-12T15:03:00Z",read_at:null};
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
 const context=await browser.newContext({viewport,locale:"en-US",colorScheme:"dark",reducedMotion:"reduce"});
 let language=null;const languageWrites=[];
 await context.routeWebSocket("**/*",socket=>socket.close());
 await context.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url()),body=()=>JSON.parse(req.postData()||"{}");
   const json=(value,status=200)=>route.fulfill({status,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify(value)});
   if(url.origin===new URL(base).origin)return route.continue();
   if(req.method()==="OPTIONS")return json({});
   if(url.hostname==="api.test"&&url.pathname==="/api/mobile/bootstrap")return json({user:{id:owner,displayName:"Fixture Member",accountType:"player"},entitlements:{tier:"free",hasPaidMembership:false}});
   if(url.hostname!=="fixture.supabase.co")return route.abort();
   if(url.pathname==="/auth/v1/user")return json(user);
   if(url.pathname==="/rest/v1/rpc/get_own_profile"){
     assert.equal(req.headers().authorization,"Bearer "+token);
     assert.deepEqual(body(),{});
     return json({id:owner,display_name:"Fixture Member",username:"fixture",account_type:"player",preferred_language:language,profile_visibility:"public"});
   }
   if(url.pathname==="/rest/v1/profiles"){
     assert.equal(url.searchParams.get("id"),"eq."+owner);
     if(req.method()==="PATCH"){
       assert.equal(req.headers().authorization,"Bearer "+token);
       const {preferred_language:next}=body();
       assert.ok(["ar","he"].includes(next));
       assert.deepEqual(body(),{preferred_language:next});
       languageWrites.push(next);language=next;
       return json({id:owner});
     }
     return json({id:owner,username:"fixture",avatar_url:null,avatar_moderation_status:"approved"});
   }
   if(url.pathname==="/rest/v1/notifications"){
     assert.equal(url.searchParams.get("user_id"),"eq."+owner);
     assert.equal(req.headers().authorization,"Bearer "+token);
     if(req.method()==="HEAD")return route.fulfill({status:200,headers:{"content-range":"*/1","access-control-allow-origin":"*","access-control-expose-headers":"content-range"}});
     assert.equal(req.method(),"GET");
     return json([notice]);
   }
   if(url.pathname==="/rest/v1/rpc/is_admin")return json(false);
   return json([]);
 });
 const exp=Math.floor(Date.now()/1000)+3600;
 const token=Buffer.from('{"alg":"HS256"}').toString("base64url")+"."+Buffer.from(JSON.stringify({sub:owner,aud:"authenticated",exp,role:"authenticated",aal:"aal1"})).toString("base64url")+".fixture";
 const page=await context.newPage();const errors=[];page.on("pageerror",error=>errors.push(error.message));
 await page.addInitScript(({token,user,exp})=>{
   localStorage.setItem("sb-fixture-auth-token",JSON.stringify({access_token:token,refresh_token:"fixture",token_type:"bearer",expires_at:exp,user}));
   localStorage.setItem("hoopcheck:device-preferences:v1",JSON.stringify({haptics:false,appLock:false,onboardingDone:true}));
 },{token,user,exp});
 await page.goto(base+"/settings");
 await page.getByRole("button",{name:"Preferred language: English",exact:true}).click();
 await page.getByRole("radio",{name:"العربية",exact:true}).click();
 await page.getByRole("button",{name:"الملف الشخصي والحساب",exact:true}).waitFor();
 assert.equal(await page.getByTestId("settings-theme-surface").evaluate(el=>[...el.querySelectorAll("div")].some(node=>getComputedStyle(node).direction==="rtl")),true);
 await capture(page,{path:`${output}/arabic-settings-dark.png`});
 await page.reload();
 await page.getByRole("button",{name:"الملف الشخصي والحساب",exact:true}).waitFor();
 await page.goto(base+"/notifications");
 await page.getByText(notice.title,{exact:true}).waitFor();
 await page.getByText(notice.body,{exact:true}).waitFor();
 assert.ok(await page.getByRole("button",{name:"التقييمات",exact:true}).count());
 await capture(page,{path:`${output}/arabic-alerts-dark.png`});
 await page.goto(base+"/settings");
 await page.getByRole("button",{name:/^.+: العربية$/}).click();
 await page.getByRole("radio",{name:"עברית",exact:true}).click();
 await page.getByRole("button",{name:"פרופיל וחשבון",exact:true}).waitFor();
 await page.emulateMedia({colorScheme:"light"});
 await capture(page,{path:`${output}/hebrew-settings-light.png`});
 await page.goto(base+"/notifications");
 await page.getByText(notice.title,{exact:true}).waitFor();
 assert.ok(await page.getByText(notice.body,{exact:true}).count());
 await capture(page,{path:`${output}/hebrew-alerts-light.png`});
 assert.deepEqual(languageWrites,["ar","he"]);
 assert.deepEqual(errors,[]);
 console.log("PASS unset account language, Arabic/Hebrew settings, same-owner readback/reload, RTL and original alerts");
 await context.close();
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
