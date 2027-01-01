import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyForegroundAbsence,createForegroundHomeReset,createForegroundReturn,foregroundHomeResetSuspended,sameForegroundScope,shouldRefreshOnForeground,suspendForegroundHomeReset,scheduleForegroundReconciliation} from "../src/native/foregroundReturn.ts";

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

test("only the affected owner refreshes; inside-window returns preserve the UI, at-window returns recompute",()=>{
 for(const [ms,refresh] of [[60_000,false],[119999,false],[120000,true],[20*60_000,true],[6*60*60_000,true]]){
  const next=createForegroundReturn();next("background",noon,context);
  const event=next("active",noon+ms,context);
  assert.equal(shouldRefreshOnForeground(event,context.owner),refresh);
  assert.equal(shouldRefreshOnForeground(event,"different"),false);
  assert.equal(shouldRefreshOnForeground(event,null),false);
 }
});

test("native entry point waits for settled navigation, keeps links first, and preserves the auth lock",()=>{
 const layout=readFileSync(new URL("../app/_layout.tsx",import.meta.url),"utf8");
 const lock=readFileSync(new URL("../components/AppLock.tsx",import.meta.url),"utf8");
 const badges=readFileSync(new URL("../src/native/NativeAlertsBadge.tsx",import.meta.url),"utf8");
 const unread=readFileSync(new URL("../src/native/useHoopChatUnread.ts",import.meta.url),"utf8");
 assert.doesNotMatch(layout,/backgroundTimestampKey/);
 assert.match(layout,/Linking\.addEventListener\("url"[\s\S]*?cancelRefresh\?/);
 assert.match(layout,/afterStartupFrame\(requestAnimationFrame, cancelAnimationFrame,[\s\S]*?sameForegroundScope\(current, snapshot\(\)\)[\s\S]*?DeviceEventEmitter\.emit\(FOREGROUND_RETURN_EVENT, event\)/);
 assert.match(layout,/destination \?\? "\/dashboard"/);
 assert.doesNotMatch(layout,/resumeRecord|takeResumeRecord|writeResumeRecord|AsyncStorage/);
 assert.doesNotMatch(layout,/last-primary-route|shouldReturnHomeOnForeground/);
 assert.match(lock,/lockScreenRequired\([^\n]+\) \|\| securityPending/);
 assert.match(lock,/security.phase === "challenge"[^\n]*<MfaChallenge/);
 assert.match(badges,/shouldRefreshOnForeground\(event,owner\)/);
 assert.match(unread,/shouldRefreshOnForeground\(event,owner\)/);
});

const feed = {owner:"synthetic",pathname:"/feed",routeVersion:1};
for (const [name, ms, change, expected] of [
  ["preserves route at 119,999ms",119999,{},false],
  ["returns Home at exactly two minutes",120000,{},true],
  ["returns Home after two minutes",120001,{},true],
  ["rejects backwards wall clock",-1,{},false],
  ["rejects invalid clock",Infinity,{},false],
  ["rejects owner switch",125000,{owner:"another-synthetic"},false],
  ["yields to link or route revision",125000,{routeVersion:2},false],
  ["yields to a pending intent",125000,{blocked:true},false],
  ["does not repeat after route already changed",125000,{pathname:"/dashboard"},false],
]) test(name,()=>{
  const count=createForegroundHomeReset();
  assert.equal(count("background",100,feed),false);
  assert.equal(count("active",100+ms,{...feed,...change}),expected);
  assert.equal(count("active",200000,feed),false);
});

for(const pathname of ["/messages","/account/privacy-center","/account/highlight-camera","/membership","/teams/abc123","/players/xyz-9"])
  test("normal route returns Home, including "+pathname,()=>{
    const count=createForegroundHomeReset(), scope={...feed,pathname};
    count("background",0,scope);
    assert.equal(count("active",130000,scope),true);
  });

for(const pathname of ["/auth/recovery","/sign-in","/"])
  test("reset still refuses auth or root route "+pathname,()=>{
    const count=createForegroundHomeReset(), scope={...feed,pathname};
    count("background",0,scope);
    assert.equal(count("active",130000,scope),false);
  });

test("reset on Home itself is the fresh-start refresh",()=>{
  const count=createForegroundHomeReset(), scope={...feed,pathname:"/dashboard"};
  count("background",0,scope);
  assert.equal(count("active",130000,scope),true);
});

test("inactive is not background, and duplicate background does not reset the timer",()=>{
  const count=createForegroundHomeReset();
  count("inactive",0,feed);
  assert.equal(count("active",60000,feed),false);
  count("inactive",100,feed);
  count("background",50000,feed);
  assert.equal(count("active",50000+119999,feed),false);
  count("background",180000,feed);
  count("background",190000,feed);
  assert.equal(count("active",300000,feed),true);
});
test("scope blocked at background cannot later reset",()=>{
  const count=createForegroundHomeReset();
  count("background",0,{...feed,blocked:true});
  assert.equal(count("active",130000,feed),false);
});
test("draft suspension survives overlapping screens",()=>{
  const a=suspendForegroundHomeReset(), b=suspendForegroundHomeReset();
  try {a(); assert.equal(foregroundHomeResetSuspended(),true);}
  finally {a();b();}
  assert.equal(foregroundHomeResetSuspended(),false);
});
test("quiet revalidation windows remain unchanged",()=>{
  const quiet=createForegroundReturn();
  quiet("background",0,feed);
  assert.equal(quiet("active",30000,feed).window,"short");
  quiet("background",30000,feed);
  assert.equal(quiet("active",360000,feed).window,"medium");
});
test("root keeps pending/delivered links and settles the navigation frame before reset",()=>{
  const root=readFileSync(new URL("../app/_layout.tsx",import.meta.url),"utf8");
  assert.match(root,/blocked: hasPendingDestination\(\)/);
  assert.doesNotMatch(root,/paramsKey !== "\{\}" \|\| foregroundHomeResetSuspended\(\)/);
  assert.match(root,/blocked: current.blocked \|\| foregroundHomeResetSuspended\(\)/);
  assert.match(root,/Linking\.addEventListener\("url",[\s\S]*?routeVersion: resumeState\.current\.routeVersion \+ 1[\s\S]*?cancelRefresh\?\.\(\)/);
  assert.match(root,/cancelRefresh = scheduleForegroundReconciliation[\s\S]*?afterStartupFrame[\s\S]*?sameForegroundScope\(resetScope, homeScope\(snapshot\(\)\)\)[\s\S]*?navigation\.resetRoot\(/);
  assert.match(root,/navigationReady: \(\) => navigation\.isReady\(\)/);
  assert.match(root,/watchdog = setTimeout\(finish, 250\)/);
  // The reset path also emits the return event, so badges and unread
  // recompute on a fresh start instead of carrying stale counts.
  assert.match(root,/navigation\.resetRoot\(\{ index: 0, routes: \[\{ name: "dashboard" \}\] \}\);[\s\S]*?DeviceEventEmitter\.emit\(FOREGROUND_RETURN_EVENT, event\)/);
});

test("genuine cold launch never persists or loads navigation; only active work can veto warm reset",()=>{
  const root=readFileSync(new URL("../app/_layout.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(root,/resumeRecord|takeResumeRecord|writeResumeRecord|AsyncStorage/);
  assert.match(root,/destination \?\? "\/dashboard"/);
  const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
  const cam=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
  const dm=readFileSync(new URL("../components/chat/DmConversation.tsx",import.meta.url),"utf8");
  assert.match(feed,/useForegroundHomeResetProtection\(Boolean\(mediaMode\|\|pollEnabled/);
  assert.match(cam,/useForegroundHomeResetProtection\(Boolean\(photo\|\|uri\|\|branded\|\|busy/);
  assert.match(dm,/useForegroundHomeResetProtection\(Boolean\(staged.length\|\|mediaBusy\|\|planLocked\|\|retryHeld/);
  const hook=readFileSync(new URL("../src/native/useForegroundHomeResetProtection.ts",import.meta.url),"utf8");
  assert.match(hook,/useFocusEffect\(useCallback\(\(\)=>protect\?suspendForegroundHomeReset\(\):undefined/);
});
test("midnight does not cause short-resume revalidation",()=>{
  const next=createForegroundReturn(), before=new Date(2026,11,25,23,59).getTime();
  next("background",before,context);
  const event=next("active",before+60000,context);
  assert.equal(event.window,"long");assert.equal(shouldRefreshOnForeground(event,context.owner),false);
});

function reconciliationFixture({ready=false,current=true,resetWanted=true,maxRetries=3}={}){
 const queue=[]; const calls=[];
 const schedule=run=>{const item={run,cancelled:false};queue.push(item);return()=>{item.cancelled=true;};};
 const cancel=scheduleForegroundReconciliation({schedule,retry:schedule,current:()=>current,wantsReset:()=>resetWanted,navigationReady:()=>ready,reset:()=>calls.push("reset"),refresh:()=>calls.push("refresh")},maxRetries);
 return {calls,cancel,ready:()=>{ready=true;},stale:()=>{current=false;},protect:()=>{resetWanted=false;},step:()=>{const item=queue.shift();if(item&&!item.cancelled)item.run();},pending:()=>queue.length};
}
test("resume waits for a navigator that registers after iOS becomes active",()=>{
 const f=reconciliationFixture();
 f.step();f.step();assert.deepEqual(f.calls,[]);f.ready();f.step();
 assert.deepEqual(f.calls,["reset","refresh"]);assert.equal(f.pending(),0);
});
test("new route, account or background cancels a delayed reset",()=>{
 for(const interrupt of ["stale","cancel"]){
  const f=reconciliationFixture();f.step();f[interrupt]();f.ready();f.step();
  assert.deepEqual(f.calls,[]);
 }
});
test("unsaved work appearing after scheduling vetoes reset but permits quiet refresh",()=>{
 const f=reconciliationFixture();f.step();f.protect();f.step();assert.deepEqual(f.calls,["refresh"]);
});
test("short return or unavailable navigator does not block quiet refresh indefinitely",()=>{
 const short=reconciliationFixture({resetWanted:false});short.step();assert.deepEqual(short.calls,["refresh"]);
 const delayed=reconciliationFixture({maxRetries:2});delayed.step();delayed.step();delayed.step();
 assert.deepEqual(delayed.calls,["refresh"]);assert.equal(delayed.pending(),0);
});
test("Home uses the same exact two-minute threshold, rather than the five-minute classification",()=>{
 const home=readFileSync(new URL("../components/HomeCourtside.tsx",import.meta.url),"utf8");
 assert.match(home,/DeviceEventEmitter\.addListener\(FOREGROUND_RETURN_EVENT,\(result:ForegroundReturn\)=>\{\s*if\(!shouldRefreshOnForeground\(result,uid\?\?null\)\)return/);
 const next=createForegroundReturn();next("background",noon,context);
 assert.equal(shouldRefreshOnForeground(next("active",noon+120000,context),context.owner),true);
});
