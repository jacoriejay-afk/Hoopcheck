import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import { Button, GlassCard } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { readWithDeadline } from "../../src/native/readDeadline";
import { supabase } from "../../src/lib/supabase";
import { canOpenVerification, verificationWebsite } from "../../src/native/verificationEntry";

export default function VerificationCenter() {
  const t = useEntryTheme(), router = useRouter();
  const { account, loading, retry } = useNativeAccount();
  if (!account) return <View style={{ flex: 1, backgroundColor: t.background, padding: 20, gap: 12 }}>
    <Text style={{ color: t.foreground }}>{loading ? "Checking your account…" : "Verify access to your account first."}</Text>
    <Button secondary onPress={retry}>Retry account access</Button>
  </View>;
  if (!canOpenVerification(account.user.accountType)) return <View style={{ flex: 1, backgroundColor: t.background, padding: 20, gap: 12 }}>
    <Text accessibilityRole="header" style={{ color: t.foreground }}>Verification is available for player and coach accounts.</Text>
    <Button secondary onPress={() => router.replace("/account")}>Back to Account</Button>
  </View>;
  return <VerificationContent key={account.user.id + ":" + account.user.accountType} owner={account.user.id} role={account.user.accountType}/>;
}

function VerificationContent({ owner, role }: { owner: string; role: string }) {
  const t = useEntryTheme(), router = useRouter(), active = useActiveScreen();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const locked = useRef(false), scope = useRef(0);
  useEffect(() => { scope.current++; return () => { scope.current++; }; }, [active, owner, role]);
  async function openVerification() {
    if (!active || locked.current) return;
    locked.current = true; setBusy(true); setMessage("");
    const current = scope.current;
    try {
      const { data, error } = await readWithDeadline(() => supabase.auth.getSession());
      if (error || data.session?.user.id !== owner || scope.current !== current) throw Error("Session changed");
      // The browser authenticates independently. No token, ID, return target,
      // document or Stripe session secret is appended to the fixed HTTPS URL.
      await WebBrowser.openBrowserAsync(verificationWebsite);
    } catch {
      if (scope.current === current) setMessage("Unable to open verification. Check your connection and try again.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  useEffect(() => { if (active && !locked.current) setBusy(false); }, [active]);
  return <ScrollView style={{ flex: 1, backgroundColor: t.background }} contentContainerStyle={{ padding: 20, paddingBottom: 120, gap: 16 }}>
    <Text accessibilityRole="header" style={{ fontFamily: "HoopCheckDisplay", color: t.foreground, fontSize: 28 }}>Verification Center</Text>
    <GlassCard>
      <Text style={{ color: t.foreground, fontSize: 20, fontWeight: "700" }}>Identity verification</Text>
      <Text style={{ color: t.muted, lineHeight: 22 }}>Use your government ID or passport and a live selfie through HoopCheck’s existing secure verification provider. Sign in to the same HoopCheck account in the browser. The website shows eligibility and status.</Text>
    </GlassCard>
    <GlassCard>
      <Text style={{ color: t.foreground, fontSize: 20, fontWeight: "700" }}>Professional verification</Text>
      <Text style={{ color: t.muted, lineHeight: 22 }}>{role === "player" ? "Use the verification website to submit eligible professional evidence and check your request status. Career history alone does not establish verification." : "The verification website checks your coach eligibility and verification status."}</Text>
    </GlassCard>
    <Button disabled={!active || busy} onPress={() => void openVerification()}>{busy ? "Opening secure website…" : "Open secure verification website"}</Button>
    <Text style={{ color: t.muted }}>Documents stay within the existing verification workflow. Opening or returning from the website does not mark your profile verified.</Text>
    {message ? <Text accessibilityRole="alert" style={{ color: t.foreground }}>{message}</Text> : null}
    {role === "player" ? <Button secondary onPress={() => router.push({ pathname: "/players/[id]", params: { id: owner } })}>My Career Passport</Button> : null}
    <Button secondary onPress={() => router.push("/account/support")}>Verification help</Button>
  </ScrollView>;
}
