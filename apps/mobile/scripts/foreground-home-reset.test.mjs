import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {createForegroundHomeReset,createForegroundReturn,foregroundHomeResetSuspended,suspendForegroundHomeReset} from "../src/native/foregroundReturn.ts";

const feed = {owner:"synthetic",pathname:"/feed",routeVersion:1};
for (const [name, ms, change, expected] of [
  ["preserves route at 29,999ms",29999,{},false],
  ["returns Home at 30 seconds",30000,{},true],
  ["returns Home after 30 seconds",30001,{},true],
  ["rejects backwards wall clock",-1,{},false],
  ["rejects invalid clock",Infinity,{},false],
  ["rejects owner switch",45000,{owner:"another-synthetic"},false],
  ["yields to link or route revision",45000,{routeVersion:2},false],
  ["yields to a pending intent or suspension",45000,{blocked:true},false],
  ["does not repeat after route already changed",45000,{pathname:"/dashboard"},false],
]) test(name,()=>{
  const count=createForegroundHomeReset();
  assert.equal(count("background",100,feed),false);
  assert.equal(count("active",100+ms,{...feed,...change}),expected);
  assert.equal(count("active",200000,feed),false);
});

for(const pathname of ["/messages","/account/privacy-center","/account/highlight-camera","/auth/recovery","/dashboard","/"])
  test("preserves restricted or already-Home route "+pathname,()=>{
    const count=createForegroundHomeReset(), scope={...feed,pathname};
    count("background",0,scope);
    assert.equal(count("active",50000,scope),false);
  });

test("inactive is not background, and duplicate background does not reset the timer",()=>{
  const count=createForegroundHomeReset();
  count("inactive",0,feed);
  assert.equal(count("active",60000,feed),false);
  count("inactive",100,feed);
  count("background",50000,feed);
  assert.equal(count("active",79999,feed),false);
  count("background",80000,feed);
  count("background",90000,feed);
  assert.equal(count("active",110000,feed),true);
});
test("scope blocked at background cannot later reset",()=>{
  const count=createForegroundHomeReset();
  count("background",0,{...feed,blocked:true});
  assert.equal(count("active",50000,feed),false);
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
  assert.match(root,/paramsKey !== "\{\}" \|\| foregroundHomeResetSuspended\(\)/);
  assert.match(root,/Linking\.addEventListener\("url",[\s\S]*?routeVersion: resumeState\.current\.routeVersion \+ 1[\s\S]*?cancelRefresh\?\.\(\)/);
  assert.match(root,/cancelRefresh = afterStartupFrame[\s\S]*?sameForegroundScope\(resetScope, homeScope\(snapshot\(\)\)\)[\s\S]*?navigation\.resetRoot\(/);
});
