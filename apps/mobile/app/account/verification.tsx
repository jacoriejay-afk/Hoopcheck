import { guardNativeExternalAction } from "../../src/native/reviewRawEffects";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { nativeFeatureText } from "../../src/native/featureCopy";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { NativeProfessionalVerification } from "../../components/NativeProfessionalVerification";
import { professionalVerificationEnabled } from "../../src/native/professionalVerification";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import { Button, GlassCard } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { checkSessionBoundVerification, prepareSessionBoundIdentity } from "../../src/native/verificationSession";
import { supabase } from "../../src/lib/supabase";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core";
import { canOpenVerification, checkVerificationStatus, requestHostedIdentityTicket, verificationStatusLabel, hostedIdentityStartMessage, VerificationStatusUnavailable, type VerificationStatus } from "../../src/native/verificationEntry";
const hostedIdentity = Platform.OS !== "web" && process.env.EXPO_PUBLIC_HOOPCHECK_HOSTED_IDENTITY_ENABLED === "true";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";

export default function VerificationCenter() {
  const t = useEntryTheme(), router = useRouter();
  const { account, loading, error, retry } = useNativeAccount();
  if (!account) return <View style={{ flex: 1, backgroundColor: t.background, padding: t.spacing.lg, gap: t.spacing.md }}>
    <Text accessibilityLiveRegion="polite" style={{ color: t.foreground }}>{loading ? "Checking your account…" : error || "Verify access to your account first."}</Text>
    <Button secondary disabled={loading} onPress={retry}>Retry account access</Button>
  </View>;
  if (!canOpenVerification(account.user.accountType)) return <View style={{ flex: 1, backgroundColor: t.background, padding: t.spacing.lg, gap: t.spacing.md }}>
    <Text accessibilityRole="header" style={{ color: t.foreground }}>Verification is available for player and coach accounts.</Text>
    <Button secondary onPress={() => router.canGoBack() ? router.back() : router.replace("/account")}>Back to Account</Button>
  </View>;
  return <VerificationContent key={account.user.id + ":" + account.user.accountType} owner={account.user.id} role={account.user.accountType}/>;
}

function VerificationContent({ owner, role }: { owner: string; role: string }) {
  const professionalInApp = professionalVerificationEnabled && Platform.OS !== "web" && (role === "player" || role === "coach");
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const t = useEntryTheme(), router = useRouter(), active = useActiveScreen();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [returnRevision, setReturnRevision] = useState(0);
  const [androidHandoff, setAndroidHandoff] = useState(false);
  const pendingBrowser = useRef(false), browserLeft = useRef(false);
  const handoffTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const finishAndroidHandoff = useCallback(() => {
    if (!pendingBrowser.current) return;
    pendingBrowser.current = false; browserLeft.current = false;
    if (handoffTimer.current !== null) clearTimeout(handoffTimer.current);
    handoffTimer.current = null;
    if (mounted.current) {
      setAndroidHandoff(false);
      setReturnRevision(value => value + 1);
    }
  }, []);
  function beginAndroidHandoff() {
    pendingBrowser.current = true;
    browserLeft.current = false;
    setAndroidHandoff(true);
    // Custom Tabs may stay in the same Android activity.
    handoffTimer.current = setTimeout(finishAndroidHandoff, 15000);
  }
  const locked = useRef(false), scope = useRef(0);
  const pendingLaunch = useRef<AbortController | null>(null);
  const pendingCheck = useRef<AbortController | null>(null);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const listener=AppState.addEventListener("change", state=>{
      if (!pendingBrowser.current) return;
      if (state === "active" && browserLeft.current) finishAndroidHandoff();
      else if (state !== "active") browserLeft.current = true;
    });
    return ()=>{ listener.remove(); if (handoffTimer.current !== null) clearTimeout(handoffTimer.current); pendingBrowser.current=false; };
  }, [finishAndroidHandoff]);
  useEffect(() => {
    scope.current++;
    setStatus(null); setMessage(""); setChecking(false);
    return () => {
      scope.current++;
      const previous = pendingCheck.current;
      pendingCheck.current = null;
      previous?.abort();
      pendingLaunch.current?.abort();
    };
  }, [owner, role]);
  useEffect(() => {
    if (active) return;
    const previous = pendingCheck.current;
    pendingCheck.current = null;
    previous?.abort();
    setChecking(false);
  }, [active]);

  useEffect(() => {
    let observedToken: string | null = null;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const sameOwner = session?.user.id === owner;
      const nextToken = sameOwner ? session.access_token : null;
      const sameSession = observedToken && nextToken && sameAuthSessionToken(observedToken, nextToken);
      observedToken = nextToken;
      if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && sameSession) return;
      if (event !== "TOKEN_REFRESHED" && event !== "SIGNED_OUT" && event !== "USER_UPDATED" && event !== "SIGNED_IN") return;
      scope.current++;
      pendingCheck.current?.abort();
      pendingCheck.current = null;
      setStatus(null);
      pendingLaunch.current?.abort();
      setChecking(false);
      if (sameOwner) setReturnRevision(value => value + 1);
    });
    return () => subscription.unsubscribe();
  }, [owner]);

  const refreshStatus = useCallback(async () => {
    if (!active || locked.current || pendingBrowser.current || pendingCheck.current) return;
    setChecking(true); setMessage("");
    const current = scope.current;
    const controller = new AbortController();
    pendingCheck.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await checkSessionBoundVerification(supabase, owner, controller.signal, (token, signal) => checkVerificationStatus(token, signal, firstPartyJsonFetch, origin));
      if (scope.current !== current || controller.signal.aborted || pendingCheck.current !== controller) throw Error("Session changed");
      setStatus(result);
    } catch (failure) {
      if (scope.current === current && pendingCheck.current === controller) setStatus(null);
      if (scope.current === current && !controller.signal.aborted && pendingCheck.current === controller) setMessage(failure instanceof VerificationStatusUnavailable && failure.status === 503 ? "Identity service is temporarily unavailable. Your verification has not been changed." : failure instanceof VerificationStatusUnavailable && failure.status === 401 ? "Your sign-in could not be confirmed. Sign in again before checking verification." : "Unable to confirm identity verification status. Try again.");
      else if (scope.current === current && pendingCheck.current === controller) setMessage("Identity status check timed out. Try again.");
    } finally {
      clearTimeout(timer);
      // A canceled read may settle after a new focus has started another one.
      // Only its own controller can release the current request slot.
      if (pendingCheck.current === controller) {
        pendingCheck.current = null;
        if (mounted.current) setChecking(false);
      }
    }
  }, [active, owner]);
  // Read back the provider's current state on entry and after a secure
  // browser return. The same owner/token/scope guards apply to automatic reads.
  useEffect(() => { if (active) void refreshStatus(); }, [active, refreshStatus, returnRevision]);
  async function verifyInApp() {
    if (!hostedIdentity || !active || locked.current || pendingBrowser.current || status === "verified" || status === "processing") return;
    locked.current = true;
    const previous = pendingCheck.current;
    pendingCheck.current = null;
    previous?.abort();
    setChecking(false); setBusy(true); setMessage("");
    const current = scope.current;
    const controller = new AbortController();
    const isCurrent = () => mounted.current && scope.current === current && !controller.signal.aborted;
    pendingLaunch.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    let refresh = false;
    try {
      const ticket = await prepareSessionBoundIdentity(supabase, owner, controller.signal,
        (token, signal) => requestHostedIdentityTicket(token, signal, firstPartyJsonFetch, origin));
      clearTimeout(timer);
      if (!isCurrent()) return;
      if (ticket.status !== "requires_input") { refresh = true; return; }
      // The system browser receives only Stripe’s short-lived hosted URL.
      // Closing it never grants a badge. On Android the promise may resolve
      // on open; foreground/focus also refreshes the authoritative status.
      if (Platform.OS === "android") beginAndroidHandoff();
      try {
        const browser = await guardNativeExternalAction(()=>WebBrowser.openBrowserAsync(ticket.url));
        if (Platform.OS !== "android") refresh = true;
        else if (browser.type !== "opened") finishAndroidHandoff();
      } catch (error) {
        finishAndroidHandoff();
        throw error;
      }
    } catch (failure) {
      if (mounted.current && scope.current === current) {
        setMessage(hostedIdentityStartMessage(failure));
      }
    } finally {
      clearTimeout(timer);
      if (pendingLaunch.current === controller) pendingLaunch.current = null;
      locked.current = false;
      if (mounted.current) {
        setBusy(false);
        if (refresh) setReturnRevision(value => value + 1);
      }
    }
  }
  useEffect(() => { if (active && !locked.current) setBusy(false); }, [active]);
  const identityNeedsAction = status !== "verified" && status !== "processing";
  return <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1, backgroundColor: t.background }} contentContainerStyle={{ direction:nativeDirection(language),width:"100%",maxWidth:680,alignSelf:"center",padding:t.spacing.lg,paddingBottom:120,gap:t.spacing.lg }}>
    <Text accessibilityRole="header" style={{ ...t.type.title, color: t.foreground }}>{ft("Identity verification")}</Text>
    <Text style={{ ...t.type.ui, ...t.type.body, color: t.muted }}>Verify your identity, share your basketball credentials, and track your result.</Text>
    <GlassCard>
      <Text accessibilityRole="header" style={{ ...t.type.ui, ...t.type.section, color: t.foreground }}>1. Verify identity</Text>
      <Text style={{ ...t.type.ui, ...t.type.body, color: t.muted }}>{hostedIdentity ? "Use a government ID and live selfie in Stripe’s secure window. Close it when finished to return here." : "Identity verification checks your legal identity. Starting a new check is unavailable in this app version; you can still check the status or contact verification support."}</Text>
      <Text accessibilityLiveRegion="polite" style={{ color: t.foreground, fontWeight: "700" }}>{status ? verificationStatusLabel(status) : checking ? "Checking identity status…" : "Status not checked"}</Text>
      {hostedIdentity && identityNeedsAction ?
        <Button disabled={!active || busy || androidHandoff || checking} onPress={() => void verifyInApp()}>{busy ? "Opening verification…" : "Continue to secure ID check"}</Button> : null}
      <Button secondary disabled={!active || busy || androidHandoff || checking} onPress={() => void refreshStatus()}>{checking ? "Checking status…" : "Check identity verification status"}</Button>
      {message ? <Text accessibilityRole="alert" style={{ color: t.foreground }}>{message}</Text> : null}
    </GlassCard>
    {professionalInApp ?
      <NativeProfessionalVerification key={owner+":"+role} owner={owner} role={role === "coach" ? "coach" : "player"} otherBusy={busy} /> : <GlassCard>
      <Text style={{ ...t.type.ui, ...t.type.section, color: t.foreground }}>2. Basketball credentials</Text>
      <Text style={{ ...t.type.ui, ...t.type.body, color: t.muted }}>{role === "player" ? "Evidence submission is unavailable in this app version. Career history alone does not establish verification." : "Professional coach verification is not available in this app version."}</Text>
      <Text accessibilityRole="header" style={{ ...t.type.ui, ...t.type.section, color: t.foreground }}>3. Verification result</Text>
      <Text style={{ color: t.muted }}>Professional status is unavailable in this app version.</Text>
    </GlassCard>}
    {role === "player" ? <Button secondary onPress={() => router.push({ pathname: "/players/[id]", params: { id: owner, section: "passport" } })}>My Career Passport</Button> : null}
    {role === "player" ? <Button secondary onPress={() => router.push("/account/career-history")}>Manage Career Passport</Button> : null}
    <Button secondary onPress={() => router.push("/account/support")}>{ft("Verification help")}</Button>
  </ScrollView>;
}
