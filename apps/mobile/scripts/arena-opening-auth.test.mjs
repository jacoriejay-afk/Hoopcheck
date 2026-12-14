import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("native cold open decorates the existing startup gate without delaying readiness", () => {
  const opening = read("../components/AppOpening.native.tsx");
  const root = read("../app/_layout.tsx");
  const lock = read("../components/AppLock.tsx");
  assert.match(opening, /hasPlayedColdOpen/);
  assert.match(opening, /finished \|\| ready \|\| disabled \|\| reduced/);
  assert.match(opening, /pointerEvents="none"/);
  assert.match(opening, /accessibilityElementsHidden/);
  assert.match(opening, /FadeOut/);
  assert.match(opening, /clearTimeout\(deadline\)/);
  assert.match(opening, /if \(next !== "active"\) setFinished\(true\)/);
  assert.match(opening, /require\("\.\.\/assets\/launch-globe\.mp4"\)/);
  assert.match(lock, /<AppOpening ready=\{!bootstrapping \|\| Boolean\(recoveryMessage\)\} disabled=\{!openingEligible\}/);
  assert.match(root, /openingEligible=\{pathname === "\/" \|\| pathname === "\/dashboard"\}/);
  assert.match(root, /onLayout=\{hideNativeSplash\}/);
  assert.match(root, /startSplashHandoff\(Platform.OS !== "web"/);
  assert.match(root, /motion\.splashDeadline/);
  assert.match(root, /createSessionBootstrap/);
  assert.match(root, /SplashScreen\.hideAsync/);
  for (const map of ["../vercel.json", "../../../vercel.json"]) {
    assert.equal(JSON.parse(read(map)).git.deploymentEnabled["feature/build17-launch-polish"], false);
  }
});

test("login animation preserves Google OAuth, reset, destination and account-security flows", () => {
  const login=read("../app/sign-in.tsx");
  assert.match(login, /signInWithPassword/);
  assert.match(login, /signInWithOAuth/);
  assert.match(login, /provider: "google"/);
  assert.match(login, /skipBrowserRedirect: true/);
  assert.match(login, /recordFreshSignIn/);
  assert.match(login, /takeDestination/);
  assert.match(login, /\/forgot-password/);
  assert.match(login, /secureTextEntry=\{!showPassword\}/);
  assert.match(login, /accessibilityLabel=\{t\("email"\)\}/);
  assert.match(login, /accessibilityLabel=\{t\("password"\)\}/);
  assert.match(login, /accessibilityLabel=\{t\("continueGoogle"\)\}/);
  assert.match(login, /disabled=\{busy\}/);
  const layout=read("../app/_layout.tsx"); assert.match(layout,/animation: reduced \|\| peerRoutes\.has\(route\.name\) \? "none" : entryRoutes\.has\(route\.name\) \? "fade" : "slide_from_right"/); assert.doesNotMatch(login,/useSharedValue|withTiming/);
  assert.match(login, /<BrandLockup[^>]*ink=\{orangeIdentity\.headerInk\} monochrome\s*\/>/);
});

test("full sign-up and recovery contracts remain intact under new branding", () => {
  const signup=read("../app/sign-up.tsx");
  const recover=read("../app/forgot-password.tsx");
  const reset=read("../app/reset-password.tsx");
  assert.match(signup, /ACCOUNT_TYPES/);
  assert.match(signup, /validBirthdate/);
  assert.match(signup, /accepted/);
  assert.match(signup, /supabase\.auth\.signUp/);
  assert.match(recover, /resetPasswordForEmail/);
  assert.match(reset, /exchangeCodeForSession/);
  assert.match(reset, /hoopcheck\.recovery-password/);
  assert.doesNotMatch(reset, /supabase\.auth\.updateUser/);
  const guarded=read("../../../lib/auth/auth-intents.ts");
  assert.match(guarded, /hoopcheck\.recovery-password/);
  assert.match(guarded, /originalUpdate\(\{ password \}\)/);
  assert.match(signup,/<BrandLockup[^>]*monochrome\s*\/>/); for(const src of [recover,reset]) assert.match(src,/<BrandLogo\s*\/>/);
});
