import { reviewBackDestination } from "../src/native/reviewBack";
import { HomeCourtCacheProvider } from "../src/native/HomeCourtCache";
import { NativeAlertsBadgeProvider } from "../src/native/NativeAlertsBadge";
import "react-native-gesture-handler";
import { StoreKitProvider } from "../src/native/storekit";
import { NativeDraftProvider } from "../src/native/drafts";
import { MfaSessionProvider } from "../src/native/mfa";
import { NativeLanguageProvider } from "../src/native/NativeLanguageProvider";
import { NativeAccountProvider } from "../src/native/useNativeAccount";
import { useFonts } from "expo-font";
import { Ionicons } from "@expo/vector-icons";
import { supportTopic } from "../src/native/supportTopic";
import { hasPendingDestination, rememberDestination, takeDestination } from "../src/native/pendingDestination";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import * as SplashScreen from "expo-splash-screen";
import { AppState, DeviceEventEmitter, Linking, Platform, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { StartupWelcomeContext } from "../src/native/startupWelcome";
import { startSplashHandoff } from "../src/native/startupSplash";
import { DevicePreferences, useDevicePreferences } from "../src/native/preferences";
import { NativeChatPush } from "../src/native/nativeChatPush";
import { NativeAdminPush } from "../src/native/nativeAdminPush";
import { NetworkProvider } from "../src/native/network";
import { TipOffChromeClock } from "../components/TipOffChromeMotion";
import { MotionProvider, useMotionSetting } from "../src/motion/Provider";
import { PublicSystemNavigation } from "../components/PublicSystemLinks";
import { StartupHomeSkeleton } from "../components/StartupHomeSkeleton";
import { afterStartupFrame } from "../src/native/afterStartupFrame";
import { AppLock } from "../components/AppLock";
import { EditorialFontReady } from "../src/editorialType";
import { BrandFontReady } from "../components/BrandHeading";
import {nativeStatusBarStyle,secondaryBack,secondaryTitle,usesFloatingDetailHeader} from "../src/native/secondaryChrome";
import { NativePageHeader } from "../components/NativePageHeader";
import { feedDetailStackMotion } from "../src/native/feedDetailNavigation";
import { OrangeIdentityHeader } from "../components/OrangeIdentityHeader";
import { TabBar } from "../components/TabBar";
import { mainDockRoutes } from "../src/native/mainDock";
import { motion } from "../src/motion/config";
import { traceFlow, Sentry } from "../src/native/telemetry";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createForegroundHomeReset, createForegroundReturn, FOREGROUND_RETURN_EVENT, sameForegroundScope } from "../src/native/foregroundReturn";
import { clearResumeRecord, takeResumeRecord, writeResumeRecord } from "../src/native/resumeState";
import { createSessionBootstrap, type StartupSession } from "../src/native/sessionBootstrap";
import { Stack, useGlobalSearchParams, useNavigationContainerRef, usePathname, useRouter, useSegments, type ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";

const hideNativeSplash = startSplashHandoff(Platform.OS !== "web", {
  hold: SplashScreen.preventAutoHideAsync,
  hide: SplashScreen.hideAsync,
}, motion.splashDeadline);

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro resolves the bundled font from a literal asset reference.
const launchFonts = { ...Ionicons.font, HoopCheckDisplay: require("../assets/hoopcheck-display.ttf") };

// Expo loads these companions independently; neither font request delays screen mount.
const editorialFonts = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  HCBarlow: require("../assets/type/Barlow-Regular.ttf"),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  HCBarlowSemi: require("../assets/type/Barlow-SemiBold.ttf"),
  // Retained for older, explicitly branded UI and the existing locale-safe renderer.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  HCBarlowCondensed: require("../assets/type/BarlowCondensed-Bold.ttf"),
};

// Peer destinations switch directly. Use the native stack animation for drill-in screens.
const entryRoutes = new Set(["sign-in", "sign-up", "forgot-password", "reset-password", "link-unavailable", "choose-username", "auth/callback"]);
const peerRoutes = new Set(["index", "dashboard", "feed", "fan-feed", "reels", "search", "notifications", "messages", "account"]);

function RootLayout() {
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const segments = useSegments();
  const theme = useEntryTheme();
  const {ready: appearanceReady, restoreError: appearanceError}=useDevicePreferences();
  const reduced = useMotionSetting();
  const [session, setSession] = useState<StartupSession>({ ready: false, userId: null, error: null });
  const bootstrap = useRef<ReturnType<typeof createSessionBootstrap> | null>(null);
  const sessionReady = session.ready;
  const signedIn = Boolean(session.userId);
  const [rootLaidOut, setRootLaidOut] = useState(false);
  const [framePassed, setFramePassed] = useState(false);
  const onRootLayout = useCallback(() => {
    if (Platform.OS !== "web") setRootLaidOut(true);
  }, []);
  useEffect(() => {
    if (!rootLaidOut || Platform.OS === "web" || (!appearanceReady && !appearanceError)) return;
    return afterStartupFrame(requestAnimationFrame, cancelAnimationFrame, () => {
      // Give the React curtain a frame opportunity before hiding the native mark.
      // The bounded native watchdog remains available if no frame is delivered.
      hideNativeSplash();
      setFramePassed(true);
    });
  }, [rootLaidOut, appearanceReady, appearanceError]);
  const pushOwner = (Platform.OS === "web" || framePassed) && sessionReady && !session.error && !session.pendingSocialSignup
    ? session.userId : null;
  const pathname = usePathname();
  const routeParams = useGlobalSearchParams<{ post?: string | string[]; comments?: string | string[]; comment?: string | string[]; parent?: string | string[]; focus?: string | string[]; fanGroup?: string | string[]; fanPost?: string | string[]; fanComment?: string | string[]; request?: string | string[]; q?: string | string[]; gameId?: string | string[]; side?: string | string[]; section?: string | string[]; group?: string | string[]; conversation?: string | string[]; thread?: string | string[]; groupNotice?: string | string[]; invitation?: string | string[]; channel?: string | string[]; tab?: string | string[]; topic?: string | string[]; social?: string | string[]; kind?: string | string[]; reportReel?: string | string[] }>();

  const resumeState = useRef({ owner: null as string | null, pathname, routeVersion: 0, paramsKey: "" });
  const resumeParamsKey = JSON.stringify(routeParams);
  useLayoutEffect(() => {
    const previous = resumeState.current;
    const owner = sessionReady && !session.error && !session.pendingSocialSignup ? session.userId : null;
    resumeState.current = {
      owner,
      pathname,
      routeVersion: previous.routeVersion + (previous.owner !== owner || previous.pathname !== pathname || previous.paramsKey !== resumeParamsKey ? 1 : 0),
      paramsKey: resumeParamsKey,
    };
  }, [pathname, resumeParamsKey, sessionReady, session.error, session.pendingSocialSignup, session.userId]);
  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelRefresh: (() => void) | undefined;
    let resumeRecordWritten = false;
    const classifyReturn = createForegroundReturn();
    const classifyHomeReset = createForegroundHomeReset();
    const snapshot = () => ({ ...resumeState.current, blocked: hasPendingDestination() });
    const inbound = Linking.addEventListener("url", () => {
      // Expo Router alone owns link delivery. A return must not disturb the stack.
      resumeState.current = { ...resumeState.current, routeVersion: resumeState.current.routeVersion + 1 };
      cancelRefresh?.();
    });
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background" || state === "inactive") cancelRefresh?.();
      const current = snapshot();
      const now = Date.now();
      if (state === "background" && !resumeRecordWritten && current.owner && navigation.isReady()) {
        // Persist the navigation state for OS-kill survival. Only a real
        // background transition writes a record, and only the first one of
        // an episode, matching the classifiers' episode start.
        resumeRecordWritten = true;
        const rootState = navigation.getRootState();
        if (rootState) void writeResumeRecord(AsyncStorage, current.owner, now, rootState);
      }
      if (state === "active") resumeRecordWritten = false;
      const event = classifyReturn(state, now, current);
      const shouldResetHome = classifyHomeReset(state, now, current);
      if (!event && !shouldResetHome) return;
      // Present the existing screen immediately; optional quiet revalidation
      // happens only after native navigation and incoming intents have settled.
      cancelRefresh = afterStartupFrame(requestAnimationFrame, cancelAnimationFrame, () => {
        if (AppState.currentState === "active" && sameForegroundScope(current, snapshot())) {
          if (shouldResetHome && navigation.isReady() && navigation.getRootState()?.routeNames.includes("dashboard")) {
            navigation.resetRoot({ index: 0, routes: [{ name: "dashboard" }] });
            // A fresh start recomputes quiet state (badges, unread) as well:
            // the return event fires on the reset path too.
            if (event) DeviceEventEmitter.emit(FOREGROUND_RETURN_EVENT, event);
            return;
          }
          if (event) DeviceEventEmitter.emit(FOREGROUND_RETURN_EVENT, event);
        }
      });
    });
    return () => { cancelRefresh?.(); inbound.remove(); subscription.remove(); };
  }, [navigation]);

  useEffect(() => {
    bootstrap.current = createSessionBootstrap(
      () => traceFlow("startup", () => supabase.auth.getSession()),
      receive => {
        const { data } = supabase.auth.onAuthStateChange((_event, next) => receive(next));
        return () => data.subscription.unsubscribe();
      }, setSession,
    );
    return () => {
      bootstrap.current?.dispose(); bootstrap.current = null;
    };
  }, []);

  useEffect(() => {
    if (!sessionReady || session.error || session.pendingSocialSignup || !session.userId || pathname !== "/") return;
    // A verified pending destination takes priority over the cold Home entry.
    const destination = takeDestination();
    if (destination) { router.replace(destination as "/dashboard"); return; }
    const userId = session.userId;
    let cancelled = false;
    void (async () => {
      // A navigation state persisted at background time restores inside the
      // resume window (OS-kill survival); an expired, foreign or invalid
      // record is discarded and the launch is a fresh start on Home.
      const restored = navigation.isReady()
        ? await takeResumeRecord(AsyncStorage, userId, Date.now(), navigation.getRootState()?.routeNames ?? [])
        : null;
      if (cancelled) return;
      if (restored && navigation.isReady()) { navigation.resetRoot(restored); return; }
      router.replace("/dashboard");
    })();
    return () => { cancelled = true; };
  }, [pathname, router, sessionReady, session.error, session.pendingSocialSignup, session.userId, navigation]);

  const resumeRecordOwner = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionReady) return;
    const previous = resumeRecordOwner.current;
    // Sign-out or an account switch retires the previous owner's record, so a
    // persisted stack can never surface under a different identity.
    if (previous && previous !== session.userId) void clearResumeRecord(AsyncStorage, previous);
    resumeRecordOwner.current = session.userId;
  }, [sessionReady, session.userId]);

  useEffect(() => {
    if (!sessionReady) return;
    const currentRoute = pathname.split("/")[1] || segments[0]?.split("/")[0] || "";
    const inAppArea = ["dashboard", "team-hub", "fan-live", "notifications", "messages", "feed-welcome", "hoopgroups", "feed", "fan-feed", "reels", "account", "search", "teams", "womens", "leagues", "players", "player-market", "coaches", "choose-username", "settings", "membership", "pre-sign"].includes(currentRoute);
    // A restricted identity may be restored after the app is closed mid-signup.
    // Server-side role restrictions remain authoritative; this is navigation only.
    if (session.pendingSocialSignup) {
      // The sign-in screen owns Apple authorization persistence before navigation.
      if (["auth", "sign-in", "forgot-password", "reset-password", "legal"].includes(currentRoute) || pathname === "/account/policies" || (currentRoute === "sign-up" && routeParams.social === "1")) return;
      router.replace({ pathname: "/sign-up", params: { social: "1" } });
      return;
    }
    // Static public policy documents are readable during signup; private account screens remain restricted.
    if (pathname === "/account/policies") return;
    if (["about", "appearance", "pre-sign", "link-unavailable", "legal", "sign-in", "sign-up", "forgot-password"].includes(currentRoute)) return;
    const designProtected = currentRoute === "connections";
    if (!signedIn && (inAppArea || designProtected)) {
      const query = new URLSearchParams();
      const intentFields = currentRoute === "feed" || currentRoute === "fan-feed" ? ["post","comments","focus","comment"] as const
        : currentRoute === "reels" ? ["post"] as const
        : pathname === "/account/privacy-center" ? ["request"] as const
        : pathname.startsWith("/team-hub/groups/") ? ["post","comment"] as const
        : /^\/(teams|womens)\/[^/]+$/.test(pathname) ? ["fanGroup","fanPost","fanComment"] as const : [];
      for (const field of intentFields) {
        const value = routeParams[field];
        if (typeof value === "string") query.append(field, value);
        else if (Array.isArray(value)) for (const item of value) query.append(field, item);
      }
      if (currentRoute === "fan-live" && typeof routeParams.gameId === "string" && /^[0-9a-f-]{36}$/i.test(routeParams.gameId)) query.set("gameId", routeParams.gameId);
      if (currentRoute === "fan-live" && (routeParams.side === "mens" || routeParams.side === "womens")) query.set("side",routeParams.side);
      if (currentRoute === "fan-live" && (routeParams.section === "past" || routeParams.section === "results" || routeParams.section === "my-teams")) query.set("section",routeParams.section);
      // Preserve only destination hints; the pending-destination parser validates UUIDs,
      // rejects ambiguous selectors, and never retains auth credentials.
      if (currentRoute === "messages" || pathname === "/hoopgroups") {
        const fields = currentRoute === "messages" ? ["conversation", "thread", "groupNotice"] as const : ["invitation", "channel", "group", "parent", "comment"] as const;
        for (const field of fields) {
          const value = routeParams[field];
          if (typeof value === "string") query.append(field, value);
          else if (Array.isArray(value)) for (const item of value) query.append(field, item);
        }
      }
      if (currentRoute === "notifications" && (routeParams.tab === "chat" || routeParams.tab === "requests" || routeParams.tab === "activity")) query.set("tab",routeParams.tab);
      const topic = supportTopic(routeParams.topic);
      if (pathname === "/account/support" && topic) query.set("topic", topic);
      if (pathname === "/account/support" && typeof routeParams.reportReel === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(routeParams.reportReel)) query.set("reportReel",routeParams.reportReel);
      if (pathname === "/account/network" && (routeParams.kind === "agents" || routeParams.kind === "creators" || routeParams.kind === "safety")) query.set("kind",routeParams.kind);
      if (currentRoute === "search" && typeof routeParams.q === "string") query.set("q", routeParams.q.slice(0, 100));
      const suffix = query.toString();
      rememberDestination(pathname + (suffix ? `?${suffix}` : "")); router.replace("/sign-in");
    }
  }, [sessionReady, signedIn, session.pendingSocialSignup, segments, router, pathname, routeParams.post, routeParams.comments, routeParams.focus, routeParams.comment, routeParams.parent, routeParams.fanGroup, routeParams.fanPost, routeParams.fanComment, routeParams.request, routeParams.groupNotice, routeParams.q, routeParams.gameId, routeParams.side, routeParams.section, routeParams.group, routeParams.conversation, routeParams.thread, routeParams.invitation, routeParams.channel, routeParams.tab, routeParams.topic, routeParams.social, routeParams.kind, routeParams.reportReel]);

  // Mount the navigator, then hand off after the React curtain has a frame opportunity.
  // Font loading and secure session restoration run independently.
  return (
    <GestureHandlerRootView onLayout={onRootLayout} style={{ flex: 1, backgroundColor: theme.background }}><SafeAreaProvider initialMetrics={initialWindowMetrics}><NetworkProvider><MfaSessionProvider userId={session.userId}><NativeAccountProvider><NativeLanguageProvider owner={sessionReady && !session.pendingSocialSignup ? session.userId : null}><StoreKitProvider><NativeDraftProvider><BottomSheetModalProvider><HomeCourtCacheProvider owner={sessionReady&&!session.pendingSocialSignup?session.userId:null}><NativeAlertsBadgeProvider owner={sessionReady&&!session.pendingSocialSignup?session.userId:null} visible={["/dashboard","/search","/feed","/fan-feed","/account","/messages"].includes(pathname)}>
      <NativeChatPush owner={pushOwner} />
      <NativeAdminPush owner={pushOwner} />
      <StatusBar style={nativeStatusBarStyle(pathname,theme.dark)} />
      <StartupWelcomeContext.Provider value={sessionReady && !signedIn && !session.error}>
      <Stack
        screenOptions={({ route }) => ({
          animation: reduced || peerRoutes.has(route.name) ? "none" : entryRoutes.has(route.name) ? "slide_from_bottom" : Platform.OS === "ios" ? "default" : "slide_from_right",
          // Native stack already suppresses back gestures at the root. Pushed
          // peer screens such as Alerts and HoopChat should be dismissible too.
          gestureEnabled: !entryRoutes.has(route.name) && route.name !== "index" &&
            (Platform.OS === "ios" || !peerRoutes.has(route.name)),
          // Keep the UIKit edge pop; a full-screen gesture would compete with the
          // horizontal gestures used by HoopFeed and the directory.
          fullScreenGestureEnabled: false,
          animationDuration: entryRoutes.has(route.name) ? motion.entryTransition : motion.screenTransition,
          header: ({ navigation, options, route, back }) => {
            const hasHistory = Boolean(back) || navigation.canGoBack();
            const fallback = hasHistory ? null : (signedIn ? reviewBackDestination(route.name, route.params) : null) ?? secondaryBack(route.name, signedIn);
            const onBack = hasHistory ? () => navigation.goBack() : fallback ? () => router.replace(fallback) : undefined;
            return signedIn&&route.name==="search"?<OrangeIdentityHeader includeTopInset onBack={onBack}/>:
              <NativePageHeader title={secondaryTitle(route.name,options.title)} branded={route.name==="search"} overlay={usesFloatingDetailHeader(route.name,Platform.OS)} onBack={onBack}/>;
          },
          statusBarStyle: nativeStatusBarStyle(pathname,theme.dark),
          headerTransparent: usesFloatingDetailHeader(route.name,Platform.OS),
          headerStyle: { backgroundColor: usesFloatingDetailHeader(route.name,Platform.OS) ? "transparent" : theme.background },
          headerTintColor: theme.accentText,
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: theme.type.navigationTitle.fontFamily, fontSize: theme.type.navigationTitle.fontSize, color: theme.foreground },
          contentStyle: { backgroundColor: theme.background },
        })}
      >
        <Stack.Screen name="connections" options={{ title: "Connections" }} />
        <Stack.Screen name="about" options={{ title: "About HoopCheck" }} />
        <Stack.Screen name="appearance" options={{ title: "Appearance" }} />
        <Stack.Screen name="team-hub/groups/index" options={{ title: "HoopGroups" }} />
        <Stack.Screen name="team-hub/groups/[teamId]" options={{ title: "Club group" }} />
        <Stack.Screen name="fan-live" options={{ title: "Game Schedule" }} />
        <Stack.Screen name="notifications" options={{ title: "Alerts", headerShown: false }} />
        <Stack.Screen name="messages" options={{ title: "HoopChat", headerShown: false }} />
        <Stack.Screen name="feed-welcome" options={{ title: "HoopFeed Welcome" }} />
        <Stack.Screen name="hoopgroups" options={{ title: "HoopGroups" }} />
        <Stack.Screen name="hoopgroups/[slug]" options={{ title: "HoopGroup" }} />
        <Stack.Screen name="feed" options={({route})=>({headerShown:false,...feedDetailStackMotion(route.params,Platform.OS,reduced)})} />
        <Stack.Screen name="fan-feed" options={{ headerShown: false }} />
        <Stack.Screen name="reels" options={{ headerShown: false }} />
        <Stack.Screen name="account" options={{ headerShown: false }} />
        <Stack.Screen name="membership" options={{ title: "Membership" }} />
        <Stack.Screen name="account/edit" options={{ title: "Edit profile", headerShown: false }} />
        <Stack.Screen name="account/delete" options={{ title: "Delete account" }} />
        <Stack.Screen name="account/rewards" options={{ title: "Volume 01 · Tip-Off" }} />
        <Stack.Screen name="account/security" options={{ title: "Account security" }} />
        <Stack.Screen name="account/verification" options={{ title: "Verification Center" }} />
        <Stack.Screen name="account/coach-placement" options={{ title: "Coach Placement" }} />
        <Stack.Screen name="account/hoopworld" options={{ title: "HoopWorld" }} />
        <Stack.Screen name="account/intelligence" options={{ title: "HoopCheck Intelligence" }} />
        <Stack.Screen name="account/business-opportunities" options={{ title: "Business Opportunities" }} />
        <Stack.Screen name="leagues/[id]/review" options={{ title: "Write a review" }} />
        <Stack.Screen name="account/travel-mode" options={{ title: "Travel Mode" }} />
        <Stack.Screen name="account/team-fixtures" options={{ title: "Team fixture proposals" }} />
        <Stack.Screen name="account/team-hq-staff" options={{ title: "Club staff" }} />
        <Stack.Screen name="account/watchlist" options={{ title: "Watchlist" }} />
        <Stack.Screen name="account/career-following" options={{ title: "Career following" }} />
        <Stack.Screen name="account/creator-studio" options={{ title: "Creator Studio", animation: "none", contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="account/creator-showcase" options={{ title: "Creator showcase", contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="account/reel-submissions" options={{ title: "Creator Studio · Reels" }} />
        <Stack.Screen name="account/highlight-camera" options={{ title: "HoopCam", animation: "none" }} />
        <Stack.Screen name="account/admin" options={{ title: "Admin Control Center" }} />
        <Stack.Screen name="account/owner-hq" options={{ title: "Owner HQ" }} />
        <Stack.Screen name="account/ambassador-hq" options={{ title: "Ambassador HQ" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="pre-sign" options={{ title: "Pre-sign check" }} />
        <Stack.Screen name="link-unavailable" options={{ title: "Page unavailable", headerShown: false }} />
        <Stack.Screen name="legal" options={{ title: "HoopCheck Legal" }} />
        <Stack.Screen name="index" options={{ title: "HoopCheck™", headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="auth/callback" options={{ title: "Signing in", headerShown: false }} />
        <Stack.Screen name="sign-up" options={{ headerShown: false }} />
        <Stack.Screen name="choose-username" options={{ title: "Choose username", headerShown: false }} />
        <Stack.Screen name="forgot-password" options={{ title: "Reset password", headerShown: false }} />
        <Stack.Screen name="reset-password" options={{ title: "Choose new password", headerShown: false }} />
        <Stack.Screen name="dashboard" options={{ title: "Home", headerShown: false, contentStyle: { backgroundColor: theme.background } }} />
        <Stack.Screen name="players" options={{ title: "Find players" }} />
        <Stack.Screen name="players/[id]" options={{ title: "Player profile" }} />
        <Stack.Screen name="coaches" options={{ title: "Find a coach" }} />
        <Stack.Screen name="coaches/[id]" options={{ title: "Coach profile" }} />
        <Stack.Screen name="account/support" options={{ title: "Help & Support" }} />
        <Stack.Screen name="account/privacy-center" options={{ title: "Privacy Request Center" }} />
        <Stack.Screen name="womens/index" options={{ title: "Women’s teams" }} />
        <Stack.Screen name="womens/leagues/index" options={{ title: "Women’s leagues" }} />
        <Stack.Screen name="womens/leagues/[id]" options={{ title: "League profile" }} />
        <Stack.Screen name="womens/[id]" options={{ title: "Team profile" }} />
        <Stack.Screen name="search" options={{ title: "Search & Explore" }} />
        <Stack.Screen name="teams" options={{ title: "Men’s teams" }} />
        <Stack.Screen name="teams/[id]" options={{ title: "Team profile" }} />
        <Stack.Screen name="teams/[id]/review" options={{ title: "Write a review" }} />
        <Stack.Screen name="leagues" options={{ title: "Leagues" }} />
        <Stack.Screen name="leagues/[id]" options={{ title: "League profile" }} />
      </Stack>
      </StartupWelcomeContext.Provider>
      <PublicSystemNavigation ready={sessionReady && !session.error && !session.pendingSocialSignup} blocked={["auth","reset-password","forgot-password","sign-up","choose-username"].includes(segments[0] ?? "")} signedIn={signedIn} />
      {signedIn && !session.pendingSocialSignup && pathname !== "/account/edit" && pathname.replace(/\/+$/, "") !== mainDockRoutes.camera ? <TabBar /> : null}<AppLock authReady={sessionReady} userId={session.userId} startupError={session.error} retryStartup={() => { void bootstrap.current?.retry(); }} protectedScreen={signedIn && !session.pendingSocialSignup && !["sign-in", "sign-up", "forgot-password", "reset-password", "auth"].includes(segments[0] ?? "")} allowOnboarding={!["forgot-password", "reset-password"].includes(segments[0] ?? "")} />
      {Platform.OS !== "web" && (!sessionReady || (signedIn && pathname === "/")) && !session.error ?
        <View collapsable={false} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFillObject, { zIndex: 100 }]}>
          <StartupHomeSkeleton decorative branded={!framePassed} />
        </View> : null}
    </NativeAlertsBadgeProvider></HomeCourtCacheProvider></BottomSheetModalProvider></NativeDraftProvider></StoreKitProvider></NativeLanguageProvider></NativeAccountProvider></MfaSessionProvider></NetworkProvider></SafeAreaProvider></GestureHandlerRootView>


  );
}

function AppRoot() {
  const [fontReady] = useFonts(launchFonts);
  const [editorialReady] = useFonts(editorialFonts);
  return <BrandFontReady.Provider value={fontReady}><EditorialFontReady.Provider value={editorialReady&&fontReady}><MotionProvider><DevicePreferences><TipOffChromeClock><RootLayout /></TipOffChromeClock></DevicePreferences></MotionProvider></EditorialFontReady.Provider></BrandFontReady.Provider>;
}

const reportedRenderErrors = new WeakSet<Error>();
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const dark = useColorScheme() === "dark";
  const fg = dark ? "#f7f7f7" : "#191919";
  useEffect(() => {
    if (reportedRenderErrors.has(error)) return;
    reportedRenderErrors.add(error);
    Sentry.captureException(error);
  }, [error]);
  return (
    <View onLayout={hideNativeSplash} style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 12, backgroundColor: dark ? "#191919" : "#f7f7f7" }}>
      <Text accessibilityRole="alert" style={{ color: fg, fontSize: 18, fontWeight: "700", textAlign: "center" }}>HoopCheck couldn’t open this screen.</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()} style={({ pressed }) => ({ paddingHorizontal: 16, minHeight: 44, justifyContent: "center", opacity: pressed ? 0.65 : 1 })}>
        <Text style={{ color: fg, fontWeight: "700" }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default Sentry.wrap(AppRoot);
