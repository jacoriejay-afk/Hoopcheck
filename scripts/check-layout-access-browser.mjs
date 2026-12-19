import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const releaseGate=(await readFile(new URL("../lib/game-schedule/release.ts",import.meta.url),"utf8")).match(/export const gameSchedulePublished: boolean = (true|false);/);
assert.ok(releaseGate,"Missing Game Schedule release switch");
const gameSchedulePublished=releaseGate[1]==="true";
const base=new URL(process.env.THEME_TEST_BASE_URL||"http://127.0.0.1:3000");
assert.ok(["localhost","127.0.0.1"].includes(base.hostname),"local fixture only");
const owner="11111111-1111-4111-8111-111111111111";
const exp=Math.floor(Date.now()/1000)+3600;
const user={id:owner,aud:"authenticated",role:"authenticated",email:"layout@example.test",email_confirmed_at:"2026-01-01T00:00:00Z",factors:[],app_metadata:{provider:"email"},user_metadata:{}};
const session={user,access_token:Buffer.from('{"alg":"HS256"}').toString("base64url")+"."+Buffer.from(JSON.stringify({sub:owner,exp,role:"authenticated",aal:"aal1"})).toString("base64url")+".fixture",refresh_token:"fixture",expires_at:exp,expires_in:3600,token_type:"bearer"};

const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{channel:"chrome"}),args:["--no-sandbox"]});
try {
  for(const item of [
    {role:null,path:"/login",theme:"light",language:"en",size:[320,568],skip:"Skip to content"},
    {role:null,path:"/signup",theme:"dark",language:"ar",size:[390,450],skip:"انتقل إلى المحتوى"},
    {role:"player",path:"/dashboard",theme:"light",language:"en",size:[320,568],skip:"Skip to content",home:"/dashboard"},
    {role:"player",path:"/dashboard",theme:"dark",language:"ar",size:[390,844],skip:"انتقل إلى المحتوى",home:"/dashboard"},
    {role:"player",path:"/membership",theme:"dark",language:"es",size:[320,568],skip:"Saltar al contenido",home:"/dashboard"},
    {role:"coach",path:"/account",theme:"light",language:"he",size:[390,844],skip:"דילוג לתוכן",home:"/dashboard"},
    {role:"agent",path:"/search",theme:"light",language:"en",size:[320,568],skip:"Skip to content",home:"/agents-hq"},
    {role:"manager",path:"/live-games",theme:"dark",language:"en",size:[390,450],skip:"Skip to content",home:"/team-dashboard"},
    {role:"fan",path:"/directory",theme:"dark",language:"en",size:[390,844],skip:"Skip to content",home:"/team-hub"},
    {role:"player",path:"/search",theme:"light",language:"en",size:[1024,640],skip:"Skip to content",home:"/dashboard"},
  ]){
    const [width,height]=item.size;
    const context=await browser.newContext({viewport:{width,height},colorScheme:item.theme,reducedMotion:"reduce",serviceWorkers:"block"});
    try {
      await context.addCookies([{name:"hoopcheck-theme",value:item.theme,url:base.origin},{name:"hoopcheck-language",value:item.language,url:base.origin},...(item.role?[{name:"sb-ci-auth-token",value:"base64-"+Buffer.from(JSON.stringify(session)).toString("base64url"),url:base.origin}]:[])]);
      await context.addInitScript(({item,session})=>{
        localStorage.setItem("hoopcheck-theme",item.theme);
        localStorage.setItem("hoopcheck-language",item.language);
        if(item.role)localStorage.setItem("sb-ci-auth-token",JSON.stringify(session));
      },{item,session});
      await context.routeWebSocket("**/*",socket=>socket.close());
      await context.route("**/*",route=>{
        const req=route.request(),url=new URL(req.url());
        const json=(data,status=200)=>route.fulfill({status,json:data,headers:{"access-control-allow-origin":base.origin,"access-control-allow-headers":"*"}});
        if(req.method()==="OPTIONS")return json({});
        if(url.hostname==="ci.invalid"){
          if(url.pathname==="/auth/v1/user")return item.role?json(user):json({},401);
          if(url.pathname.endsWith("/profiles"))return json({id:owner,account_type:item.role,display_name:"Layout Fixture",profile_visibility:"public"});
          if(url.pathname.endsWith("/rpc/get_current_user_admin_role")||url.pathname.endsWith("/subscriptions")||url.pathname.endsWith("/apple_memberships"))return json(null);
          return json([]);
        }
        if(url.origin!==base.origin)return route.abort();
        if(url.pathname==="/api/membership")return json({owner,subscription:null});
        return route.continue();
      });
      const page=await context.newPage();
      await page.goto(base.origin+item.path);
      const expectedPath=item.path==="/live-games"&&!gameSchedulePublished?"/directory":item.path;
      await page.waitForURL(url=>url.pathname===expectedPath);
      await page.waitForLoadState("networkidle");
      const localFont=await page.evaluate(async()=>{
        const faces=await document.fonts.load('700 14px "Inter Variable"',"HoopCheck");
        return faces.length>0&&[...faces].every(face=>face.status==="loaded")&&getComputedStyle(document.body).fontFamily.includes("Inter Variable");
      });
      assert.ok(localFont,"existing Inter typography loads from the local bundle");
      const primary=page.locator("#hoopcheck-primary-navigation");
      const menu=page.locator(".hc-mobile-menu-toggle");
      if(item.home)await page.locator(`header a.site-header-brand[href="${item.home}"]`).waitFor();
      const skip=page.getByRole("link",{name:item.skip,exact:true});
      await skip.waitFor();
      await page.keyboard.press("Tab");
      assert.equal(await skip.evaluate(el=>el===document.activeElement),true,"skip content is first keyboard destination");
      await page.keyboard.press("Enter");
      assert.equal(await page.evaluate(()=>document.activeElement?.id),"hoopcheck-main-content");
      assert.equal(new URL(page.url()).pathname,expectedPath,"skip stays on the current route");
      assert.equal(await page.locator("html").getAttribute("dir"),["ar","he"].includes(item.language)?"rtl":"ltr");
      if(width<768){
        assert.equal(await menu.getAttribute("aria-controls"),"hoopcheck-primary-navigation");
        if(item.role){
          const header=page.locator("header.hc-build25-member-header");
          const brand=await header.locator(":scope > .site-header-brand").boundingBox();
          const bell=header.locator(":scope > .hc-connected-alerts");
          const alert=await bell.boundingBox(),toggle=await menu.boundingBox(),bar=await header.boundingBox();
          assert.ok(brand&&alert&&toggle&&bar,"brand, bell, and menu are visible");
          assert.ok(Math.abs(alert.y+alert.height/2-toggle.y-toggle.height/2)<=1,"bell and menu are on one row");
          assert.ok(alert.width>=44&&alert.height>=44&&toggle.width>=44&&toggle.height>=44,"44px tap targets");
          assert.ok(bar.height<76,"closed header doesn't grow a second row");
          assert.ok(Math.abs(alert.x-toggle.x)>=44,"bell and menu don't overlap");
          const rtl=["ar","he"].includes(item.language);
          assert.ok(rtl?brand.x>=alert.x+alert.width-.5:brand.x+brand.width<=alert.x+.5,"brand remains separate from actions");
          assert.equal(await bell.evaluate(el=>getComputedStyle(el).borderTopWidth),"0px","bell has no legacy square border");
          assert.equal(await bell.getAttribute("href"),"/notifications");
        }
        await menu.focus();
        await page.keyboard.press("Space");
        await page.locator(".hc-mobile-menu-disclosure[open]").waitFor();
        const group=primary.locator(".hc-header-mobile-group").first().locator("summary");
        await group.click();
        const link=primary.locator("a[href='/womens']:visible");
        await link.focus();
        assert.equal(await link.evaluate(el=>el===document.activeElement),true);
        await page.keyboard.press("Escape");
        await page.locator(".hc-mobile-menu-disclosure:not([open])").waitFor();
        assert.equal(await menu.evaluate(el=>el===document.activeElement),true);
        assert.equal(await primary.isVisible(),false);
        if(item.role)assert.equal(await page.getByRole("navigation",{name:"Mobile navigation"}).locator("a").count(),5);
        else assert.equal(await page.getByRole("navigation",{name:"Mobile navigation"}).count(),0);
      } else {
        await primary.locator(".hc-header-more>summary").click();
        await primary.locator("a[href='/womens']:visible").focus();
        await page.keyboard.press("Escape");
        assert.equal(await primary.locator("details[open]").count(),0);
        assert.equal(await page.evaluate(()=>document.activeElement?.tagName),"SUMMARY");
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,"root horizontal overflow");
      console.log("PASS",item.role??"guest",item.path,item.theme,item.language,width,height);
    } finally {await context.close();}
  }
} finally {await browser.close();}
