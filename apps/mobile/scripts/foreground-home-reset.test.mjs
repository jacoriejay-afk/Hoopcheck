import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createForegroundHomeReset,primaryRouteAfterColdStart,sameForegroundHomeScope,suspendForegroundHomeReset,foregroundHomeResetSuspended} from "../src/native/foregroundHomeReset.ts";
const context={owner:"fixture-owner",pathname:"/feed",routeVersion:1};
test("a short true background trip and inactive-only interruptions never reset",()=>{
 const next=createForegroundHomeReset();
 assert.equal(next("inactive",0,context),false);assert.equal(next("active",55000,context),false);
 assert.equal(next("background",60000,context),false);assert.equal(next("active",89999,context),false);
});
test("an actual 30-second trip resets once even with duplicate native events",()=>{
 const next=createForegroundHomeReset();
 next("background",1000,context);next("background",20000,context);next("inactive",20500,context);
 assert.equal(next("active",31000,context),true);assert.equal(next("active",50000,context),false);
});
test("auth routes, guest sessions, different owners and intentional route changes are preserved",()=>{
 for(const change of [{owner:null},{owner:"another-owner"},{pathname:"/reset-password",routeVersion:2},{routeVersion:2},{pathname:"/dashboard"}]){
  const next=createForegroundHomeReset(),initial=change.pathname==="/dashboard"?{...context,...change}:context;
  next("background",1000,initial);assert.equal(next("active",40000,{...context,...change}),false);
 }
 for(const pathname of ["/auth/callback","/reset-password","/forgot-password","/choose-username","/sign-in","/","/messages","/hoopcam","/account/edit","/membership","/account/security","/teams/a/review"]){
  const next=createForegroundHomeReset(),current={...context,pathname};
  next("background",1000,current);assert.equal(next("active",40000,current),false);
 }
});
test("native warm reset is separate from cold handoff and retains the authentication lock",()=>{
 const layout=readFileSync(new URL("../app/_layout.tsx",import.meta.url),"utf8");
 const lock=readFileSync(new URL("../components/AppLock.tsx",import.meta.url),"utf8");
 assert.match(layout,/navigation\.resetRoot\(\{ index:0, routes:\[\{name:"dashboard"\}\] \}\)/);
 assert.match(layout,/Linking\.addEventListener\("url"/);
 assert.match(layout,/afterStartupFrame\(requestAnimationFrame,cancelAnimationFrame/);
 assert.match(layout,/useRef.*owner: null/);
 assert.match(layout,/blocked:hasPendingDestination\(\)\|\|foregroundHomeResetSuspended/);
 assert.match(layout,/destination \?\? primaryRouteAfterColdStart/);
 assert.match(lock,/lockScreenRequired\([^\n]+\) \|\| securityPending/);
 assert.match(lock,/warmSecurityCheck && !brandAuthSkeleton \? <ActivityIndicator/);
 assert.match(lock,/security.phase === "challenge"[^\n]*<MfaChallenge/);
});
test("cold resume after 30 seconds opens Home, but unknown timestamps do not discard a safe resume",()=>{
 const away=String(Date.UTC(2026,11,19));
 assert.equal(primaryRouteAfterColdStart("/feed",away,Number(away)+29_999),"/feed");
 assert.equal(primaryRouteAfterColdStart("/feed",away,Number(away)+30_000),"/dashboard");
 assert.equal(primaryRouteAfterColdStart("/feed",null,Number(away)+30_000),"/feed");
 assert.equal(primaryRouteAfterColdStart("/feed","invalid",Number(away)+30_000),"/feed");
 assert.equal(primaryRouteAfterColdStart("/hoopgroups/players",away,Number(away)+20_000),"/dashboard");
 for(const route of ["/search","/messages","/account","/reels","/hoopgroups"])assert.equal(primaryRouteAfterColdStart(route,away,Number(away)+29_999),route);
 for(const route of ["/messages?thread=secret","/account/security","/reset-password"])assert.equal(primaryRouteAfterColdStart(route,away,Number(away)+300_000),"/dashboard");
});

test("late handoffs, nested editor routes and in-flight compose snapshots stay put",()=>{
 assert.equal(sameForegroundHomeScope(context,{...context,blocked:true}),false);
 assert.equal(sameForegroundHomeScope(context,{...context,routeVersion:2}),false);
 assert.equal(sameForegroundHomeScope(context,{...context,owner:"other"}),false);
 const first=suspendForegroundHomeReset(),second=suspendForegroundHomeReset();
 assert.equal(foregroundHomeResetSuspended(),true);
 first();assert.equal(foregroundHomeResetSuspended(),true);
 second();assert.equal(foregroundHomeResetSuspended(),false);
 for(const [start,finish] of [[1000,999],[NaN,40000],[1000,Infinity]]){
  const next=createForegroundHomeReset();
  next("background",start,context);assert.equal(next("active",finish,context),false);
 }
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 assert.match(feed,/composerExpanded \|\| mediaMode \|\| commentPanel/);
 assert.match(feed,/return suspendForegroundHomeReset\(\)/);
});
