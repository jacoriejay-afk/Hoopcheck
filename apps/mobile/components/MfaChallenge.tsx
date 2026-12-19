import { normalizeMfaEntry } from "../../../lib/auth/normalize-mfa-entry";
import { useEffect, useRef, useState } from "react";
import { AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { BrandHeading } from "./BrandHeading";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { accountSecurityText } from "../../../lib/mobile-copy/account-security-copy";
import { accountStatusText } from "../../../lib/mobile-copy/account-status-copy";
import { devicePrivacyText } from "../../../lib/mobile-copy/device-privacy-copy";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";
import { mfaChallengeCopy } from "../../../lib/mobile-copy/mfa-challenge-copy";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { verifyTotp, type MfaState } from "../../../lib/auth/mfa-core";
export function MfaChallenge({ state, onVerified }: { state: MfaState; onVerified: () => void }) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const { width } = useWindowDimensions();
  const direction = nativeDirection(language);
  const copy = mfaChallengeCopy(language);
  const paragraph = { writingDirection: direction, textAlign: direction === "rtl" ? "right" : "left" } as const;
  const factors = state.factors.filter(factor => factor.verified && factor.type === "totp");
  const [selected, setSelected] = useState(factors[0]?.id ?? ""); const [code, setCode] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState<"" | "freshCode" | "signOutError">(""); const active = useRef(true);
  const action = useRef(false);
  const factorId = factors.find(factor => factor.id === selected)?.id ?? factors[0]?.id;
  useEffect(() => { active.current = true; const listener = AppState.addEventListener("change", value => { if (value !== "active") setCode(""); }); return () => { active.current = false; listener.remove(); }; }, []);
  async function verify() {
    if (action.current || !factorId || !/^\d{6}$/.test(code)) return;
    action.current = true;
    const input = code; setCode(""); setBusy(true); setMessage("");
    try { await verifyTotp(supabase, state.owner, factorId, input); if (active.current) onVerified(); }
    catch { if (active.current) setMessage("freshCode"); }
    finally { action.current = false; if (active.current) setBusy(false); }
  }
  async function signOut() {
    if (action.current) return; action.current = true; setCode(""); setBusy(true); setMessage("");
    try { const result = await supabase.auth.signOut({ scope: "local" }); if (result.error) throw result.error; }
    catch { if (active.current) setMessage("signOutError"); }
    finally { action.current = false; if (active.current) setBusy(false); }
  }
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}><SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <StatusBar style={theme.dark?"light":"dark"}/>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: width <= 360 ? 16 : 28, paddingVertical: 20 }}>
        <View style={{ alignSelf: "center", width: "100%", maxWidth: 520, direction, gap: 16 }}>
          <BrandHeading accessibilityRole="header" size="page" style={paragraph}>{copy.heading}</BrandHeading>
          <Text style={{ ...paragraph, color: theme.muted }}>{copy.instructions}</Text>
          {factors.length ? <>
            <View accessibilityRole="radiogroup" accessibilityLabel={copy.method} style={{ gap: 8 }}>
              {factors.map(factor => <Pressable key={factor.id} accessibilityRole="radio" accessibilityLabel={factor.name} accessibilityState={{ checked: factorId === factor.id }} disabled={busy} onPress={() => { setSelected(factor.id); setCode(""); }} style={{ minHeight: 48, padding: 12, borderWidth: 1, borderColor: factorId === factor.id ? theme.accent : theme.border, borderRadius: 12 }}>
                <Text style={{ ...paragraph, color: theme.foreground }}>{factor.name}</Text>
              </Pressable>)}
            </View>
            <TextInput testID="mfa-code" accessibilityLabel={accountSecurityText(language,"Six-digit authenticator code")} value={code} onChangeText={value => setCode(normalizeMfaEntry(value))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} editable={!busy} style={{ minHeight: 52, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 12, color: theme.foreground, backgroundColor: theme.input, fontSize: 20, letterSpacing: 4, direction: "ltr", writingDirection: "ltr", textAlign: "left" }} />
            <Button disabled={busy || !factorId || code.length !== 6} onPress={() => void verify()}>{busy ? accountSecurityText(language,"Verifying security settings…") : copy.verify}</Button>
          </> : <Text style={{ ...paragraph, color: theme.foreground }}>{copy.unavailable}</Text>}
          <Button secondary disabled={busy} onPress={() => void signOut()}>{settingsAlertText(language,"signOutDevice")}</Button>
          {message ? <Text selectable accessibilityRole="alert" style={{ ...paragraph, color: theme.foreground }}>{message === "freshCode" ? accountStatusText(language,message) : devicePrivacyText(language,message)}</Text> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView></SafeAreaProvider>;
}
