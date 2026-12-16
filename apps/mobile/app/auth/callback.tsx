import { accountStatusText, type AccountStatusKey } from "../../../../lib/mobile-copy/account-status-copy";
import { nativeDirection, nativeText } from "../../src/native/languageCopy";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { pendingSignup } from "../../src/native/socialSignup";
import { takeDestination } from "../../src/native/pendingDestination";
import { recordFreshSignIn } from "../../src/native/lockPolicy";
import { useEntryTheme, type EntryTheme } from "../../src/theme";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppOpening } from "../../components/AppOpening";
import { HoopCheckLoading } from "../../components/HoopCheckLoading";
import { BrandLogo } from "../../components/BrandLogo";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase, supabaseConfigurationError } from "../../src/lib/supabase";

export default function AuthCallback() {
  const { language } = useNativeLanguage();
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const { code, error_description, error: oauthError } = useLocalSearchParams<{ code?: string; error_description?: string; error?: string }>();
  const [message, setMessage] = useState<AccountStatusKey>("googleWorking");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function complete() {
      try {
        if (supabaseConfigurationError) throw new Error(supabaseConfigurationError);
        if (error_description || oauthError) throw new Error("Google sign-in was cancelled or denied.");
        if (!code || typeof code !== "string") throw new Error("Google sign-in returned no authorization code.");
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
        if (!data.user) throw new Error("Google sign-in did not return a user.");
        if (pendingSignup(data.user)) {
          if (active) router.replace({ pathname: "/sign-up", params: { social: "1" } });
          return;
        }
        recordFreshSignIn(data.user.id);
        const profile = await supabase.from("profiles").select("username").eq("id", data.user.id).maybeSingle();
        if (active) router.replace((profile.data && !profile.data.username?.trim() ? "/choose-username" : takeDestination() ?? "/dashboard") as "/dashboard");
      } catch {
        if (active) {
          setMessage(oauthError === "access_denied" ? "googleDenied" : "googleFailed");
          setFailed(true);
        }
      }
    }
    void complete();
    return () => { active = false; };
  }, [code, error_description, oauthError, router]);

  if (!failed && Platform.OS !== "web") return <View style={{ flex: 1 }}><AppOpening ready={false} label={accountStatusText(language, message)} /></View>;

  return <SafeAreaView style={styles.container}>
    {!failed ? <HoopCheckLoading label={accountStatusText(language, message)} /> : <View style={[styles.errorCard, { direction: nativeDirection(language) }]}><BrandLogo /><Text accessibilityRole="header" style={styles.title}>{accountStatusText(language, "signInUnavailable")}</Text><Text accessibilityRole="alert" style={styles.message}>{accountStatusText(language, message)}</Text><Pressable accessibilityRole="button" onPress={() => router.replace("/sign-in")} style={styles.retry}><Text style={styles.retryText}>{nativeText(language, "signIn")}</Text></Pressable></View>}
  </SafeAreaView>;
}

const createStyles = (theme: EntryTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background, justifyContent: "center", alignItems: "center", padding: 24 },
  errorCard:{width:"100%",maxWidth:480,alignItems:"center",gap:12,padding:20,borderWidth:1,borderColor:theme.border,borderRadius:theme.radius.hero,backgroundColor:theme.surface},
  title:{fontFamily:"HoopCheckDisplay",fontSize:28,lineHeight:34,color:theme.foreground,textAlign:"center"},
  message: { color: theme.muted, textAlign: "center", lineHeight:22 },
  retry: { minHeight:52, justifyContent:"center", alignItems:"center", width:"100%", backgroundColor: theme.button, paddingVertical: 14, paddingHorizontal: 20, borderRadius: theme.radius.control, marginTop: 20 },
  retryText: { color: theme.onButton, fontWeight: "700" },
});
