import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("native cold open uses one stationary handoff without delaying readiness", () => {
  const opening = read("../components/AppOpening.native.tsx");
  const root = read("../app/_layout.tsx");
  const lock = read("../components/AppLock.tsx");
  assert.match(opening, /if \(ready\) return null/);
  assert.match(opening, /fadeDuration=\{0\}/);
  assert.doesNotMatch(opening, /setTimeout|useVideoPlayer|withRepeat/);
  assert.match(opening, /useMotionSetting/);
  assert.match(opening, /entering=\{reduced \|\| decorative \? undefined : logoReveal\}/);
  assert.match(lock, /<StartupHomeSkeleton \/>/);
  assert.doesNotMatch(lock, /<AppOpening/);
  assert.match(root, /<StartupHomeSkeleton decorative branded=\{!framePassed\} \/>/);
  assert.doesNotMatch(root, /exiting=|launchHandoff/);
  assert.match(root, /pointerEvents="none" accessibilityElementsHidden/);
  assert.match(root, /StartupWelcomeContext.Provider value=\{sessionReady && !signedIn && !session.error\}/);
  assert.match(root, /hideNativeSplash\(\);/);
  assert.match(root, /onLayout=\{onRootLayout\}/);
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
  const layout=read("../app/_layout.tsx"); assert.match(layout,/animation: reduced \|\| peerRoutes\.has\(route\.name\) \? "none" : entryRoutes\.has\(route\.name\) \? "slide_from_bottom" : Platform\.OS === "ios" \? "default" : "slide_from_right"/); assert.doesNotMatch(login,/useSharedValue|withTiming/);
  assert.match(login, /<BrandLockup[^>]*ink=\{theme\.foreground\} monochrome\s*\/>/);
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
