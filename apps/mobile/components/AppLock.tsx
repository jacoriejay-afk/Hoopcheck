import { StartupHomeSkeleton } from "./StartupHomeSkeleton";
import { BrandLogo } from "./BrandLogo";
import { HoopCheckLoading } from "./HoopCheckLoading";
import { MfaChallenge } from "./MfaChallenge";
import { useMfaSession } from "../src/native/mfa";
import { Onboarding } from "./Onboarding";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, Platform, Pressable, Text, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { backgroundRequiresLock, consumeFreshSignIn, lockScreenRequired } from "../src/native/lockPolicy";
import { readWithDeadline } from "../src/native/readDeadline";
import { useDevicePreferences } from "../src/native/preferences";
import { useEntryTheme } from "../src/theme";
import { useMotionSetting } from "../src/motion/Provider";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { supabase } from "../src/lib/supabase";

type Props = { authReady: boolean; protectedScreen: boolean; userId: string | null; startupError?: string | null; retryStartup?: () => void; allowOnboarding?: boolean };
export function AppLock({ authReady, protectedScreen, userId, startupError, retryStartup, allowOnboarding = true }: Props) {
  const { ready, preferences, restoreError, retryRestore } = useDevicePreferences();
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const security = useMfaSession();
  const [readyOwner, setReadyOwner] = useState<string | null>(null);
  const nextReadyOwner = authReady && ready && userId && security.owner === userId && security.phase === "ready"
    ? userId
    : readyOwner === userId ? readyOwner : null;
  if (nextReadyOwner !== readyOwner) setReadyOwner(nextReadyOwner);
  const leftAt = useRef<number | null>(null);
  const [unlockedUser, setUnlockedUser] = useState<string | null>(null);
  const identity = useRef(userId);
  useLayoutEffect(() => { identity.current = userId; }, [userId]);
  const operation = useRef(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [restoredOwner,setRestoredOwner] = useState<string|null>(null);
  const [foreground,setForeground] = useState(AppState.currentState === "active");
  const autoAttempt = useRef<string|null>(null);
  const autoEligible = useRef(false);
  useEffect(()=>{const sub=AppState.addEventListener("change",state=>setForeground(state==="active"));return()=>sub.remove();},[]);
  useEffect(() => {
    const current = ++operation.current;
    leftAt.current = null;
    setUnlockedUser(null); setBusy(false); setMessage(""); setRestoredOwner(null); autoAttempt.current=null;
    if (!protectedScreen || !ready || !userId) return;
    if (!preferences.appLock || consumeFreshSignIn(userId)) { setUnlockedUser(userId); setRestoredOwner(userId); return; }
    let active = true;
    void readWithDeadline(() => SecureStore.getItemAsync(`hoopcheck-last-background-${userId}`)).then(value => {
      if (active && current === operation.current && identity.current === userId) {
        if (!backgroundRequiresLock(value ? Number(value) : null, Date.now())) setUnlockedUser(userId);
        setRestoredOwner(userId);
      }
    }).catch(() => { if (active && current === operation.current && identity.current === userId) {setMessage("Device lock state couldn’t be restored. Unlock below to continue.");setRestoredOwner(userId);} });
    return () => { active = false; operation.current++; };
  }, [ready, protectedScreen, preferences.appLock, userId]);
  useEffect(() => {
    if (!protectedScreen || !preferences.appLock || !userId) return;
    const listener = AppState.addEventListener("change", state => {
      if (state === "background" && leftAt.current === null) {
        leftAt.current = Date.now();
        // A background transition invalidates an in-flight Face ID result.
        operation.current++; setBusy(false);
        void SecureStore.setItemAsync(`hoopcheck-last-background-${userId}`, String(leftAt.current)).catch(() => {});
      }
      if (state === "active" && leftAt.current !== null) {
        if (backgroundRequiresLock(leftAt.current, Date.now())) {autoAttempt.current=null;setUnlockedUser(null);}
        leftAt.current = null;
        void SecureStore.deleteItemAsync(`hoopcheck-last-background-${userId}`).catch(() => {});
      }
    });
    return () => listener.remove();
  }, [protectedScreen, preferences.appLock, userId]);
  useEffect(() => {
    if (userId && security.verifiedRevision > 0 && AppState.currentState === "active" && consumeFreshSignIn(userId)) setUnlockedUser(userId);
  }, [userId, security.verifiedRevision]);
  async function unlock() {
    if (busy || !userId) return;
    autoAttempt.current=userId;
    const current = ++operation.current;
    setBusy(true); setMessage("");
    try {
      const result = await readWithDeadline(() => LocalAuthentication.authenticateAsync({ promptMessage: "Unlock HoopCheck", disableDeviceFallback: false, fallbackLabel: "Use device passcode", cancelLabel: "Cancel" }), 30000);
      if (current !== operation.current || identity.current !== userId) return;
      if (result.success) { setUnlockedUser(userId); setMessage(""); }
      else setMessage("Unable to unlock. Try again or use normal sign-in.");
    } catch {
      if (current === operation.current && identity.current === userId) setMessage("Device unlock did not finish. Try again or use normal sign-in below.");
    } finally {
      // Invalidate late bridge results after the deadline as well as account changes.
      if (current === operation.current) { operation.current++; setBusy(false); }
    }
  }
  async function normalSignIn() {
    if (busy) return;
    const current = ++operation.current;
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (current !== operation.current || identity.current !== userId) return;
      if (error) setMessage("Couldn’t sign out. Please try again.");
      // Only the actual SIGNED_OUT event may reveal the sign-in screen.
    } catch {
      if (current === operation.current && identity.current === userId) setMessage("Couldn’t prepare normal sign-in. Please try again.");
    } finally { if (current === operation.current) setBusy(false); }
  }
  const securityPending = Boolean(userId && security.phase !== "ready");
  const bootstrapping = !authReady || !ready || securityPending;
  const [completedInitialBoot, setCompletedInitialBoot] = useState(!bootstrapping);
  if (!bootstrapping && !completedInitialBoot) setCompletedInitialBoot(true);
  const brandAuthSkeleton = !completedInitialBoot;
  // Preserve the lock while a signed-in session revalidates, but don't replay
  // the branded cold-launch screen after the same owner has already loaded.
  const warmSecurityCheck = authReady && ready && Boolean(userId && readyOwner === userId) && security.phase === "loading";
  const needsLock = lockScreenRequired(authReady, ready, protectedScreen, preferences.appLock, !userId || unlockedUser !== userId) || securityPending;
  const needsOnboarding = allowOnboarding && ready && !preferences.onboardingDone;
  const recoveryMessage = startupError || restoreError || (userId && security.phase === "error" ? security.error : "");
  // Trigger once per genuine lock episode, only after storage and MFA have
  // resolved. Cancellation leaves the manual button available, never retries in a loop.
  const shouldAutoUnlock=Platform.OS==="ios"&&foreground&&authReady&&ready&&protectedScreen&&preferences.appLock&&security.phase==="ready"&&Boolean(userId)&&restoredOwner===userId&&unlockedUser!==userId&&!busy&&!recoveryMessage;
  useLayoutEffect(()=>{autoEligible.current=shouldAutoUnlock;},[shouldAutoUnlock]);
  useEffect(()=>{
    if(!shouldAutoUnlock||!userId||autoAttempt.current===userId)return;
    autoAttempt.current=userId;
    const current=operation.current;
    void Promise.all([LocalAuthentication.hasHardwareAsync(),LocalAuthentication.isEnrolledAsync()]).then(([hardware,enrolled])=>{
      if(hardware&&enrolled&&autoEligible.current&&AppState.currentState==="active"&&identity.current===userId&&operation.current===current)void unlock();
    }).catch(()=>{/* Manual unlock and normal sign-in remain available. */});
  },[shouldAutoUnlock,userId]);
  // One native presentation owns hydration, recovery, locking and onboarding.
  if (!needsLock && !needsOnboarding) return null;
  return <Modal visible={true} animationType={reduced || bootstrapping ? "none" : "fade"} onRequestClose={() => {}}>{authReady && ready && userId && security.phase === "challenge" && security.state?.owner === userId ? <MfaChallenge key={userId} state={security.state} onVerified={security.retry} /> : !needsLock ? <Onboarding key={userId ?? "guest"} signedIn={Boolean(userId)} /> : <View style={{ flex: 1, justifyContent: "center", backgroundColor: theme.background, padding: 24, gap: 16 }}>
    {bootstrapping ? <>
      {recoveryMessage ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: theme.foreground }}>{recoveryMessage}</Text> : Platform.OS !== "web" && warmSecurityCheck && !brandAuthSkeleton ? <View testID="warm-account-check" accessibilityRole="progressbar" accessibilityState={{busy:true}} accessibilityLabel="Checking your account"
        style={{alignSelf:"center",alignItems:"center",gap:12,paddingVertical:24}}>
        <ActivityIndicator color={theme.accent} accessible={false} />
        <Text style={{...theme.type.body,color:theme.foreground,textAlign:"center"}}>Checking your account…</Text>
      </View> : Platform.OS === "web" ? <HoopCheckLoading label="Preparing HoopCheck…" /> : brandAuthSkeleton ? <StartupHomeSkeleton branded /> : <StartupHomeSkeleton />}
      {recoveryMessage ? <Pressable accessibilityRole="button" onPress={() => { if (startupError) retryStartup?.(); if (restoreError) void retryRestore(); if (security.phase === "error") security.retry(); }} style={{ minHeight: 48, justifyContent: "center" }}><Text style={{ color: theme.accentText, fontSize: 16, fontWeight:"700" }}>Try again</Text></Pressable> : null}
      {recoveryMessage ? <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={() => void normalSignIn()} style={{ minHeight: 48, justifyContent: "center" }}><Text accessibilityLiveRegion="polite" style={{ color: theme.accentText, fontSize: 16, fontWeight:"700" }}>{busy ? "Preparing sign-in…" : "Use normal sign-in"}</Text></Pressable> : null}
    </> : <>
    <Animated.View entering={reduced ? undefined : FadeIn.duration(240)} style={{alignSelf:"center",width:"100%",maxWidth:420,alignItems:"center",gap:12,marginBottom:12}}>
      <BrandLogo animated />
      <Text accessibilityRole="header" style={{ color: theme.foreground, fontFamily:"HoopCheckDisplay", fontSize:28, lineHeight:34,textAlign:"center" }}>Unlock HoopCheck</Text>
      <Text style={{ color: theme.muted,textAlign:"center",fontSize:15,lineHeight:22 }}>Use Face ID, fingerprint, or your device passcode.</Text>
    </Animated.View>
    <Animated.View entering={reduced ? undefined : FadeInUp.duration(260)} style={{alignSelf:"center",width:"100%",maxWidth:420,gap:10}}>
      <Pressable accessibilityRole="button" accessibilityState={{busy,disabled:busy}} disabled={busy} onPress={() => void unlock()} style={({pressed})=>({minHeight:54,alignItems:"center",justifyContent:"center",borderRadius:16,backgroundColor:theme.button,opacity:busy?.65:pressed?.8:1})}><Text style={{color:theme.onButton,fontSize:16,fontWeight:"700"}}>{busy?"Please wait…":"Unlock"}</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void normalSignIn()} style={({pressed})=>({minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:16,borderWidth:1,borderColor:theme.border,opacity:busy?.65:pressed?.8:1})}><Text style={{color:theme.foreground,fontSize:15,fontWeight:"700"}}>Use normal sign-in</Text></Pressable>
    </Animated.View>
    </>}
    {message ? <Text accessibilityRole="alert" style={{ color: theme.foreground }}>{message}</Text> : null}
  </View>}</Modal>;
}
