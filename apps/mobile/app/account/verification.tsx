import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { nativeFeatureText } from "../../src/native/featureCopy";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import { Button, GlassCard } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { readWithDeadline } from "../../src/native/readDeadline";
import { checkSessionBoundVerification } from "../../src/native/verificationSession";
import { supabase } from "../../src/lib/supabase";
import { nativeCareerClaimsEnabled } from "../../src/native/careerClaims";
import { NATIVE2_ENABLED } from "../../src/lib/native2/contracts";
import { canOpenVerification, verificationTarget, checkVerificationStatus, verificationStatusLabel, type VerificationStatus } from "../../src/native/verificationEntry";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";

export default function VerificationCenter() {
  const t = useEntryTheme(), router = useRouter();
  const { account, loading, retry } = useNativeAccount();
  if (!account) return <View style={{ flex: 1, backgroundColor: t.background, padding: t.spacing.lg, gap: t.spacing.md }}>
    <Text style={{ color: t.foreground }}>{loading ? "Checking your account…" : "Verify access to your account first."}</Text>
    <Button secondary onPress={retry}>Retry account access</Button>
  </View>;
  if (!canOpenVerification(account.user.accountType)) return <View style={{ flex: 1, backgroundColor: t.background, padding: t.spacing.lg, gap: t.spacing.md }}>
    <Text accessibilityRole="header" style={{ color: t.foreground }}>Verification is available for player and coach accounts.</Text>
    <Button secondary onPress={() => router.replace("/account")}>Back to Account</Button>
  </View>;
  return <VerificationContent key={account.user.id + ":" + account.user.accountType} owner={account.user.id} role={account.user.accountType}/>;
}

function VerificationContent({ owner, role }: { owner: string; role: string }) {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const t = useEntryTheme(), router = useRouter(), active = useActiveScreen();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [returnRevision, setReturnRevision] = useState(0);
  const locked = useRef(false), scope = useRef(0);
  const mounted = useRef(true), pendingCheck = useRef<AbortController | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    scope.current++;
    setStatus(null); setMessage(""); setChecking(false);
    return () => {
      scope.current++;
      const previous = pendingCheck.current;
      pendingCheck.current = null;
      previous?.abort();
    };
  }, [active, owner, role]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const sameOwner = session?.user.id === owner;
      if (event !== "TOKEN_REFRESHED" && event !== "SIGNED_OUT" && event !== "USER_UPDATED" && (event !== "SIGNED_IN" || sameOwner)) return;
      scope.current++;
      pendingCheck.current?.abort();
      pendingCheck.current = null;
      setStatus(null);
      setChecking(false);
      if (sameOwner) setReturnRevision(value => value + 1);
    });
    return () => subscription.unsubscribe();
  }, [owner]);

  const refreshStatus = useCallback(async () => {
    if (!active || locked.current || pendingCheck.current) return;
    setChecking(true); setStatus(null); setMessage("");
    const current = scope.current;
    const controller = new AbortController();
    pendingCheck.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await checkSessionBoundVerification(supabase, owner, controller.signal, (token, signal) => checkVerificationStatus(token, signal, firstPartyJsonFetch, origin));
      if (scope.current !== current || controller.signal.aborted || pendingCheck.current !== controller) throw Error("Session changed");
      setStatus(result);
    } catch {
      if (scope.current === current && !controller.signal.aborted && pendingCheck.current === controller) setMessage("Unable to confirm identity verification status. Try again or use the verification website.");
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
  async function openVerification() {
    if (!active || locked.current) return;
    locked.current = true;
    const previous = pendingCheck.current;
    pendingCheck.current = null;
    previous?.abort();
    setChecking(false); setBusy(true); setMessage("");
    const current = scope.current;
    let opened = false;
    try {
      const { data, error } = await readWithDeadline(() => supabase.auth.getSession());
      if (error || data.session?.user.id !== owner || scope.current !== current) throw Error("Session changed");
      // The browser authenticates independently. No token, ID, return target,
      // document or Stripe session secret is appended to the fixed HTTPS URL.
      await WebBrowser.openBrowserAsync(verificationTarget(origin,"/verification"));
      opened = true;
    } catch {
      if (scope.current === current) setMessage("Unable to open verification. Check your connection and try again.");
    } finally {
      locked.current = false;
      if (mounted.current) {
        setBusy(false);
        if (opened) setReturnRevision(value => value + 1);
      }
    }
  }
  useEffect(() => { if (active && !locked.current) setBusy(false); }, [active]);
  return <ScrollView style={{ flex: 1, backgroundColor: t.background }} contentContainerStyle={{ direction:nativeDirection(language),width:"100%",maxWidth:680,alignSelf:"center",padding:t.spacing.lg,paddingBottom:120,gap:t.spacing.lg }}>
    <Text accessibilityRole="header" style={{ ...t.type.title, color: t.foreground }}>{ft("Verification Center")}</Text>
      <Text style={{color:t.accentText,fontWeight:"800"}}>HOOPCHECK VERIFIED</Text>
    <GlassCard>
      <Text style={{ ...t.type.ui, ...t.type.section, color: t.foreground }}>{ft("Identity verification")}</Text>
      <Text style={{ ...t.type.ui, ...t.type.body, color: t.muted }}>Use your government ID or passport and a live selfie through HoopCheck’s existing secure verification provider. Sign in to the same HoopCheck account in the browser. The website checks eligibility and accepts documents. You can check the current identity status here after completing the secure process.</Text>
      <Text accessibilityLiveRegion="polite" style={{ color: t.foreground, fontWeight: "700" }}>{active && status ? verificationStatusLabel(status) : checking ? "Checking identity status…" : "Status not checked"}</Text>
      <Button secondary disabled={!active || busy || checking} onPress={() => void refreshStatus()}>{checking ? "Checking status…" : "Check identity verification status"}</Button>
    </GlassCard>
    <GlassCard>
      <Text style={{ ...t.type.ui, ...t.type.section, color: t.foreground }}>{ft("Professional verification")}</Text>
      <Text style={{ ...t.type.ui, ...t.type.body, color: t.muted }}>{role === "player" ? "Use the verification website to submit eligible professional evidence and check your request status. Career history alone does not establish verification." : "The verification website checks your coach eligibility and verification status."}</Text>
    </GlassCard>
    <Button disabled={!active || busy} onPress={() => void openVerification()}>{busy ? "Opening secure website…" : "Open secure verification website"}</Button>
    <Text style={{ color: t.muted }}>Documents stay within the existing verification workflow. Opening or returning from the website does not mark your profile verified.</Text>
    {message ? <Text accessibilityRole="alert" style={{ color: t.foreground }}>{message}</Text> : null}
    {role === "player" ? <Button secondary onPress={() => router.push({ pathname: "/players/[id]", params: { id: owner } })}>My Career Passport</Button> : null}
    {role === "player" && nativeCareerClaimsEnabled ? <Button secondary onPress={() => router.push("/account/career-history")}>Manage my career history</Button> : null}
    {role === "player" && NATIVE2_ENABLED.verificationVideo ? <Button secondary onPress={() => router.push("/account/verification-video")}>Record private verification video</Button> : null}
    <Button secondary onPress={() => router.push("/account/support")}>{ft("Verification help")}</Button>
  </ScrollView>;
}
