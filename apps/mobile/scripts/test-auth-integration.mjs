import { ordinaryRawEffects, rawEffectsFor, isRawEffectModule } from "./review-raw-effects-fixture.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
function compile(path, imports, globals = {}) {
  const js = ts.transpileModule(source(path), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const compiled = { exports: {} };
  new Function("require", "exports", "module", ...Object.keys(globals), js)(imports, compiled.exports, compiled, ...Object.values(globals));
  return compiled.exports;
}
function recoveryModule() {
  return compile("../../lib/auth/password-recovery.ts", name => { throw new Error(`Unexpected recovery dependency ${name}`); });
}
function linkDependency(name) {
  const local = {
    "./dataCorrection.ts": "src/native/dataCorrection.ts",
    "./supportTopic.ts": "src/native/supportTopic.ts",
    "./liveScheduleView.ts": "src/native/liveScheduleView.ts",
    "./hoopChatLink.ts": "src/native/hoopChatLink.ts",
    "../../../../lib/hoopgroups/private-group-notice-route.ts": "../../lib/hoopgroups/private-group-notice-route.ts",
    "../../../../lib/pre-sign/checks.ts": "../../lib/pre-sign/checks.ts",
  };
  if (Object.hasOwn(local,name)) return compile(local[name], dependency => { throw new Error(`Unexpected ${name} dependency ${dependency}`); });
  if (name === "../../../../lib/hoopreels/share-link.ts") return compile("../../lib/hoopreels/share-link.ts", dependency => {
    if (dependency === "./video-source.ts") return compile("../../lib/hoopreels/video-source.ts", child => { throw new Error(`Unexpected Reel video source dependency ${child}`); });
    throw new Error(`Unexpected Reel share dependency ${dependency}`);
  });
  if (name === "../../../../lib/auth/password-recovery.ts") return recoveryModule();
  throw new Error(`Unexpected link dependency ${name}`);
}
function nativeLinks() {
  return compile("src/native/deepLinks.ts", linkDependency);
}
function destinationFixture(runtime={mode:"ordinary",review:null}) {
  return compile("src/native/pendingDestination.ts", name => isRawEffectModule(name)?rawEffectsFor(runtime):name === "./deepLinks.ts" ? nativeLinks() : linkDependency(name));
}
const theme = { foreground: "#191820", radius: { control: 12 }, spacing: { lg: 16 }, roles: {}, entityHero: { background: "#111827", ink: "#FFFFFF", muted: "#E5E7EB" }, type: { display: {fontFamily:"HoopCheckDisplay"}, ui:{fontFamily:"System"}, navigationTitle:{fontFamily:"HoopCheckDisplay",fontSize:24}, caption:{} } };
function screen(path, { state = [], params = {}, segments = [], pathname = segments[0] === "index" ? "/" : "/" + segments.join("/"), configurationError = null, pendingDestination = null, fontsLoaded = true, supabase = {}, width = 393, fontScale = 1, platform = "ios", careerEnabled = false, careerStorage = new Map(), resumeStorage = new Map(), captchaToken, captchaError = false, darkTheme = false, showGuestWelcome = true, appearanceReady = true, appearanceError = "", now, reviewContext = null } = {}) {
  const calls = { push: [], replace: [], reset: [], foregroundReturns: [], alerts: [], oauthUrls: [], freshSignIns: 0, remembered: [], stateWrites: [], splashHold: 0, splashHide: 0 };
  const effects = [];
  const stateListeners = new Set();
  const linkListeners = new Set();
  const frames = new Map();
  let nextFrame = 0;
  const frameGlobals = {
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  const appState = { currentState:"active", addEventListener: (_event, listener) => {
    stateListeners.add(listener); return { remove: () => stateListeners.delete(listener) };
  } };
  const storage = path === "app/_layout.tsx" ? resumeStorage : careerStorage;
  let slot = 0;
  const router = { push: p => calls.push.push(p), replace: p => calls.replace.push(p) };
  const navigation = { isReady: () => true, getRootState: () => ({routeNames:["dashboard","feed"]}), resetRoot: value => calls.reset.push(value) };
  function Stack() {}
  Stack.Screen = "Screen";
  const imports = name => {
    if (name.endsWith("/native/readDeadline")) return { readWithDeadline: async read=>read() };
    if (name.endsWith("/native/rememberedEmailWrites")) return compile("src/native/rememberedEmailWrites.ts", dependency=>{
      if(dependency==="./readDeadline.ts")return {readWithDeadline:async read=>read()};
      if(dependency.endsWith("/lib/auth/remembered-accounts.ts"))return compile("../../lib/auth/remembered-accounts.ts",child=>{throw Error("Unexpected remembered email dependency "+child);});
      throw Error("Unexpected remembered email write dependency "+dependency);
    });
    if (name === "react") return { useRef: value => ({ current: value }), useState: initial => { const index = slot++; return [state[index] ?? initial, value => calls.stateWrites.push({ index, value })]; }, useEffect: f => effects.push(f), useLayoutEffect: f => f(), useCallback: f => f, useContext: () => showGuestWelcome };
    if (name === "react-native") return { useWindowDimensions: () => ({ width, fontScale, height: 852, scale: 3 }), AppState: appState, DeviceEventEmitter: { emit: (name,event) => calls.foregroundReturns.push([name,event]) }, Linking: { addEventListener: (_event, listener) => { linkListeners.add(listener); return { remove: () => linkListeners.delete(listener) }; } }, Platform: { OS: platform, select: options => options[platform] ?? options.default }, StyleSheet: { create: s => s, absoluteFill: {} }, Alert: { alert: (...args) => calls.alerts.push(args) }, AccessibilityInfo: { isReduceMotionEnabled: async () => false }, Image: "Image", ScrollView: "ScrollView", Text: "Text", TextInput: "TextInput", View: "View", Pressable: "Pressable", KeyboardAvoidingView: "KeyboardAvoidingView", ActivityIndicator: "ActivityIndicator" };
    if (name === "expo-router") return { Stack, Link: "Link", useRouter: () => router, useNavigationContainerRef: () => navigation, useLocalSearchParams: () => params, useGlobalSearchParams: () => params, useSegments: () => segments, usePathname: () => pathname };
    if (name === "expo-linking") return { createURL: p => `hoopcheck://${p}`, openURL: async url => calls.oauthUrls.push(url) };
    if (name === "expo-font") return { useFonts: () => [fontsLoaded, null] };
    if (name === "expo-status-bar") return { StatusBar: "StatusBar" };
    if (name === "react-native-safe-area-context") return { SafeAreaView: "SafeAreaView", SafeAreaProvider: "SafeAreaProvider" };
    if (name.endsWith("/NativeLanguageProvider")) return {NativeLanguageProvider:"NativeLanguageProvider",useNativeLanguage:()=>({language:"en",guestLanguage:"en",setGuestLanguage:()=>{}})};
    if (name.endsWith("/LanguagePicker")) return {LanguagePicker:"LanguagePicker"};
    if (name.endsWith("/mobile-copy/account-status-copy")) return compile("../../lib/mobile-copy/account-status-copy.ts", dependency => { throw Error("Unexpected account status dependency " + dependency); });
    if (name.endsWith("/languageCopy")) return compile("src/native/languageCopy.ts",dependency=>{throw Error("Unexpected language dependency "+dependency);});
    if (name.endsWith("/HoopCheckLoading")) return {HoopCheckLoading:"HoopCheckLoading"};
    if (name.endsWith("/theme")) return { useEntryTheme: () => ({...theme,dark:darkTheme}) };
    if (name === "expo-linear-gradient") return { LinearGradient: "LinearGradient" };
    if (name.endsWith("/ReferenceCourt")) return compile("components/ReferenceCourt.tsx", imports);
    if (name.endsWith("/native/haptics")) return {useHaptics:()=>()=>{}};
    if (name.endsWith("/featureCopy")) return { nativeFeatureText: (_, label) => label };
    if (name.endsWith("/native/playerProfiles")) return { canBrowsePlayers: () => false };
    if (name.endsWith("/HomeWelcomeBanner")) return {HomeWelcomeBanner:"HomeWelcomeBanner"};
    if (name.endsWith("/editorialType")) return { EditorialFontReady:{Provider:"EditorialFontReadyProvider"}, useEditorialType:()=>()=>({}) };
    if (name.endsWith("/AppText")) return { AppText: "Text" };
    if (name.endsWith("/BrandHeading")) return { BrandHeading: "BrandHeading", BrandFontReady: {Provider:"BrandFontReadyProvider"} };
    if (name.endsWith("/BrandLogo")) return { BrandLogo: "BrandLogo" };
    if (name.endsWith("/BrandLockup")) return { BrandLockup: "BrandLockup" };
    if (name.endsWith("/OrangeIdentityHeader")) return { OrangeIdentityHeader: "OrangeIdentityHeader", orangeIdentity: { header: "#F54B0B", lightBackground: "#FCF6EF", headerInk: "#FFFFFF", subnav: "#AD3106", controlBackground: "#862408" } };
    if (name === "react-native-svg") return { __esModule:true, default:"Svg", Path:"Path" };
    if (name.endsWith("/native/mainDock")) return compile("src/native/mainDock.ts", require);
    if (name.endsWith("/native/courtChrome")) return compile("src/native/courtChrome.ts", dependency => { throw new Error("Unexpected court chrome dependency " + dependency); });
    if (name.endsWith("/GlassSurface")) return { GlassSurface: "GlassSurface" };
    if (name.endsWith("/CourtsideHeroLight")) return { CourtsideHeroLight: "CourtsideHeroLight" };
    if (name.endsWith("/ArenaBrand")) return { ArenaBrand: "ArenaBrand" };
    if(isRawEffectModule(name))return rawEffectsFor({mode:reviewContext?"apple-review":"ordinary",review:reviewContext});
    if (name.endsWith("/lib/runtimeEnvironment")) return { nativeEnvironment: () => ({mode:reviewContext?"apple-review":"ordinary",review:reviewContext}) };
    if (name.endsWith("/auth/apple-review-context")) return compile("../../lib/auth/apple-review-context.ts",dependency=>{throw Error("Unexpected context dependency "+dependency)});
    if (name.endsWith("/NativeCaptcha")) return { useNativeCaptcha: () => ({ challenge: null, requestToken: async () => { if (captchaError) throw new Error("Security check cancelled"); return captchaToken; } }) };
    if (name.endsWith("/AppleSignIn")) return { __esModule: true, default: "AppleSignIn" };
    if (name.endsWith("/native/startupWelcome")) return {StartupWelcomeContext:{Provider:"StartupWelcomeProvider"}};
    if (name.endsWith("/StartupHomeSkeleton")) return { StartupHomeSkeleton: "StartupHomeSkeleton" };
    if (name.endsWith("/native/afterStartupFrame")) return compile("src/native/afterStartupFrame.ts", require);
    if (name.endsWith("/AppOpening")) return { AppOpening: "AppOpening" };
    if (name.endsWith("/CourtCardPress")) return { CourtCardPress: "Pressable" };
    if (name === "@expo/vector-icons") return { Ionicons: "Ionicons" };
    if (name === "react-native-reanimated") return { __esModule: true, default: { View: "AnimatedView" },
      Easing: { bezier: () => value => value }, Keyframe: class { duration() { return this; } },
      useSharedValue: initial => ({ get: () => initial, set() {} }),
      useAnimatedStyle: render => render(), withTiming: value => value };

    if (name.endsWith("/ExploreLinks")) return { ExploreLinks: "ExploreLinks" };
    if (name.endsWith("/game-schedule/release")) return compile("../../lib/game-schedule/release.ts", dependency => { throw Error("Unexpected schedule release dependency " + dependency); });
    if (name.endsWith("/primitives")) return { GlassCard: "GlassCard", Input: "Input", Button: "Button", SectionHeader: "SectionHeader" };
    if (name.endsWith("/supabase")) return { supabase, supabaseConfigurationError: configurationError };
    if (name.endsWith("/native/deepLinks")) return nativeLinks();
    if (name.endsWith("/native/reviewBack")) return compile("src/native/reviewBack.ts", dependency => { throw Error("Unexpected review Back dependency "+dependency); });
    if (name.endsWith("/native/foregroundReturn")) return compile("src/native/foregroundReturn.ts", dependency => { throw Error("Unexpected resume dependency "+dependency); });
    if (name.endsWith("/native/feedDetailNavigation")) return compile("src/native/feedDetailNavigation.ts",dependency=>{throw Error("Unexpected feed detail dependency "+dependency);});
    if (name.endsWith("/native/secondaryChrome")) return compile("src/native/secondaryChrome.ts", dependency => { throw new Error("Unexpected secondary chrome dependency " + dependency); });
    if (name.endsWith("/native/recoveryEmail")) return compile("src/native/recoveryEmail.ts", require);
    if (name.endsWith("/auth/password-recovery")) return recoveryModule();
    if (name.endsWith("/lib/auth/remembered-accounts")) return compile("../../lib/auth/remembered-accounts.ts", dependency=>{throw new Error("Unexpected account picker dependency "+dependency);});
    if (name.endsWith("/native/startupSplash")) return compile("src/native/startupSplash.ts", require);
    if (name.endsWith("/native/sessionBootstrap")) return { createSessionBootstrap: () => ({ retry() {}, dispose() {} }) };
    if (name.endsWith("/native/lockPolicy")) return { recordFreshSignIn: () => { calls.freshSignIns++; } };
    if (name.endsWith("/native/pendingDestination")) {
      // Use the actual persistence boundary, where the root's raw intent hints
      // are validated. Keep seeded callback destinations isolated per screen.
      const store = destinationFixture({mode:reviewContext?"apple-review":"ordinary",review:reviewContext});
      return { hasPendingDestination: () => typeof pendingDestination === "string" || store.hasPendingDestination(), takeDestination: () => (typeof pendingDestination === "function" ? pendingDestination() : pendingDestination) ?? store.takeDestination(), rememberDestination: value => {
        store.rememberDestination(value);
        const safe = store.takeDestination();
        if (safe) { calls.remembered.push(safe); store.rememberDestination(safe); }
      } };
    }
    if (name.endsWith("/native/careerClaims")) return { nativeCareerClaimsEnabled: careerEnabled };
    if (name.endsWith("/native/signup-membership")) return compile("src/native/signup-membership.ts", require);
    if (name.endsWith("/native/careerSignup")) return compile("src/native/careerSignup.ts", require);
    if (name.endsWith("/native/socialSignup")) return compile("src/native/socialSignup.ts", require);
    if (name === "../src/lib/scopedAsyncStorage") return { __esModule: true, default: { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => { storage.set(key, value); }, removeItem: async key => { storage.delete(key); } } };
    if (name === "react-native-gesture-handler") return { GestureHandlerRootView: "GestureHandlerRootView" };
    if (name === "@gorhom/bottom-sheet") return { BottomSheetModalProvider: "BottomSheetModalProvider" };
    if (name === "expo-splash-screen") return { preventAutoHideAsync: async () => { calls.splashHold++; }, setOptions: () => {}, hideAsync: async () => { calls.splashHide++; } };
    if (name.endsWith("/native/storekit")) return { StoreKitProvider: "StoreKitProvider" };
    if (name.endsWith("/native/mfa")) return { MfaSessionProvider: "MfaSessionProvider" };
    if (name.endsWith("/native/preferences")) return { DevicePreferences: "DevicePreferences", useDevicePreferences: () => ({ ready: appearanceReady, restoreError: appearanceError }) };
    if (name.endsWith("/native/drafts")) return { NativeDraftProvider: "NativeDraftProvider" };
    if (name.endsWith("/native/HomeCourtCache")) return { HomeCourtCacheProvider: "HomeCourtCacheProvider" };
    if (name.endsWith("/native/NativeAlertsBadge")) return { NativeAlertsBadgeProvider: "NativeAlertsBadgeProvider" };
    if (name.endsWith("/OrangeIdentityHeader")) return { OrangeIdentityHeader: "OrangeIdentityHeader" };
    if (name.endsWith("/editorialType")) return { EditorialFontReady: "EditorialFontReady" };
    if (name.endsWith("/native/useNativeAccount")) return { NativeAccountProvider: "NativeAccountProvider", useNativeAccount: () => ({ account: null }) };
    if (name.endsWith("/native/network")) return { NetworkProvider: "NetworkProvider" };
      if (name.endsWith("/nativeChatPush")) return { NativeChatPush: () => null };
    if (name.endsWith("/nativeAdminPush")) return { NativeAdminPush: () => null };
    if (name === "../components/TipOffChromeMotion") return { TipOffChromeClock: ({children}) => children };
    if (name.endsWith("/motion/Provider")) return { MotionProvider: "MotionProvider", useMotionSetting: () => true };
    if (name.endsWith("/motion/config")) return { motion: { logo: 300, shortFade: 100, splashDeadline: 2000 } };
    if (name.endsWith("/native/telemetry")) return { traceFlow: (_, fn) => fn(), Sentry: { wrap: component => component } };
    if (name.endsWith("/Onboarding")) return { Onboarding: "Onboarding" };
    if (name.endsWith("/PublicSystemLinks")) return { PublicSystemNavigation: "PublicSystemNavigation" };
    if (name.endsWith("/AppLock")) return { AppLock: "AppLock" };
    if (name.endsWith("/NativePageHeader")) return { NativePageHeader: "NativePageHeader" };
    if (name.endsWith("/TabBar")) return { TabBar: "TabBar" };
    if (name.endsWith("/supportTopic")) return { supportTopic: value => value === "scam" ? value : null };
    if (/\.(png|ttf|webp)$/.test(name)) return 1;
    return require(name);
  };
  const Component = compile(path, imports, { ...frameGlobals, ...(now ? { Date: class extends Date { static now() { return now(); } } } : {}) }).default;
  const tree = Component();
  function nodes(node) {
    if (!node || typeof node !== "object") return [];
    const children = ["RootLayout", "ExploreDirectoryLink", "ReferenceCategories", "ReferenceSearchField"].includes(node.type?.name) ? node.type(node.props) : node.props?.children;
    return [node, ...[children].flat(Infinity).flatMap(nodes)];
  }
  return { calls, effects, nodes: nodes(tree),
    appState: value => { appState.currentState=value; stateListeners.forEach(listener => listener(value)); },
    incomingLink: () => linkListeners.forEach(listener => listener({ url: "https://hoopcheck.online/teams/fixture" })),
    advanceFrame: () => { const fifo=[...frames.values()]; frames.clear(); fifo.forEach(callback=>callback()); },
  };
}
const profile = username => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { username } }) }) }) }) });

test("native startup never mounts the guest welcome while the signed-in route is settling", () => {
  const landing = screen("app/index.tsx", { showGuestWelcome: false });
  assert.ok(landing.nodes.some(n => n.type === "StartupHomeSkeleton"));
  assert.ok(!landing.nodes.some(n => n.type === "Button"));
  const root = screen("app/_layout.tsx", { state: [{ ready: true, userId: "owner", error: null }], segments: ["index"] });
  assert.equal(root.nodes.find(n => n.type === "StartupWelcomeProvider")?.props.value, false);
  const guest = screen("app/_layout.tsx", { state: [{ ready: true, userId: null, error: null }], segments: ["index"] });
  assert.equal(guest.nodes.find(n => n.type === "StartupWelcomeProvider")?.props.value, true);
  assert.doesNotMatch(source("components/AppLock.tsx"), /<AppOpening/);
  assert.doesNotMatch(source("app/_layout.tsx"), /exiting=\{/);
});

test("explicit Welcome sign-in replaces the guest route and consumes stale pending navigation", () => {
  for (const entry of ["button", "header"]) {
    let pending = "/teams/fixture";
    let consumed = 0;
    const f = screen("app/index.tsx", { pendingDestination: () => {
      const previous = pending;
      pending = null;
      consumed++;
      return previous;
    } });
    const buttons = f.nodes.filter(n => n.type === "Button" && ["Sign in", "Create an account"].includes(n.props.children));
    assert.equal(buttons.length, 2);
    const signIn = entry === "button" ? buttons.find(b => b.props.children === "Sign in")
      : f.nodes.find(n => n.type === "Pressable" && n.props.accessibilityLabel === "Sign in");
    assert.ok(signIn);
    signIn.props.onPress();
    assert.equal(pending, null);
    assert.equal(consumed, 1);
    assert.deepEqual(f.calls.replace, ["/sign-in"]);
    assert.deepEqual(f.calls.push, []);
    buttons.find(b => b.props.children === "Create an account").props.onPress();
    assert.deepEqual(f.calls.push, ["/sign-up"]);
    assert.ok(f.nodes.some(n => n.props.accessibilityRole === "header"));
  }
});

test("welcome keeps usable search and account actions on small screens and at large text sizes", () => {
  for (const [width, fontScale, expected] of [[393, 1, "row"], [320, 1, "row"], [393, 1.6, "column"], [768, 1, "row"]]) {
    const f = screen("app/index.tsx", { width, fontScale, state: ["  basketball  "] });
    const search = f.nodes.find(n => n.type === "TextInput" && n.props.accessibilityLabel === "Search basketball directory");
    const searchButton = f.nodes.find(n => n.type === "Pressable" && n.props.accessibilityLabel === "Search");
    const accountRow = f.nodes.find(n => n.type === "View" && [n.props.children].flat().some(child => child?.type === "Button" && child.props.children === "Create an account"));
    assert.equal(accountRow.props.style.flexDirection, expected);
    assert.ok(search.props.style.minHeight >= 44);
    assert.ok(searchButton.props.style({ pressed: false }).height >= 44);
    search.props.onSubmitEditing();
    searchButton.props.onPress();
    assert.deepEqual(f.calls.push, [
      { pathname: "/search", params: { q: "basketball" } },
      { pathname: "/search", params: { q: "basketball" } },
    ]);
    const appearance = f.nodes.find(n => n.props.testID === "welcome-appearance");
    assert.ok(appearance.props.style.minHeight >= 44);
    appearance.props.onPress();
    const shortcuts = f.nodes.filter(n => n.type === "Pressable" && [n.props.children].flat().some(child => child?.type === "Text" && ["Game Schedule", "Pre-sign check"].includes(child.props.children)));
    const {gameSchedulePublished}=compile("../../lib/game-schedule/release.ts",dependency=>{throw Error("Unexpected schedule release dependency "+dependency);});
    assert.equal(shortcuts.length, gameSchedulePublished ? 2 : 1);
    shortcuts.forEach(n => n.props.onPress());
    assert.deepEqual(f.calls.push.slice(2), ["/appearance", ...(gameSchedulePublished ? ["/fan-live"] : []), "/pre-sign"]);
    assert.ok(shortcuts.every(n => n.props.style({ pressed: false }).minHeight >= 44));
  }
});

test("password sign-in normalizes email and retains profile destination selection", async () => {
  for (const [username, destination] of [["player", "/dashboard"], ["", "/choose-username"]]) {
    const requests = [];
    const f = screen("app/sign-in.tsx", { state: [" Player@Example.com ", "password"], supabase: {
      ...profile(username), auth: { signInWithPassword: async args => { requests.push(args); return { data: { user: { id: "user" } }, error: null }; } },
    } });
    await f.nodes.find(n => n.type === "Button" && !n.props.secondary).props.onPress();
    assert.deepEqual(requests, [{ email: "player@example.com", password: "password" }]);
    assert.deepEqual(f.calls.replace, [destination]);
    assert.ok(f.nodes.some(n => n.type === "Input" && n.props.secureTextEntry));
  }
});

test("remembering an account is opt-in and stores only the normalized email after successful password authentication", async () => {
  const storage = new Map();
  const f = screen("app/sign-in.tsx",{state:[" Player@Example.com ","password",false,false,true],careerStorage:storage,supabase:{...profile("player"),auth:{signInWithPassword:async()=>({data:{user:{id:"user"}},error:null})}}});
  await f.nodes.find(n=>n.type==="Button"&&!n.props.secondary).props.onPress();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(JSON.parse(storage.get("hoopcheck.remembered-emails.v1")),["player@example.com"]);
  const rejected = screen("app/sign-in.tsx",{state:["other@example.com","password",false,false,true],careerStorage:storage,supabase:{auth:{signInWithPassword:async()=>({error:new Error("Rejected")})}}});
  await rejected.nodes.find(n=>n.type==="Button"&&!n.props.secondary).props.onPress();
  assert.deepEqual(JSON.parse(storage.get("hoopcheck.remembered-emails.v1")),["player@example.com"]);
});

test("current-team signup handoff preserves role, exact identity and pending links independently of past-team claims", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const otherId = "22222222-2222-4222-8222-222222222222";
  const key = "hoopcheck:career-signup:v1:" + id;
  const setupRoute = { pathname: "/account/career-history", params: { setup: "1" } };
  for (const [careerEnabled, role, sessionId, pendingDestination, expected, consumed] of [
    [true, "player", id, null, setupRoute, true],
    [true, "player", id, "/teams/fixture", "/teams/fixture", true],
    [true, "player", otherId, null, null, true],
    [false, "player", id, null, setupRoute, true],
    [false, "player", id, "/teams/fixture", "/teams/fixture", true],
    [false, "player", otherId, null, null, true],
    [true, "fan", id, null, "/dashboard", false],
    [false, "fan", id, null, "/dashboard", false],
  ]) {
    const careerStorage = new Map([[key, String(Date.now())]]);
    const f = screen("app/sign-in.tsx", {
      careerEnabled, careerStorage, pendingDestination,
      state: ["player@example.com", "password"],
      supabase: {
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { username: "fixture", account_type: role } }) }) }) }),
        auth: { signInWithPassword: async () => ({ data: { user: { id } }, error: null }),
          getSession: async () => ({ data: { session: { user: { id: sessionId } } } }) },
      },
    });
    await f.nodes.find(n => n.type === "Button" && !n.props.secondary).props.onPress();
    assert.deepEqual(f.calls.replace, expected ? [expected] : []);
    assert.equal(careerStorage.has(key), !consumed);
    assert.deepEqual(f.calls.alerts, []);
  }
});

test("Google sign-in keeps the native PKCE callback and opens only a returned OAuth URL", async () => {
  const requests = [];
  const f = screen("app/sign-in.tsx", { supabase: { auth: { signInWithOAuth: async args => { requests.push(args); return { data: { url: "https://provider.invalid/authorize" }, error: null }; } } } });
  await f.nodes.find(n => n.type === "Button" && n.props.secondary).props.onPress();
  assert.deepEqual(requests, [{ provider: "google", options: { redirectTo: "hoopcheck://auth/callback", skipBrowserRedirect: true } }]);
  assert.deepEqual(f.calls.oauthUrls, ["https://provider.invalid/authorize"]);
});

test("invalid build configuration blocks both sign-in methods before any auth request", async () => {
  const f = screen("app/sign-in.tsx", { configurationError: "Invalid Supabase URL", state: ["player@example.com", "password"] });
  for (const button of f.nodes.filter(n => n.type === "Button")) await button.props.onPress();
  assert.equal(f.calls.alerts.length, 2);
  assert.ok(f.calls.alerts.every(a => a[0] === "Setup required"));
  assert.deepEqual(f.calls.oauthUrls, []);
  assert.deepEqual(f.calls.replace, []);
});

test("native recovery requests an HTTPS browser fallback and gives generic resend feedback", async () => {
  const requests = [];
  const f = screen("app/forgot-password.tsx", { state: [" Player@Example.com "], supabase: { auth: {
    resetPasswordForEmail: async (...args) => { requests.push(args); return { error: { code: "user_not_found" } }; },
  } } });
  const send = f.nodes.find(n => n.type === "Button");
  await send.props.onPress();
  await send.props.onPress();
  assert.deepEqual(requests, [["player@example.com", { redirectTo: "https://hoopcheck.online/recover-password" }]]);
  const feedback = f.calls.stateWrites.map(write => write.value).filter(value => typeof value === "string" && value);
  assert.match(feedback[0], /If there’s an account/);
  assert.match(feedback[1], /Wait one minute/);
  assert.deepEqual(f.calls.alerts, []);
});

test("the actual entry lays out before fonts and hands off without opening the auth gate", async () => {
  for (const platform of ["ios", "android", "web"]) {
    const f = screen("app/_layout.tsx", { platform, fontsLoaded: false,
      segments: ["account"], pathname: "/account", state: [{ ready: false, userId: null, error: null }] });
    const root = f.nodes.find(node => node.type === "GestureHandlerRootView");
    const lock = f.nodes.find(node => node.type === "AppLock");
    assert.ok(root, "root stays mounted before font load");
    assert.equal(lock.props.authReady, false);
    assert.equal(f.calls.splashHold, platform === "web" ? 0 : 1);
    assert.equal(f.calls.splashHide, 0);
    root.props.onLayout();
    assert.equal(f.calls.splashHide, 0, "root layout does not hide before the React frame");
    const laidOut = screen("app/_layout.tsx", { platform, fontsLoaded: false,
      segments: ["account"], pathname: "/account", state: [{ ready: false, userId: null, error: null }, true] });
    laidOut.effects[0]();
    laidOut.advanceFrame();
    assert.equal(laidOut.calls.splashHide, 0);
    laidOut.advanceFrame();
    assert.equal(laidOut.calls.splashHide, platform === "web" ? 0 : 1);
    f.effects.at(-1)();
    assert.deepEqual(f.calls.replace, [], "an unresolved session does not navigate");
    await Promise.resolve();
  }
});

test("native appearance restore waits for themed frame but never opens unresolved auth", () => {
  for (const [appearanceReady, appearanceError, expectedHide] of [[false, "", 0], [true, "", 1], [false, "unavailable", 1]]) {
    const f=screen("app/_layout.tsx",{platform:"ios",fontsLoaded:false,appearanceReady,appearanceError,segments:["account"],pathname:"/account",state:[{ready:false,userId:null,error:null},true]});
    assert.equal(f.nodes.find(node=>node.type==="AppLock").props.authReady,false);
    f.effects[0]();
    f.advanceFrame();f.advanceFrame();
    assert.equal(f.calls.splashHide,expectedHide);
    f.effects.at(-1)();
    assert.deepEqual(f.calls.replace,[]);
  }
});

test("layout does not interrupt callback exchange, but retains protected-route redirects", async () => {
  for (const [segments, signedIn, expected] of [
    [["auth", "callback"], true, []], [["auth", "callback"], false, []],
    [["reset-password"], true, []], [["sign-in"], true, []],
    [["dashboard"], false, ["/sign-in"]],
    [["account/verification"], true, []],
    [["account/verification"], false, ["/sign-in"]],
    [[], true, ["/dashboard"]],
    [["index"], true, ["/dashboard"]],
  ]) {
    const f = screen("app/_layout.tsx", { state: [{ ready: true, userId: signedIn ? "user" : null, error: null }], segments });
    f.effects.at(-2)();
    f.effects.at(-1)();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.calls.replace, expected);
  }
});

test("cold native Home never waits for saved-route storage and honors a pending destination", () => {
  const owner={ready:true,userId:"first",error:null};
  const storage={get(){throw Error("cold launch read storage");},set(){throw Error("cold launch wrote storage");}};
  for(const [pendingDestination,expected] of [[null,"/dashboard"],["/teams","/teams"]]){
    const f=screen("app/_layout.tsx",{state:[owner],segments:["index"],pendingDestination,resumeStorage:storage});
    f.effects.at(-2)();
    assert.deepEqual(f.calls.replace,[expected]);
  }
});

test("native warm windows preserve short stack, reset normal routes and honor incoming links", async () => {
  const state = [{ready:true,userId:"first",error:null}];
  const resumeStorage = new Map([["hoopcheck:last-primary-route:first","/feed"]]);
  let clock = new Date(2026,11,19,9).getTime();
  const options = {state,resumeStorage,now:()=>clock};
  const warm = screen("app/_layout.tsx",{...options,segments:["messages"]});
  warm.effects.forEach(effect=>effect());
  for (const [absence,window] of [[119999,"short"],[5*60_000+1,"medium"],[6*60*60_000,"long"]]) {
    warm.appState("background");
    clock += absence;
    warm.appState("active");
    warm.advanceFrame();warm.advanceFrame();
    assert.equal(warm.calls.foregroundReturns.at(-1)[0],"hoopcheck:foreground-return");
    assert.equal(warm.calls.foregroundReturns.at(-1)[1].window,window);
    assert.equal(warm.calls.foregroundReturns.at(-1)[1].owner,"first");
    assert.equal(warm.calls.reset.length,absence>=120000?warm.calls.foregroundReturns.length-1:0);
    assert.deepEqual(warm.calls.replace,[]);
    assert.deepEqual(warm.calls.push,[]);
  }
  assert.equal(warm.calls.foregroundReturns.length,3);
  warm.appState("background");clock+=6*60_000;warm.appState("active");
  warm.advanceFrame();warm.incomingLink();warm.advanceFrame();
  assert.equal(warm.calls.foregroundReturns.length,3,"a late link cancels deferred revalidation, not the navigation stack");
  assert.deepEqual([...resumeStorage],[["hoopcheck:last-primary-route:first","/feed"]]);
  const cold = screen("app/_layout.tsx",{...options,segments:["index"]});
  cold.effects.at(-2)();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(cold.calls.replace,["/dashboard"]);
});

test("normal native Feed returns home at 120 seconds only after pending link checks", () => {
  const state=[{ready:true,userId:"first",error:null}];
  const warm=(params={})=>{
    let clock=100_000;
    const f=screen("app/_layout.tsx",{state,segments:["feed"],params,now:()=>clock});
    f.effects.forEach(effect=>effect());
    const resume=ms=>{f.appState("background");clock+=ms;f.appState("active");};
    return {f,resume};
  };
  {
    const {f,resume}=warm();
    resume(119_999);f.advanceFrame();f.advanceFrame();
    assert.deepEqual(f.calls.reset,[]);
    assert.equal(f.calls.foregroundReturns.at(-1)[1].window,"short");
    resume(120_000);f.advanceFrame();
    assert.deepEqual(f.calls.reset,[]);
    f.advanceFrame();
    assert.deepEqual(f.calls.reset,[{index:0,routes:[{name:"dashboard"}]}]);
    assert.equal(f.calls.foregroundReturns.length,2);
  }
  {
    const {f,resume}=warm();
    resume(120_000);f.advanceFrame();f.incomingLink();f.advanceFrame();
    assert.deepEqual(f.calls.reset,[]);
    assert.deepEqual(f.calls.foregroundReturns,[]);
  }
  {
    const {f,resume}=warm({post:"8cb74936-34e8-492a-b777-b6fa355308c6"});
    resume(120_000);f.advanceFrame();f.advanceFrame();
    assert.deepEqual(f.calls.reset,[{index:0,routes:[{name:"dashboard"}]}],"a settled parameter is not a pending incoming destination");
  }
});

test("root guards follow the current pathname while router segments settle", () => {
  const pending = { ready: true, userId: "pending", error: null, pendingSocialSignup: true };
  const recovery = screen("app/_layout.tsx", { state: [pending], segments: ["dashboard"], pathname: "/reset-password" });
  recovery.effects.at(-1)();
  assert.deepEqual(recovery.calls.replace, []);
  const protectedRoute = screen("app/_layout.tsx", { state: [{ ready: true, userId: null, error: null }], segments: ["auth", "callback"], pathname: "/dashboard" });
  protectedRoute.effects.at(-1)();
  assert.deepEqual(protectedRoute.calls.replace, ["/sign-in"]);
});

test("native Arena chrome keeps a legible status bar and respects real Back history", () => {
  const f=screen("app/_layout.tsx", {
    state:[{ready:true,userId:"user",error:null}], segments:["womens","[id]"], pathname:"/womens/club-123",
  });
  assert.equal(f.nodes.find(node=>node.type==="StatusBar").props.style,"dark");
  const dark=screen("app/_layout.tsx",{state:[{ready:true,userId:"user",error:null}],segments:["womens","[id]"],pathname:"/womens/club-123",darkTheme:true});
  assert.equal(dark.nodes.find(node=>node.type==="StatusBar").props.style,"light");
  const stack=f.nodes.find(node=>typeof node.props?.screenOptions==="function");
  const route={name:"womens/[id]"};
  const header=stack.props.screenOptions({route}).header;
  let historyBack=0, hasHistory=true, focused=true;
  const navigation={canGoBack:()=>hasHistory,isFocused:()=>focused,goBack:()=>historyBack++},options={title:"Team profile"};
  header({navigation,options,route,back:{title:"Directory"}}).props.onBack();
  header({navigation,options,route,back:undefined}).props.onBack();
  assert.equal(historyBack,2);
  assert.deepEqual(f.calls.replace,[]);
  focused=false;
  header({navigation,options,route,back:{title:"Directory"}}).props.onBack();
  assert.equal(historyBack,2);
  hasHistory=false;
  header({navigation,options,route,back:undefined}).props.onBack();
  assert.deepEqual(f.calls.replace,[]);
  focused=true;
  header({navigation,options,route,back:undefined}).props.onBack();
  assert.deepEqual(f.calls.replace,["/womens"]);
});

test("callback exchanges its code and selects the correct authenticated destination", async () => {
  for (const [username, destination] of [["player", "/dashboard"], ["", "/choose-username"]]) {
    const codes = [];
    const f = screen("app/auth/callback.tsx", { params: { code: "pkce-code" }, supabase: {
      ...profile(username), auth: { exchangeCodeForSession: async code => { codes.push(code); return { data: { user: { id: "user" } }, error: null }; } },
    } });
    f.effects[0]();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(codes, ["pkce-code"]);
    assert.deepEqual(f.calls.replace, [destination]);
  }
});

test("denied, missing-code and misconfigured callbacks never exchange or redirect", async () => {
  for (const options of [{ params: {} }, { params: { code: "code", error_description: "denied" } }, { params: { code: "code" }, configurationError: "Invalid URL" }]) {
    let exchanged = false;
    const f = screen("app/auth/callback.tsx", { ...options, supabase: { auth: { exchangeCodeForSession: async () => { exchanged = true; } } } });
    f.effects[0]();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(exchanged, false);
    assert.deepEqual(f.calls.replace, []);
  }
});


test("OS callback URL reaches native PKCE exchange rather than browser handoff", async () => {
  const links = nativeLinks();
  const intent = compile("app/+native-intent.tsx", name => {
    if(isRawEffectModule(name))return ordinaryRawEffects;
    assert.equal(name, "../src/native/deepLinks"); return links;
  });
  const destination = intent.redirectSystemPath({ path: "hoopcheck://auth/callback?code=fixture-code", initial: true });
  assert.equal(destination.split("?")[0], "/auth/callback");
  const params = Object.fromEntries(new URL(destination, "https://fixture.example").searchParams);
  const codes = [];
  const f = screen("app/auth/callback.tsx", { params, supabase: {
    ...profile("fixture"), auth: { exchangeCodeForSession: async code => { codes.push(code); return { data: { user: { id: "user" } }, error: null }; } },
  } });
  f.effects[0](); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(codes, ["fixture-code"]);
  assert.deepEqual(f.calls.replace, ["/dashboard"]);
});


test("OAuth callback honors the pending destination after a verified fresh sign-in", async () => {
  const f = screen("app/auth/callback.tsx", { params: { code: "fixture-code" }, pendingDestination: "/teams/fixture", supabase: {
    ...profile("fixture"), auth: { exchangeCodeForSession: async () => ({ data: { user: { id: "user" } }, error: null }) },
  } });
  f.effects[0](); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.calls.replace, ["/teams/fixture"]);
  assert.equal(f.calls.freshSignIns, 1);
});

test("a provider error without description never exchanges a supplied code", async () => {
  let exchanged = false;
  const f = screen("app/auth/callback.tsx", { params: { code: "fixture", error: "access_denied" }, supabase: { auth: { exchangeCodeForSession: async () => { exchanged = true; } } } });
  f.effects[0](); await new Promise(resolve => setImmediate(resolve));
  assert.equal(exchanged, false);
  assert.equal(f.calls.freshSignIns, 0);
});

test("OAuth exchange screen does not trigger app lock before fresh sign-in is recorded", () => {
  for (const [segments, expected] of [[["auth", "callback"], false], [["dashboard"], true]]) {
    const f = screen("app/_layout.tsx", { state: [{ ready: true, userId: "user", error: null }], segments });
    assert.equal(f.nodes.find(node => node.type === "AppLock").props.protectedScreen, expected);
  }
});

test("public recovery screens never trigger onboarding or pending signup redirects", () => {
  for (const route of ["forgot-password", "reset-password"]) {
    const f = screen("app/_layout.tsx", { state: [{ ready: true, userId: "pending", error: null, pendingSocialSignup: true }], segments: [route] });
    f.effects.at(-1)();
    assert.deepEqual(f.calls.replace, []);
    const lock = f.nodes.find(node => node.type === "AppLock");
    assert.equal(lock.props.allowOnboarding, false);
    assert.equal(lock.props.protectedScreen, false);
  }
});


test("protected native links preserve bounded post/search destinations without retaining auth secrets", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  for (const [segments, pathname, params, expected] of [
    [["feed"], "/feed", { post: id, code: "secret" }, `/feed?post=${id}`],
    [["feed"], "/feed", { post: "bad", comments: "1" }, "/feed"],
    [["feed"], "/feed", { post: [id,id], comments: "1", token: "secret" }, "/feed"],
    [["feed"], "/feed", { post: id, comments: ["1","1"], token: "secret" }, `/feed?post=${id}`],
    [["feed"], "/feed", { post: id, comments: "1", token: "secret" }, `/feed?post=${id}&comments=1`],
    [["reels"], "/reels", { post: id, token: "secret" }, `/reels?post=${id}`],
    [["reels"], "/reels", { post: [id,id], code: "secret" }, "/feed"],
    [["reels"], "/reels", { post: "invalid", token: "secret" }, "/feed"],
    [["reels"], "/reels", { token: "secret" }, "/reels"],
    [["fan-live"], "/fan-live", { gameId: id, section: "past", code: "secret" }, `/fan-live?gameId=${id}`],
    [["fan-live"], "/fan-live", { section: "results", side: "womens", token: "discard" }, "/fan-live?side=womens&section=past"],
    [["fan-live"], "/fan-live", { section: ["past","results"], token: "discard" }, "/fan-live"],
    [["fan-live"], "/fan-live", { section: "my-teams", side: "womens", token: "discard" }, "/fan-live?side=womens&section=my-teams"],
    [["fan-live"], "/fan-live", { section: ["my-teams","past"], token: "discard" }, "/fan-live"],
    [["fan-live"], "/fan-live", { gameId: id, section: "my-teams" }, `/fan-live?gameId=${id}`],
    [["search"], "/search", { q: "x".repeat(200), token: "secret" }, "/search?q=" + "x".repeat(100)],
  ]) {
    const f = screen("app/_layout.tsx", { state: [{ ready: true, userId: null, error: null }], segments, pathname, params });
    f.effects.at(-1)();
    assert.deepEqual(f.calls.remembered, [expected]);
    assert.deepEqual(f.calls.replace, ["/sign-in"]);
  }
});


test("protected search retains a bounded query across sign-in without extra URL fields", () => {
  const f = screen("app/_layout.tsx", { state: [{ ready: true, userId: null, error: null }], segments: ["search"], pathname: "/search", params: { q: "x".repeat(200), token: "discard" } });
  f.effects.at(-1)(); assert.deepEqual(f.calls.remembered, ["/search?q=" + "x".repeat(100)]);
});


test("root navigator mounts before any redirect even if the display font never loads", () => {
  const f = screen("app/_layout.tsx", { fontsLoaded: false, state: [{ ready: true, userId: null, error: null }], segments: ["dashboard"] });
  assert.ok(f.nodes.some(node => typeof node.type === "function" && node.type.name === "Stack"));
  assert.deepEqual(f.calls.replace, []);
  f.effects.at(-1)();
  assert.deepEqual(f.calls.replace, ["/sign-in"]);
});


test("pending social callback requires setup rather than consuming a protected destination", async () => {
  for (const provider of ["google", "apple"]) {
    const f = screen("app/auth/callback.tsx", {
      params: { code: "fixture" }, pendingDestination: "/teams/fixture",
      supabase: { auth: { exchangeCodeForSession: async () => ({
        data: { user: { id: "user", role: "hoopcheck_pending_signup", app_metadata: { provider } } }, error: null
      }) }, from: () => { throw new Error("Pending accounts must not query private profiles"); } }
    });
    f.effects[0](); await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.calls.replace, [{ pathname: "/sign-up", params: { social: "1" } }]);
    assert.equal(f.calls.freshSignIns, 0);
  }
});


test("restored pending social account resumes setup and hides member tabs", () => {
  for (const [segments, params, expected] of [
    [["dashboard"], {}, [{ pathname: "/sign-up", params: { social: "1" } }]],
    [["sign-up"], {}, [{ pathname: "/sign-up", params: { social: "1" } }]],
    [["sign-up"], { social: "1" }, []],
    [["sign-in"], {}, []],
    [["auth", "callback"], {}, []],
  ]) {
    const f = screen("app/_layout.tsx", { segments, params, state: [{ ready: true, userId: "pending", error: null, pendingSocialSignup: true }] });
    f.effects.at(-1)();
    assert.deepEqual(f.calls.replace, expected);
    assert.equal(f.nodes.some(node => node.type === "TabBar"), false);
    assert.equal(f.nodes.find(node => node.type === "AppLock").props.protectedScreen, false);
  }
});


test("native password login forwards one-use CAPTCHA and cancellation never calls auth", async () => {
  for (const cancel of [false, true]) {
    const requests = [];
    const f = screen("app/sign-in.tsx", { state: ["player@example.com", "password"], captchaToken: "fixture-response", captchaError: cancel, supabase: {
      ...profile("player"), auth: { signInWithPassword: async args => { requests.push(args); return { data: { user: { id: "user" } }, error: null }; } },
    } });
    await f.nodes.find(n => n.type === "Button" && !n.props.secondary).props.onPress();
    assert.deepEqual(requests, cancel ? [] : [{email:"player@example.com",password:"password",options:{captchaToken:"fixture-response"}}]);
    assert.deepEqual(f.calls.replace, cancel ? [] : ["/dashboard"]);
  }
});
test("native recovery CAPTCHA preserves HTTPS fallback and blocks cancelled requests", async () => {
  for (const cancel of [false, true]) {
    const requests = [];
    const f = screen("app/forgot-password.tsx", { state: ["player@example.com"], captchaToken: "fixture-response", captchaError: cancel, supabase: {auth:{resetPasswordForEmail:async (...args)=>{requests.push(args);return {error:null};}}} });
    await f.nodes.find(n=>n.type==="Button").props.onPress();
    assert.deepEqual(requests, cancel ? [] : [["player@example.com",{redirectTo:"https://hoopcheck.online/recover-password",captchaToken:"fixture-response"}]]);
  }
});


test("native password sign-in rejects a second tap while the first request is pending", async () => {
  let requests = 0, release;
  const pending = new Promise(resolve => { release = resolve; });
  const f = screen("app/sign-in.tsx", { state: ["player@example.com", "password"], supabase: {
    ...profile("player"), auth: { signInWithPassword: async () => { requests++; await pending; return { data: { user: { id: "user" } }, error: null }; } },
  } });
  const press = f.nodes.find(n => n.type === "Button" && !n.props.secondary).props.onPress;
  const first = press();
  try { await press(); assert.equal(requests, 1); } finally { release(); }
  await first;
  assert.deepEqual(f.calls.replace, ["/dashboard"]);
});

test("only a newly created email account sees the optional membership route; exact deep links stay first", async () => {
  const id="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
  const key="hoopcheck:membership-signup:v1:"+id;
  for(const [identity,link,expected] of [
    [id,null,{pathname:"/membership",params:{offer:"signup",next:"career"}}],
    [id,"/teams/fixture","/teams/fixture"],
    [other,null,null],
  ]){
    const f=screen("app/sign-in.tsx",{
      careerEnabled:true,careerStorage:new Map([[key,String(Date.now())]]),pendingDestination:link,state:["member@example.com","password"],
      supabase:{from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{username:"fixture",account_type:"player"}})})})}),auth:{signInWithPassword:async()=>({data:{user:{id}},error:null}),getSession:async()=>({data:{session:{user:{id:identity}}}})}},
    });
    await f.nodes.find(n=>n.type==="Button"&&!n.props.secondary).props.onPress();
    assert.deepEqual(f.calls.replace,expected?[expected]:[]);
  }
});

// The isolated password sign-in path must not invoke raw profile/production services.
test("review password sign-in navigates to the guarded bootstrap only for its signed Test owner",async()=>{
 const owner="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222";
 const issuer="https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1",clock=Math.floor(Date.now()/1000);
 const reviewContext={issuer};
 const makeToken=(iss,sub=owner)=>"head."+Buffer.from(JSON.stringify({iss,sub,session_id:session,role:"authenticated",aud:"authenticated",is_anonymous:false,aal:"aal1",iat:clock-10,exp:clock+100})).toString("base64url")+".fixture";
 for(const [token,expected] of [[makeToken(issuer),true],[makeToken("https://ucbdceaieyenljcwlhnj.supabase.co/auth/v1"),false],[makeToken(issuer,session),false]]){
  let raw=0;const f=screen("app/sign-in.tsx",{state:["test@example.com","fixture-password"],reviewContext,supabase:{from:()=>{raw++;throw Error("raw profile prohibited")},auth:{signInWithPassword:async()=>({data:{user:{id:owner}},error:null}),getSession:async()=>({data:{session:{user:{id:owner},access_token:token}},error:null})}}});
  await f.nodes.find(n=>n.type==="Button"&&!n.props.secondary).props.onPress();
  assert.equal(raw,0);assert.deepEqual(f.calls.replace,expected?["/dashboard"]:[]);assert.equal(f.calls.freshSignIns,expected?1:0);
 }
});
