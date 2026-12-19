import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createForegroundHomeReset} from "../src/native/foregroundHomeReset.ts";
const context={owner:"fixture-owner",pathname:"/feed",routeVersion:1};
test("a short true background trip and inactive-only interruptions never reset",()=>{
 const next=createForegroundHomeReset();
 assert.equal(next("inactive",0,context),false);assert.equal(next("active",55000,context),false);
 assert.equal(next("background",60000,context),false);assert.equal(next("active",89999,context),false);
});
test("a true 30-second trip resets once without extending on duplicate events",()=>{
 const next=createForegroundHomeReset();
 next("background",1000,context);next("background",20000,context);next("inactive",20500,context);
 assert.equal(next("active",31000,context),true);assert.equal(next("active",50000,context),false);
});
test("auth routes, guest sessions, different owners and intentional route changes are preserved",()=>{
 for(const change of [{owner:null},{owner:"another-owner"},{pathname:"/reset-password",routeVersion:2},{routeVersion:2},{pathname:"/dashboard"}]){
  const next=createForegroundHomeReset(),initial=change.pathname==="/dashboard"?{...context,...change}:context;
  next("background",1000,initial);assert.equal(next("active",40000,{...context,...change}),false);
 }
 for(const pathname of ["/auth/callback","/reset-password","/forgot-password","/choose-username","/sign-in","/"]){
  const next=createForegroundHomeReset(),current={...context,pathname};
  next("background",1000,current);assert.equal(next("active",40000,current),false);
 }
});
test("native resets only navigation and warm revalidation retains the authentication lock",()=>{
 const layout=readFileSync(new URL("../app/_layout.tsx",import.meta.url),"utf8");
 const lock=readFileSync(new URL("../components/AppLock.tsx",import.meta.url),"utf8");
 assert.match(layout,/if \(resetOnReturn\(state, Date.now\(\), current\)\) current.router.dismissTo\("\/dashboard"\)/);
 assert.match(lock,/lockScreenRequired\([^\n]+\) \|\| securityPending/);
 assert.match(lock,/warmSecurityCheck \? <ActivityIndicator/);
 assert.match(lock,/security.phase === "challenge"[^\n]*<MfaChallenge/);
});
