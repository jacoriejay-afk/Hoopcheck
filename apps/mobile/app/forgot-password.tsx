import { useNativeCaptcha } from "../components/NativeCaptcha";
import { GlassCard, Input, Button } from "../src/primitives";
import { BrandLogo } from "../components/BrandLogo";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import { useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, Pressable } from "react-native";
import { AppText as Text } from "../components/AppText";
import { Link } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase, supabaseConfigurationError } from "../src/lib/supabase";
import { nativeRecoveryRedirect, recoveryRequestMessage, requestRecoveryEmail } from "../../../lib/auth/password-recovery";
import { canonicalWebOrigin } from "../src/native/deepLinks";

export default function ForgotPasswordScreen() {
  const captcha = useNativeCaptcha();
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [requested, setRequested] = useState(false);

  async function sendReset() {
    if (inFlight.current) return;
    if (supabaseConfigurationError) { Alert.alert("Setup required", supabaseConfigurationError); return; }
    if (!email.trim()) { Alert.alert("Email required", "Enter the email address associated with your account."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { Alert.alert("Invalid email", "Enter a valid email address."); return; }
    inFlight.current = true; setBusy(true);
    try {
      const redirectTo = nativeRecoveryRedirect(process.env.EXPO_PUBLIC_HOOPCHECK_RECOVERY_ORIGIN?.trim() || canonicalWebOrigin);
      const captchaToken = await captcha.requestToken();
      const started = await requestRecoveryEmail(() => supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo, ...(captchaToken ? { captchaToken } : {}) }));
      if (!started) { Alert.alert("Please wait", "Wait one minute before requesting another recovery email."); return; }
      setRequested(true);
      Alert.alert("Check your email", recoveryRequestMessage);
    } catch {
      Alert.alert("Recovery unavailable", "Try requesting a password reset from the HoopCheck website.");
    } finally { inFlight.current = false; setBusy(false); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingVertical: 16, paddingHorizontal:16, justifyContent:"center" }}>
        <GlassCard style={styles.container}>
          <View style={{alignItems:"center",marginBottom:18}}><BrandLogo /></View>
          <Text accessibilityRole="header" style={[styles.title, { fontFamily: "HoopCheckDisplay", fontWeight: "400" }]}>Reset password</Text>
          <Text style={styles.subtitle}>Enter your account email to request a recovery message.</Text>
          <Text style={styles.label}>Email</Text>
          <Input accessibilityLabel="Email" placeholderTextColor={theme.muted} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" style={styles.input} placeholder="you@example.com" />
          <Button onPress={sendReset} disabled={busy} style={[styles.button, busy && styles.dim]}><Text style={styles.buttonText}>{busy ? "Sending…" : requested ? "Resend recovery email" : "Send recovery email"}</Text></Button>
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
  title: { fontSize: 29, fontWeight: "800", color: theme.foreground },
  subtitle: { color: theme.muted, fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 20 },
  label: { color: theme.foreground, fontWeight: "700", marginBottom: 8 },
  input: { minHeight: 50, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius.control, backgroundColor: theme.input, paddingHorizontal: 14, color: theme.foreground, fontSize: 16 },
  button: { minHeight: 52, borderRadius: theme.radius.control, backgroundColor: theme.button, alignItems: "center", justifyContent: "center", marginTop: 24 },
  dim: { opacity: 0.65 }, buttonText: { color: theme.onButton, fontWeight: "800" },
  linkTarget: { minHeight:44, justifyContent:"center", marginTop:8 },
  link: { color: theme.accentText, fontWeight: "700", textAlign: "center", fontSize:14, textDecorationLine:"underline" },
});
