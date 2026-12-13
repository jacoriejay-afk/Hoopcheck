import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { LanguagePicker } from "../components/LanguagePicker";
import { nativeText,nativeDirection,type NativeLanguageKey } from "../src/native/languageCopy";
import { useNativeCaptcha } from "../components/NativeCaptcha";
import AppleSignIn from "../components/AppleSignIn";
import { nativeCareerClaimsEnabled } from "../src/native/careerClaims";
import { consumeCareerSignup } from "../src/native/careerSignup";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { recordFreshSignIn } from "../src/native/lockPolicy";
import { takeDestination } from "../src/native/pendingDestination";
import { Input, Button } from "../src/primitives";
import { BrandLogo } from "../components/BrandLogo";
import { useMotionSetting } from "../src/motion/Provider";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Link, useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase, supabaseConfigurationError } from "../src/lib/supabase";

export default function SignInScreen() {
  const {guestLanguage:language,setGuestLanguage}=useNativeLanguage();
  const t=(key:NativeLanguageKey)=>nativeText(language,key);
  const captcha = useNativeCaptcha();
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  function updateBusy(value: boolean) { inFlight.current = value; setBusy(value); }
  const [showPassword, setShowPassword] = useState(false);
  const reduced = useMotionSetting();
  const entry = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { entry.set(withTiming(1, { duration: reduced ? 0 : 220 })); }, [entry, reduced]);
  const heroMotion = useAnimatedStyle(() => ({ opacity: .94 + entry.get() * .06,
    transform: [{ translateY: 6 * (1 - entry.get()) }] }));
  const formMotion = useAnimatedStyle(() => ({ opacity: .96 + entry.get() * .04,
    transform: [{ translateY: 8 * (1 - entry.get()) }] }));

  async function signIn() {
    if (inFlight.current) return;
    if (supabaseConfigurationError) { Alert.alert("Setup required", supabaseConfigurationError); return; }
    if (!email.trim() || !password) { Alert.alert(t("signIn"), t("missingCredentials")); return; }
    updateBusy(true);
    let stage: "authentication" | "profile" = "authentication";
    try {
      const captchaToken = await captcha.requestToken();
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password, ...(captchaToken ? { options: { captchaToken } } : {}) });
      if (error) throw error;
      if (!data.user) throw new Error("Sign-in did not return an account. Please try again.");
      stage = "profile";
      const profile = data.user ? await supabase.from("profiles").select("username,account_type").eq("id", data.user.id).maybeSingle() : null;
      recordFreshSignIn(data.user.id);
      if (nativeCareerClaimsEnabled && profile?.data?.account_type === "player" && profile.data.username?.trim() && await consumeCareerSignup(AsyncStorage, data.user.id)) {
        const {data:{session}} = await supabase.auth.getSession();
        if (session?.user.id !== data.user.id) return;
        router.replace((takeDestination() ?? "/account/career-history") as "/account/career-history");
      } else {
        router.replace((profile?.data && !profile.data.username?.trim() ? "/choose-username" : takeDestination() ?? "/dashboard") as "/dashboard");
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Please try again.";
      Alert.alert(stage === "authentication" ? "Authentication failed" : "Profile loading failed", detail);
    } finally { updateBusy(false); }
  }

  async function signInWithGoogle() {
    if (inFlight.current) return;
    if (supabaseConfigurationError) { Alert.alert("Setup required", supabaseConfigurationError); return; }
    updateBusy(true);
    try {
      const redirectTo = Linking.createURL("auth/callback");
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) throw error;
      if (!data.url) throw new Error("Google sign-in URL was not returned.");
      await Linking.openURL(data.url);
    } catch (error) {
      Alert.alert("Google sign-in unavailable", error instanceof Error ? error.message : "Please try again.");
    } finally { updateBusy(false); }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <LinearGradient colors={[theme.background, theme.elevatedSurface, theme.accentSurface]} start={{ x:0, y:0 }}
        end={{ x:1, y:1 }} style={StyleSheet.absoluteFill}/>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scroll,{direction:nativeDirection(language)}]}>
          <Animated.View style={[styles.brand, heroMotion]}>
            <BrandLogo />
          </Animated.View>
          <Animated.View style={[styles.container, formMotion]}>
            <LinearGradient colors={[theme.elevatedSurface, theme.background]}
              start={{x:0,y:0}} end={{x:1,y:1}}
              style={[StyleSheet.absoluteFill, {borderRadius:theme.radius.hero}]}/>
            <View style={styles.edge} pointerEvents="none"/>
            <Text accessibilityRole="header" style={styles.title}>{t("welcomeBack")}</Text>
            <Text style={styles.subtitle}>{t("signInSubtitle")}</Text>
            <LanguagePicker value={language} onChange={setGuestLanguage} disabled={busy}/>
            <Text style={styles.label}>{t("email")}</Text>
            <View style={styles.field}>
              <Ionicons name="mail-outline" size={20} color={theme.accentSoft}/>
              <Input autoCapitalize="none" autoComplete="email" keyboardType="email-address"
                value={email} onChangeText={setEmail} placeholder="you@example.com"
                placeholderTextColor={theme.muted} style={styles.input} accessibilityLabel={t("email")}/>
            </View>
            <View style={styles.passwordHeader}>
              <Text style={styles.label}>{t("password")}</Text>
              <Link href="/forgot-password" asChild><Pressable accessibilityRole="link" style={({pressed})=>[styles.linkTarget,pressed&&styles.buttonDim]}><Text style={styles.link}>{t("forgotPassword")}</Text></Pressable></Link>
            </View>
            <View style={styles.field}>
              <Ionicons name="lock-closed-outline" size={20} color={theme.accentSoft}/>
              <Input value={password} onChangeText={setPassword}
                placeholder={t("password")} placeholderTextColor={theme.muted}
                secureTextEntry={!showPassword} autoComplete="password"
                style={styles.input} accessibilityLabel={t("password")}/>
              <Pressable accessibilityRole="button"
                accessibilityLabel={showPassword ? t("hidePassword") : t("showPassword")}
                onPress={() => setShowPassword(v => !v)}
                style={styles.eye}>
                <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"}
                  size={21} color={theme.foreground}/>
              </Pressable>
            </View>
            <Button onPress={signIn} disabled={busy} style={({pressed}) => [
              styles.button, (pressed || busy) && styles.buttonDim,
            ]}>
              <Text style={styles.buttonText}>{busy ? t("signingIn") : t("signIn")}</Text>
            </Button>
            <View style={styles.dividerRow}><View style={styles.line}/>
              <Text style={styles.dividerText}>OR</Text><View style={styles.line}/></View>
            <Button secondary accessibilityLabel={t("continueGoogle")}
              onPress={signInWithGoogle} disabled={busy} style={styles.googleButton}>
              <Ionicons name="logo-google" size={18} color={theme.foreground}/>
              <Text style={styles.googleText}>{t("continueGoogle")}</Text>
            </Button>
            <AppleSignIn disabled={busy} onBusyChange={updateBusy} />
            <Text style={styles.signupPrompt}>{t("newMember")}{" "}
              <Link href="/sign-up" style={styles.link}>{t("create")}</Link>
            </Text>
          </Animated.View>
          <Link href="/" asChild><Pressable accessibilityRole="link" style={({pressed})=>[styles.linkTarget,pressed&&styles.buttonDim]}><Text style={styles.backLink}>{t("backWelcome")}</Text></Pressable></Link>
        </ScrollView>
      </KeyboardAvoidingView>
      {captcha.challenge}
    </SafeAreaView>
  );
}

const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safeArea: { flex:1, backgroundColor:theme.background }, flex:{flex:1},
  scroll: { flexGrow:1, justifyContent:"center", paddingHorizontal:16, paddingTop:18, paddingBottom:26, width:"100%", maxWidth:480, alignSelf:"center" },
  brand: { alignItems:"center", marginTop:12, marginBottom:18, gap:10 },
  container: { borderRadius:theme.radius.hero, borderWidth:1, borderColor:theme.border,
    paddingHorizontal:17, paddingVertical:20, overflow:"hidden" },
  edge: { position:"absolute",left:19,right:19,top:0,height:3,borderRadius:4,backgroundColor:theme.accent },
  title: { color:theme.foreground, fontSize:28, lineHeight:34, fontWeight:"400", fontFamily:theme.type.display.fontFamily },
  subtitle: { color:theme.muted, fontSize:13, lineHeight:19, marginTop:3, marginBottom:10 },
  label: { color:theme.foreground, fontSize:13, fontWeight:"700", marginBottom:7, marginTop:13 },
  field: { minHeight:50, borderWidth:1, borderColor:theme.border,
    borderRadius:theme.radius.control, backgroundColor:theme.input, paddingLeft:13, paddingRight:4,
    flexDirection:"row", alignItems:"center", gap:8 },
  input: { flex:1, minWidth:0, borderWidth:0, minHeight:48, paddingHorizontal:0,
    backgroundColor:"transparent", color:theme.foreground, fontSize:15 },
  passwordHeader: { flexDirection:"row", alignItems:"center", justifyContent:"space-between" },
  eye: { width:44, height:48, justifyContent:"center", alignItems:"center" },
  link: { color:theme.accentText, fontWeight:"700", fontSize:14, textDecorationLine:"underline" },
  button: { minHeight:52, borderRadius:theme.radius.control, backgroundColor:theme.button,
    borderColor:theme.accent, alignItems:"center",justifyContent:"center", marginTop:22 },
  buttonDim:{opacity:.7},
  buttonText:{color:theme.onButton,fontSize:16,fontWeight:"800"},
  dividerRow:{ flexDirection:"row",alignItems:"center",gap:12,marginTop:18,marginBottom:6 },
  line:{ flex:1,height:1,backgroundColor:theme.border },
  dividerText:{color:theme.muted,fontSize:11,fontWeight:"700",letterSpacing:1.2},
  googleButton:{minHeight:52,marginTop:6,borderRadius:theme.radius.control,backgroundColor:theme.surface,
    borderColor:theme.border,flexDirection:"row",gap:11},
  googleText:{color:theme.foreground,fontWeight:"700",fontSize:14},
  signupPrompt:{color:theme.muted,textAlign:"center",marginTop:20,fontSize:13},
  linkTarget:{minHeight:44,justifyContent:"center",paddingHorizontal:4},
  backLink:{color:theme.accentText,textAlign:"center",fontWeight:"700",fontSize:14,textDecorationLine:"underline"},
});
