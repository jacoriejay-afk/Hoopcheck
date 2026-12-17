import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const gate=readFileSync(new URL("../lib/game-schedule/release.ts",import.meta.url),"utf8").match(/export const gameSchedulePublished: boolean = (true|false);/);
assert.ok(gate,"Missing Game Schedule release switch");
const gameSchedulePublished=gate[1]==="true";

const base = process.env.THEME_TEST_BASE_URL || "http://127.0.0.1:3000";
assert.match(new URL(base).hostname, /^(127\.0\.0\.1|localhost)$/, "This fixture uses a local test server only");
const uid = "11111111-1111-4111-8111-111111111111";
const exp = Math.floor(Date.now() / 1000) + 3600;
const b = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = `${b({ alg: "HS256" })}.${b({ sub: uid, role: "authenticated", exp })}.synthetic`;
const user = { id: uid, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at:"2026-01-01T00:00:00Z" };
const session = { user, access_token: token, refresh_token:"fixture", token_type:"bearer", expires_at: exp, expires_in: 3600 };
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath:process.env.CHROMIUM_EXECUTABLE_PATH } : { channel:"chrome" }),
  headless:true,args:["--no-sandbox"],
});
try {
  const context = await browser.newContext({viewport:{width:390,height:850}, serviceWorkers:"block"});
  await context.addCookies([{name:"sb-ci-auth-token",value:"base64-"+b(session),url:base}]);
  const page = await context.newPage();
  let fixtureReads=0;
  let membership = "failed";
  let schedule = "failed";
  let reminderRead = "failed";
  await page.route("**/api/membership", async route => {
    if (membership === "failed") return route.fulfill({status:503,json:{error:"fixture unavailable"}});
    const pro = {plan:"pro",status:"active",access_status:"active",current_period_end:new Date(Date.now()+86400000*30).toISOString(),cancel_at_period_end:false,billing_interval:"month",provider:"manual"};
    await route.fulfill({status:200,json:{owner:uid,subscription:membership==="free"?null:pro}});
  });
  await page.route("https://ci.invalid/**", async route => {
    const request=route.request(), url=new URL(request.url());
    const headers={"access-control-allow-origin":base,"access-control-allow-methods":"GET,POST,DELETE,OPTIONS","access-control-expose-headers":"content-range","access-control-allow-headers":request.headers()["access-control-request-headers"]||""};
    if (request.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if (url.pathname==="/auth/v1/user") return route.fulfill({status:200,headers,json:user});
    if (url.pathname.endsWith("/profiles")) {
      const profile={id:uid,account_type:"player",display_name:"Fixture Player"};
      return route.fulfill({status:200,headers,json:request.headers().accept?.includes("application/vnd.pgrst.object")?profile:[profile]});
    }
    if (url.pathname.endsWith("/fan_live_games")) {
      fixtureReads++;
      if(schedule==="failed")return route.fulfill({status:503,headers,json:{message:"Schedule fixture outage"}});
      assert.doesNotMatch(url.searchParams.get("select")||"",/home_score|away_score|score_updated_at/);
      if(schedule==="populated"){
        const fixture={team_id:"11111111-1111-4111-8111-111111111111",opponent_team_id:null,opponent_name:"Fixture Visitors",league_name:"Fixture League",country:"France",scheduled_at:new Date(Date.now()+18*3600000).toISOString(),home_score:77,away_score:72};
        return route.fulfill({status:200,headers,json:[{...fixture,id:"22222222-2222-4222-8222-222222222222",status:"scheduled"},{...fixture,id:"33333333-3333-4333-8333-333333333333",status:"postponed",opponent_name:"Fixture Moved"}]});
      }
    }
    if (url.pathname.endsWith("/fan_live_game_reminders")) {
      if (reminderRead==="failed") return route.fulfill({status:503,headers,json:{message:"Reminder fixture outage"}});
      const saved={game_id:"22222222-2222-4222-8222-222222222222"};
      if(request.method()==="POST"){
        assert.deepEqual(request.postDataJSON(),{user_id:uid,game_id:saved.game_id});
        assert.equal(request.headers().authorization,"Bearer "+token);
        return route.fulfill({status:409,headers,json:{code:"23505",message:"Reminder saved in another client"}});
      }
      if(url.searchParams.has("game_id")){
        assert.equal(url.searchParams.get("user_id"),"eq."+uid);
        assert.equal(url.searchParams.get("game_id"),"eq."+saved.game_id);
        assert.equal(request.headers().authorization,"Bearer "+token);
      }
      if(request.method()==="DELETE"){
        assert.equal(url.searchParams.get("user_id"),"eq."+uid);
        assert.equal(url.searchParams.get("game_id"),"eq."+saved.game_id);
        assert.equal(request.headers().authorization,"Bearer "+token);
        return route.fulfill({status:200,headers,json:saved});
      }
      return route.fulfill({status:200,headers:{...headers,"content-range":"0-0/1"},json:[saved]});
    }
    if(url.pathname.endsWith("/teams"))return route.fulfill({status:200,headers,json:[{id:"11111111-1111-4111-8111-111111111111",name:"Fixture Hosts"}]});
    await route.fulfill({status:200,headers:{...headers,"content-range":"*/0"},json:[]});
  });
  if(!gameSchedulePublished){
    for(const path of ["/live-games","/fan-live","/fan-live/room/22222222-2222-4222-8222-222222222222"]){
      await page.goto(base+path);
      await page.waitForURL(url=>url.pathname==="/directory");
      assert.equal(await page.getByTestId("scheduled-game-card").count(),0);
    }
    assert.equal(fixtureReads,0);
    console.log("PASS web schedule hold: old URLs redirect with no fixture read");
  }else{
  const exactHeading = name => page.getByRole("heading", {name,exact:true});
  const retry = page.getByRole("button",{name:"Retry schedule"});
  await page.goto(`${base}/live-games`);
  await exactHeading("Game schedule access could not be verified").waitFor();
  assert.equal(await exactHeading("MEMBERSHIP REQUIRED").count(),0);
  membership = "pro";
  await retry.click();
  await exactHeading("Game schedules are unavailable").waitFor();
  assert.equal(await exactHeading("No games scheduled yet").count(),0);
  if (process.env.HOOPCHECK_SCREENSHOT_PATH) await page.screenshot({path:process.env.HOOPCHECK_SCREENSHOT_PATH});
  schedule = "empty";
  await retry.click();
  await exactHeading("No games scheduled yet").waitFor();
  assert.equal(await exactHeading("Game schedules are unavailable").count(),0);
  schedule="populated";
  await page.getByRole("button",{name:"Refresh schedule"}).click();
  await page.getByTestId("scheduled-game-card").filter({hasText:"Fixture Visitors"}).waitFor();
  await page.getByTestId("scheduled-game-card").filter({hasText:"Postponed"}).waitFor();
  assert.equal(await page.getByText(/77\s*[–:]\s*72/).count(),0);
  assert.equal(await page.getByRole("button",{name:"Live Now"}).count(),0);
  const scheduled=page.getByTestId("scheduled-game-card").filter({hasText:"Fixture Visitors"});
  await scheduled.getByRole("button",{name:"Reminder unavailable"}).waitFor();
  assert.equal(await scheduled.getByRole("button",{name:"Reminder unavailable"}).isEnabled(),false);
  assert.equal(await page.getByRole("heading",{name:"Game schedules are unavailable"}).count(),0);
  reminderRead="saved";
  await page.getByRole("button",{name:"Refresh schedule"}).click();
  await scheduled.getByRole("button",{name:"Reminder set"}).waitFor();
  assert.equal(await scheduled.getByRole("button",{name:"Reminder set"}).getAttribute("aria-pressed"),"true");
  await scheduled.getByRole("button",{name:"Reminder set"}).click();
  await scheduled.getByRole("button",{name:"Remind me"}).waitFor();
  assert.equal(await scheduled.getByRole("button",{name:"Remind me"}).getAttribute("aria-pressed"),"false");
  await scheduled.getByRole("button",{name:"Remind me",exact:true}).click();
  await scheduled.getByRole("button",{name:"Reminder set",exact:true}).waitFor();
  assert.equal(await scheduled.getByRole("button",{name:"Reminder set",exact:true}).getAttribute("aria-pressed"),"true");

  assert.equal(await page.getByTestId("scheduled-game-card").filter({hasText:"Postponed"}).getByRole("button",{name:"Remind me"}).count(),0);
  membership = "free";
  await page.reload();
  await exactHeading("MEMBERSHIP REQUIRED").waitFor();
  membership = "pro";
  await page.reload();
  await scheduled.waitFor();
  // Model an ordinary sign-out from a second tab, without navigating or
  // refreshing the schedule tab. Both tabs share the browser session cookie.
  const sibling = await context.newPage();
  await sibling.route("**/*", route => route.fulfill({status:200,contentType:"text/html",body:"<!doctype html><title>Signed out fixture</title>"}));
  await sibling.goto(`${base}/signed-out-fixture`);
  await context.clearCookies({name:/^sb-ci-auth-token(?:\.\d+)?$/});
  await sibling.evaluate(() => {
    const channel = new BroadcastChannel("sb-ci-auth-token");
    channel.postMessage({event:"SIGNED_OUT",session:null});
    channel.close();
  });
  await page.locator("main.hc-live-hub-page").getByRole("link", {name:"Sign in",exact:true}).waitFor();
  await page.getByTestId("scheduled-game-card").first().waitFor({state:"detached"});
  assert.equal(new URL(page.url()).pathname,"/live-games");
  await sibling.close();
  console.log("PASS Live Games browser: availability, scoped reminder and cross-tab sign-out");
  }
} finally {
  await browser.close();
}
