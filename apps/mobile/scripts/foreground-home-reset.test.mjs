import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyForegroundAbsence,createForegroundReturn,sameForegroundScope,shouldRefreshOnForeground,shouldReturnHomeOnForeground} from "../src/native/foregroundReturn.ts";

const context={owner:"fixture-owner",pathname:"/feed",routeVersion:1};
const noon=new Date(2026,11,19,12).getTime();

test("short includes all of minute five; medium includes exactly four hours",()=>{
 assert.deepEqual(classifyForegroundAbsence(noon,noon+5*60_000),{window:"short",newDay:false});
 assert.deepEqual(classifyForegroundAbsence(noon,noon+5*60_000+1),{window:"medium",newDay:false});
 assert.deepEqual(classifyForegroundAbsence(noon,noon+4*60*60_000),{window:"medium",newDay:false});
 assert.deepEqual(classifyForegroundAbsence(noon,noon+4*60*60_000+1),{window:"long",newDay:false});
 const before=new Date(2026,11,19,23,59).getTime(), after=new Date(2026,11,20,0,0).getTime();
 assert.deepEqual(classifyForegroundAbsence(before,after),{window:"long",newDay:true});
});

test("count the actual absence once, from lost foreground; ignore inactive-only interruptions",()=>{
 const next=createForegroundReturn();
 assert.equal(next("inactive",noon,context),null);
 assert.equal(next("active",noon+5*60_000,context),null);
 assert.equal(next("inactive",noon+10*60_000,context),null);
 assert.equal(next("background",noon+10*60_000+1000,context),null);
 assert.equal(next("background",noon+11*60_000,context),null);
 const event=next("active",noon+15*60_000+1,context);
 assert.deepEqual(event,{owner:context.owner,window:"medium",leftAt:noon+10*60_000,returnedAt:noon+15*60_000+1,newDay:false});
 assert.equal(next("active",noon+20*60_000,context),null);
});

test("late intents and changed navigation, account or clock do not act on stale scope",()=>{
 for(const scope of [{owner:null},{owner:"different"},{pathname:"/search"},{routeVersion:2},{blocked:true}]){
  const next=createForegroundReturn();
  next("background",noon,context);
  assert.equal(next("active",noon+20*60_000,{...context,...scope}),null);
 }
 for(const pathname of ["/","/sign-in","/auth/callback","/reset-password","/choose-username"]){
  assert.equal(sameForegroundScope({...context,pathname},{...context,pathname}),false);
 }
 for(const [leftAt,returnedAt] of [[noon,noon-1],[NaN,noon],[noon,Infinity],[noon,9e20]]){
  assert.equal(classifyForegroundAbsence(leftAt,returnedAt),null);
 }
});

test("only the affected owner receives a medium/long refresh; short returns preserve the UI",()=>{
 for(const [ms,refresh] of [[2*60_000,false],[20*60_000,true],[6*60*60_000,true]]){
  const next=createForegroundReturn();next("background",noon,context);
  const event=next("active",noon+ms,context);
  assert.equal(shouldRefreshOnForeground(event,context.owner),refresh);
  assert.equal(shouldRefreshOnForeground(event,"different"),false);
  assert.equal(shouldRefreshOnForeground(event,null),false);
 }
});

test("only same-owner idle browsing returns to Home at the 30-second boundary",()=>{
 const browsing={...context,pathname:"/search"};
 const event={owner:context.owner,window:"short",newDay:false,leftAt:noon,returnedAt:noon+30_000};
 assert.equal(shouldReturnHomeOnForeground({...event,returnedAt:noon+29_999},browsing),false);
 for(const pathname of ["/search","/teams","/players","/coaches","/leagues","/womens"]){
  assert.equal(shouldReturnHomeOnForeground(event,{...browsing,pathname}),true);
 }
 for(const pathname of ["/","/dashboard","/feed","/fan-feed","/hoopgroups","/messages","/account","/account/edit","/settings","/membership","/reels","/hoopcam","/teams/id","/player-market","/notifications","/reset-password","/auth/callback"]){
  assert.equal(shouldReturnHomeOnForeground(event,{...browsing,pathname}),false);
 }
 assert.equal(shouldReturnHomeOnForeground(event,{...browsing,owner:"other"}),false);
 assert.equal(shouldReturnHomeOnForeground(event,{...browsing,blocked:true}),false);
 assert.equal(shouldReturnHomeOnForeground({...event,returnedAt:Infinity},browsing),false);
});

test("native entry only redirects eligible browsing after route scope settles; auth lock remains",()=>{
 const layout=readFileSync(new URL("../app/_layout.tsx",import.meta.url),"utf8");
 const lock=readFileSync(new URL("../components/AppLock.tsx",import.meta.url),"utf8");
 const badges=readFileSync(new URL("../src/native/NativeAlertsBadge.tsx",import.meta.url),"utf8");
 const unread=readFileSync(new URL("../src/native/useHoopChatUnread.ts",import.meta.url),"utf8");
 assert.doesNotMatch(layout,/navigation\.resetRoot\(|backgroundTimestampKey/);
 assert.match(layout,/shouldReturnHomeOnForeground\(event, current\)[\s\S]*?resumeRouter\.current\.replace\("\/dashboard"\)/);
 assert.match(layout,/Linking\.addEventListener\("url"[\s\S]*?cancelRefresh\?/);
 assert.match(layout,/afterStartupFrame\(requestAnimationFrame, cancelAnimationFrame,[\s\S]*?sameForegroundScope\(current, snapshot\(\)\)[\s\S]*?DeviceEventEmitter\.emit\(FOREGROUND_RETURN_EVENT, event\)/);
 assert.match(layout,/!sessionReady \|\| session\.error \|\| session\.pendingSocialSignup \|\| !session\.userId \|\| pathname !== "\/"\) return;/);
 assert.match(layout,/const destination = takeDestination\(\);\s*router\.replace\(\(destination \?\? "\/dashboard"\)/);
 assert.doesNotMatch(layout,/last-primary-route|primaryRouteAfterColdStart/);
 assert.match(layout,/afterStartupFrame\(requestAnimationFrame, cancelAnimationFrame, \(\) => \{[\s\S]*?hideNativeSplash\(\);[\s\S]*?setFramePassed\(true\)/);
 assert.match(lock,/testID="warm-account-check"[\s\S]*?Checking your account/);
 assert.match(lock,/lockScreenRequired\([^\n]+\) \|\| securityPending/);
 assert.match(lock,/security.phase === "challenge"[^\n]*<MfaChallenge/);
 assert.match(badges,/shouldRefreshOnForeground\(event,owner\)/);
 assert.match(unread,/shouldRefreshOnForeground\(event,owner\)/);
});
