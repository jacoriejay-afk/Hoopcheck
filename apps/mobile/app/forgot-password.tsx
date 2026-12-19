import { BrandHeading } from "../components/BrandHeading";
import { useNativeCaptcha } from "../components/NativeCaptcha";
import { GlassCard, Input, Button } from "../src/primitives";
import { BrandLogo } from "../components/BrandLogo";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, Pressable } from "react-native";
import { AppText as Text } from "../components/AppText";
import { Link } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase, supabaseConfigurationError } from "../src/lib/supabase";
import { nativeRecoveryRedirect, recoveryRequestMessage, requestRecoveryEmail } from "../../../lib/auth/password-recovery";
import { takeRecoveryEmail } from "../src/native/recoveryEmail";
import { canonicalWebOrigin } from "../src/native/deepLinks";

export default function ForgotPasswordScreen() {
  const captcha = useNativeCaptcha();
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const [email, setEmail] = useState("");
  useEffect(()=>{const prefill=takeRecoveryEmail();if(prefill)setEmail(current=>current||prefill);},[]);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [requested, setRequested] = useState(false);
  const [notice, setNotice] = useState("");

  async function sendReset() {
    if (inFlight.current) return;
    if (supabaseConfigurationError) { Alert.alert("Setup required", supabaseConfigurationError); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setNotice("Enter a valid email address."); return; }
    inFlight.current = true; setBusy(true); setNotice("");
    try {
      const redirectTo = nativeRecoveryRedirect(process.env.EXPO_PUBLIC_HOOPCHECK_RECOVERY_ORIGIN?.trim() || canonicalWebOrigin);
      const captchaToken = await captcha.requestToken();
      const started = await requestRecoveryEmail(() => supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo, ...(captchaToken ? { captchaToken } : {}) }));
      if (!started) { setNotice("Wait one minute before requesting another recovery email."); return; }
      setRequested(true);
      setNotice(recoveryRequestMessage);
    } catch {
      setNotice("Couldn’t complete the security check. Try again or request a reset on hoopcheck.online.");
    } finally { inFlight.current = false; setBusy(false); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingVertical: 16, paddingHorizontal:16, justifyContent:"center" }}>
        <GlassCard style={styles.container}>
          <View style={{alignItems:"center",marginBottom:18}}><BrandLogo /></View>
          <BrandHeading accessibilityRole="header" size="hero">Reset password</BrandHeading>
          <Text style={styles.subtitle}>Enter your account email to request a recovery message.</Text>
          <Text style={styles.label}>Email</Text>
          <Input accessibilityLabel="Email" placeholderTextColor={theme.muted} value={email} editable={!busy} onChangeText={value=>{setEmail(value);setRequested(false);setNotice("");}} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" returnKeyType="send" onSubmitEditing={()=>void sendReset()} style={styles.input} placeholder="you@example.com" />
          <Button onPress={sendReset} disabled={busy} style={[styles.button, busy && styles.dim]}><Text style={styles.buttonText}>{busy ? "Sending…" : requested ? "Resend recovery email" : "Send recovery email"}</Text></Button>
          {notice?<Text accessibilityRole="alert" style={styles.subtitle}>{notice}</Text>:null}
          <Link href="/sign-in" asChild><Pressable accessibilityRole="link" style={styles.linkTarget}><Text style={styles.link}>Back to sign in</Text></Pressable></Link>
        </GlassCard>
        </ScrollView>
      </KeyboardAvoidingView>
      {captcha.challenge}
    </SafeAreaView>
  );
}
const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background }, flex: { flex: 1 },
  container: { width: "100%", maxWidth: 480, alignSelf: "center", justifyContent: "center", padding: 20, borderRadius: theme.radius.hero },
  subtitle: { color: theme.muted, fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 20 },
  label: { color: theme.foreground, fontWeight: "700", marginBottom: 8 },
  input: { minHeight: 50, borderColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, backgroundColor: "transparent", paddingHorizontal: 14, color: theme.foreground, fontSize: 16 },
  button: { minHeight: 52, borderRadius: theme.radius.control, backgroundColor: theme.button, alignItems: "center", justifyContent: "center", marginTop: 24 },
  dim: { opacity: 0.65 }, buttonText: { color: theme.onButton, fontWeight: "800" },
  linkTarget: { minHeight:44, justifyContent:"center", marginTop:8 },
  link: { color: theme.accentText, fontWeight: "700", textAlign: "center", fontSize:14, textDecorationLine:"underline" },
});
