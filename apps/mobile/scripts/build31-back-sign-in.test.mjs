import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { feedDetailStackMotion } from "../src/native/feedDetailNavigation.ts";
const read = (path) => readFileSync(new URL(path,import.meta.url),"utf8");
test("explicit Sign In from Welcome replaces the welcome stack entry while guarded links retain their destination",()=>{
  const welcome=read("../app/index.tsx"), layout=read("../app/_layout.tsx");
  assert.match(welcome,/const openSignIn = \(\) => \{[\s\S]*?takeDestination\(\);\s*router\.replace\("\/sign-in"\)/);
  assert.equal((welcome.match(/onPress=\{openSignIn\}/g)||[]).length,2);
  assert.match(read("../app/sign-in.tsx"),/<Link href="\/" replace asChild>/);
  assert.match(layout,/rememberDestination\(pathname \+ [^\n]+\); router\.replace\("\/sign-in"\)/);
  for (const path of ["../app/sign-in.tsx","../app/auth/callback.tsx","../components/AppleSignIn.ios.tsx"])
    assert.match(read(path),/takeDestination\(\) \?\? "\/dashboard"/);
});
test("peer pushes can edge-pop on iOS without activating fullscreen swipe or changing Back precedence",()=>{
  const layout=read("../app/_layout.tsx");
  assert.match(layout,/gestureEnabled:\s*!entryRoutes\.has\(route\.name\) && route\.name !== "index" &&\s*\(Platform\.OS === "ios" \|\| !peerRoutes\.has\(route\.name\)\)/);
  assert.match(layout,/fullScreenGestureEnabled: false/);
  assert.match(layout,/const onBack = hasHistory \? \(\) => \{ if \(navigation\.isFocused\(\)\) navigation\.goBack\(\); \} : fallback/);
  assert.deepEqual(feedDetailStackMotion({}, "ios", false), {gestureEnabled:true,animation:"none"});
  assert.deepEqual(feedDetailStackMotion({focus:"1",post:"12345678-1234-1234-1234-123456789abc"},"ios",false), {gestureEnabled:true,animation:"default"});
  assert.deepEqual(feedDetailStackMotion({}, "android", false), {gestureEnabled:false,animation:"none"});
  assert.deepEqual(feedDetailStackMotion({}, "ios", true), {gestureEnabled:true,animation:"none"});
});
