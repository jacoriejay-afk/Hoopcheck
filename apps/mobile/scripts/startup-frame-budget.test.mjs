import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { afterStartupFrame } from "../src/native/afterStartupFrame.ts";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

function frameQueue() {
  const pending = new Map();
  let id = 0;
  const request = callback => { pending.set(++id, callback); return id; };
  const cancel = key => pending.delete(key);
  function render() {
    const current = [...pending.values()];
    pending.clear();
    current.forEach(callback => callback());
  }
  return { request, cancel, render };
}

test("noncritical startup work waits two frames, with no arbitrary timer", () => {
  const queue = frameQueue();
  let seen = 0;
  afterStartupFrame(queue.request, queue.cancel, () => seen++);
  assert.equal(seen, 0);
  queue.render();
  assert.equal(seen, 0);
  queue.render();
  queue.render();
  assert.equal(seen, 1);
});

test("unmount before either frame drops all pending startup work", () => {
  for (const elapsed of [0, 1]) {
    const queue = frameQueue();
    const dispose = afterStartupFrame(queue.request, queue.cancel, () => assert.fail("stale startup work"));
    if (elapsed) queue.render();
    dispose();
    queue.render();
    queue.render();
  }
});

test("skeleton is neutral and the startup shield remains in place", () => {
  const skeleton = read("../components/StartupHomeSkeleton.tsx");
  const root = read("../app/_layout.tsx"), lock = read("../components/AppLock.tsx");
  assert.doesNotMatch(skeleton, /useNativeAccount|supabase|useEffect|ActivityIndicator|setTimeout/);
  assert.match(skeleton, /pointerEvents="none"/);
  assert.match(root, /<StartupHomeSkeleton decorative branded=\{!framePassed\} \/>/);
  assert.match(lock, /<Modal visible=\{true\}/);
  assert.match(lock, /<StartupHomeSkeleton \/>/);
  assert.match(lock, /brandAuthSkeleton \? <StartupHomeSkeleton branded \/>/);
  assert.doesNotMatch(lock, /<AppOpening/);
  assert.match(root, /const pushOwner = .*framePassed.*sessionReady.*!session.error.*!session.pendingSocialSignup/);
  assert.match(root, /<NativeChatPush owner=\{pushOwner\} \/>/);
  assert.match(root, /<NativeAdminPush owner=\{pushOwner\} \/>/);
});

test("directory cells keep list identity at the recycler, not in the row", () => {
  for (const file of ["../components/TeamDirectoryScreen.tsx", "../app/players.tsx"]) {
    const list = read(file);
    assert.match(list, /keyExtractor=\{item => item.id\}/);
    assert.doesNotMatch(list, /<DirectoryContextLink key=\{item.id\}/);
  }
  const avatar = read("../components/ProfileAvatar.tsx");
  assert.match(avatar, /<RemoteAvatar key=\{source\}/);
  assert.match(avatar, /recyclingKey=\{source\}/);
});

test("only the first native frame uses the static themed official mark", () => {
  const skeleton = read("../components/StartupHomeSkeleton.tsx"), root = read("../app/_layout.tsx");
  assert.match(skeleton, /require\("\.\.\/assets\/hoopcheck-mark\.png"\)/);
  assert.match(skeleton, /require\("\.\.\/assets\/hoopcheck-mark-light\.png"\)/);
  assert.match(skeleton, /backgroundColor: theme\.background/);
  assert.match(skeleton, /source=\{theme\.dark \? brightMark : darkInkMark\}/);
  const curtain = skeleton.slice(skeleton.indexOf('if (branded)'), skeleton.indexOf('const surface'));
  assert.match(curtain, /alignItems: "center", justifyContent: "center"/);
  assert.doesNotMatch(curtain, /wordmark|ActivityIndicator|Text|accessibilityRole="progressbar"/);
  const config = JSON.parse(read("../app.json"));
  const [, launch] = config.expo.plugins.find(item => Array.isArray(item) && item[0] === "expo-splash-screen");
  assert.equal(launch.image, "./assets/hoopcheck-mark.png");
  assert.equal(launch.imageWidth, 120);
  const asphalt = read("../src/native/asphaltPalette.ts").match(/background: "(#[0-9A-F]{6})"/i)[1];
  assert.equal(launch.backgroundColor, asphalt);
  assert.match(skeleton, /import \{ Image \} from "expo-image"/);
  assert.equal((skeleton.match(/transition=\{0\}/g) ?? []).length, 1);
  assert.doesNotMatch(skeleton, /https?:|Animated\.|requestAnimationFrame/);
  assert.doesNotMatch(root, /setReturnCover|resetOnReturn/);
  // The single Home reset is scoped to native foregrounding, not the branded boot frame.
  assert.equal((root.match(/navigation\.resetRoot\(/g) ?? []).length, 1);
  assert.match(root, /if \(shouldReset\) \{[\s\S]*?afterStartupFrame\([\s\S]*?AppState\.currentState !== "active"[\s\S]*?navigation\.resetRoot\(\{ index:0, routes:\[\{name:"dashboard"\}\] \}\)/);
  assert.equal((root.match(/<StartupHomeSkeleton decorative branded=\{!framePassed\} \/>/g) ?? []).length, 1);
});

test("startup cover reads the current route after initialization and tracks first boot in state", () => {
  const root = readFileSync(new URL("../app/_layout.tsx", import.meta.url), "utf8");
  const lock = readFileSync(new URL("../components/AppLock.tsx", import.meta.url), "utf8");
  assert.ok(root.indexOf("const pathname = usePathname();") >= 0);
  assert.match(lock, /const \[completedInitialBoot, setCompletedInitialBoot\] = useState\(!bootstrapping\)/);
  assert.match(lock, /if \(!bootstrapping && !completedInitialBoot\) setCompletedInitialBoot\(true\)/);
  assert.doesNotMatch(lock, /completedInitialBoot\.current/);
});
