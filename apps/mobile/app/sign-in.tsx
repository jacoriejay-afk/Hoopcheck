import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { readReviewSession } from "../../../lib/auth/apple-review-context";
import { nativeEnvironment } from "../src/lib/runtimeEnvironment";
import { BrandHeading } from "../components/BrandHeading";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { LanguagePicker } from "../components/LanguagePicker";
import { nativeText,nativeDirection,type NativeLanguageKey } from "../src/native/languageCopy";
import { useNativeCaptcha } from "../components/NativeCaptcha";
import AppleSignIn from "../components/AppleSignIn";
import { consumeSignupMembership, signupMembershipRoute } from "../src/native/signup-membership";
import { consumeCareerSignup } from "../src/native/careerSignup";
import AsyncStorage from "../src/lib/scopedAsyncStorage";
import { recordFreshSignIn } from "../src/native/lockPolicy";
import { rememberRecoveryEmail, takeSwitchEmail } from "../src/native/recoveryEmail";
import { takeDestination } from "../src/native/pendingDestination";
import { Input, Button } from "../src/primitives";
import { BrandLockup } from "../components/BrandLockup";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import {accountPickerKey,parseRememberedEmails} from "../../../lib/auth/remembered-accounts";
import {rememberedEmailWrites} from "../src/native/rememberedEmailWrites";
import {readWithDeadline} from "../src/native/readDeadline";
import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../components/AppText";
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
  const [remember,setRemember]=useState(false),[accounts,setAccounts]=useState<string[]>([]);
  const rememberedRead=useRef(0);
  const [formError, setFormError] = useState("");
  useEffect(()=>{
    const selected=takeSwitchEmail();
    if(selected){setEmail(selected);setRemember(true);}
  },[]);
  useEffect(()=>{const request=++rememberedRead.current;void readWithDeadline(()=>AsyncStorage.getItem(accountPickerKey),2000).then(value=>{if(rememberedRead.current===request)setAccounts(parseRememberedEmails(value));}).catch(()=>{});return()=>{rememberedRead.current++;};},[]);

  async function signIn() {
    if (inFlight.current) return;
    if (supabaseConfigurationError) { Alert.alert("Setup required", supabaseConfigurationError); return; }
    if (!email.trim() || !password) { setFormError(t("missingCredentials")); return; }
    const signInEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signInEmail)) { setFormError("Enter the email address you use for HoopCheck."); return; }
    setFormError("");
    updateBusy(true);
    let stage: "authentication" | "profile" = "authentication";
    try {
      const captchaToken = await captcha.requestToken();
      const { data, error } = await supabase.auth.signInWithPassword({ email: signInEmail, password, ...(captchaToken ? { options: { captchaToken } } : {}) });
      if (error) throw error;
      if (!data.user) throw new Error("Sign-in did not return an account. Please try again.");
      const owner=data.user.id;
      const runtime=nativeEnvironment();
      if(runtime.review){
        const current=await readWithDeadline(()=>supabase.auth.getSession(),2000);
        const token=current.data.session?.access_token;
        if(current.error||!token||current.data.session?.user.id!==owner||readReviewSession(runtime.review,token).owner!==owner)throw Error("Isolated sign-in could not be verified.");
        // Protected bootstrap and MFA remain authoritative; do not fetch raw profile or consume cross-route navigation hints.
        recordFreshSignIn(owner);
        router.replace("/dashboard");
        return;
      }
      // Remembering an email is opt-in convenience, not a navigation gate.
      // The shared write queue preserves ordering with a later Forget action.
      if(remember)void rememberedEmailWrites.remember(AsyncStorage,signInEmail).catch(()=>{});
      stage = "profile";
      const profile = await readWithDeadline(()=>supabase.from("profiles").select("username,account_type").eq("id",owner).maybeSingle(),8000);
      recordFreshSignIn(owner);
      const completeProfile=!profile?.error&&!!profile?.data?.username?.trim();
      const careerNext=profile?.data?.account_type === "player";
      // These optional, owner-keyed hints are independent. Bound reads only;
      // a marker removal must settle before treating it as consumed.
      const hintStore={getItem:(key:string)=>readWithDeadline(()=>AsyncStorage.getItem(key),2000),setItem:(key:string,value:string)=>AsyncStorage.setItem(key,value),removeItem:(key:string)=>AsyncStorage.removeItem(key)};
      const [offer,career]=completeProfile?await Promise.all([consumeSignupMembership(hintStore,owner),careerNext?consumeCareerSignup(hintStore,owner):Promise.resolve(false)]):[false,false];
      if (offer) {
        const {data:{session}}=await readWithDeadline(()=>supabase.auth.getSession(),2000);
        if(session?.user.id!==data.user.id)return;
        const destination=takeDestination();
        if(destination)router.replace(destination as "/dashboard");
        else router.replace(signupMembershipRoute(careerNext));
      } else if (career) {
        const {data:{session}} = await readWithDeadline(()=>supabase.auth.getSession(),2000);
        if (session?.user.id !== data.user.id) return;
        const destination=takeDestination();
        router.replace(destination ? destination as "/dashboard" : {pathname:"/account/career-history",params:{setup:"1"}});
      } else {
        router.replace((profile?.data && !profile.data.username?.trim() ? "/choose-username" : takeDestination() ?? "/dashboard") as "/dashboard");
      }
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      setFormError(stage === "profile" ? "Your profile could not load. Try again."
        : code === "invalid_credentials" ? "Check your email and password. If you signed up with Google or Apple, use that button below."
        : code === "email_not_confirmed" ? "Open your HoopCheck confirmation email, then sign in again."
        : code === "captcha_failed" ? "The security check didn’t finish. Tap Sign in to try again."
        : code === "over_request_rate_limit" ? "Too many attempts. Wait a few minutes before trying again."
        : "Couldn’t sign in. Check your connection and try again.");
    } finally { updateBusy(false); }
  }

  async function signInWithGoogle() {
    if(nativeEnvironment().mode!=="ordinary")return;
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
      await guardNativeExternalAction(()=>Linking.openURL(data.url));
    } catch (error) {
      Alert.alert("Google sign-in unavailable", error instanceof Error ? error.message : "Please try again.");
    } finally { updateBusy(false); }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scroll,{direction:nativeDirection(language)}]}>
          <View style={[styles.brand,{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border}]}>
            <BrandLockup size={48} ink={theme.foreground} monochrome />
          </View>
          <View style={styles.container}>
            <BrandHeading accessibilityRole="header" size="hero">{t("welcomeBack")}</BrandHeading>
            <Text style={styles.subtitle}>{t("signInSubtitle")}</Text>
            <LanguagePicker value={language} onChange={setGuestLanguage} disabled={busy}/>
            {accounts.length>0?<View style={{gap:8}}><Text style={styles.label}>{t("chooseAccount")}</Text>{accounts.map(account=><Button secondary key={account} disabled={busy} onPress={()=>{setEmail(account);setPassword("");}}>{account}</Button>)}<Button secondary disabled={busy} onPress={()=>{setEmail("");setPassword("");setRemember(false);}}>{t("anotherAccount")}</Button><Button secondary disabled={busy} onPress={()=>{rememberedRead.current++;void rememberedEmailWrites.forget(AsyncStorage).then(()=>{setAccounts([]);setRemember(false);}).catch(()=>Alert.alert(t("forgetError")));}}>{t("forgetAccounts")}</Button></View>:null}
            <Text style={styles.label}>{t("email")}</Text>
            <View style={styles.field}>
              <Ionicons name="mail-outline" size={20} color={theme.accentSoft}/>
              <Input autoCapitalize="none" autoCorrect={false} {...(Platform.OS==="ios"?{textContentType:"username" as const}:{autoComplete:"username" as const})} keyboardType="email-address"
                value={email} editable={!busy} onChangeText={value=>{setEmail(value);setFormError("");}} placeholder="you@example.com"
                placeholderTextColor={theme.muted} style={[styles.input,{writingDirection:"ltr",textAlign:"left"}]} accessibilityLabel={t("email")}/>
            </View>
            <Pressable accessibilityRole="checkbox" accessibilityState={{checked:remember,disabled:busy}} disabled={busy} onPress={()=>setRemember(v=>!v)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.foreground}}>{remember?"✓ ":""}{t("rememberEmail")}</Text></Pressable>
            <View style={styles.passwordHeader}>
              <Text style={styles.label}>{t("password")}</Text>
              <Pressable accessibilityRole="link" disabled={busy} onPress={()=>{rememberRecoveryEmail(email);router.push("/forgot-password");}} style={({pressed})=>[styles.linkTarget,pressed&&styles.buttonDim]}><Text style={styles.link}>{t("forgotPassword")}</Text></Pressable>
            </View>
            <View style={styles.field}>
              <Ionicons name="lock-closed-outline" size={20} color={theme.accentSoft}/>
              <Input value={password} editable={!busy} autoCapitalize="none" autoCorrect={false} onChangeText={value=>{setPassword(value);setFormError("");}}
                placeholder={t("password")} placeholderTextColor={theme.muted}
                secureTextEntry={!showPassword} {...(Platform.OS==="ios"?{textContentType:"password" as const}:{autoComplete:"current-password" as const})} returnKeyType="go" onSubmitEditing={()=>void signIn()}
                style={[styles.input,{textAlign:nativeDirection(language)==="rtl"?"right":"left"}]} accessibilityLabel={t("password")}/>
              <Pressable accessibilityRole="button"
                accessibilityLabel={showPassword ? t("hidePassword") : t("showPassword")}
                onPress={() => setShowPassword(v => !v)}
                style={styles.eye}>
                <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"}
                  size={21} color={theme.foreground}/>
              </Pressable>
            </View>
            {formError?<Text accessibilityRole="alert" style={{color:theme.accentText,marginTop:12}}>{formError}</Text>:null}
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
          </View>
          <Link href="/" replace asChild><Pressable accessibilityRole="link" style={({pressed})=>[styles.linkTarget,pressed&&styles.buttonDim]}><Text style={styles.backLink}>{t("backWelcome")}</Text></Pressable></Link>
        </ScrollView>
      </KeyboardAvoidingView>
      {captcha.challenge}
    </SafeAreaView>
  );
}

const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safeArea: { flex:1, backgroundColor:theme.background }, flex:{flex:1},
  scroll: { flexGrow:1, justifyContent:"flex-start", paddingHorizontal:24, paddingTop:24, paddingBottom:26, width:"100%", maxWidth:480, alignSelf:"center" },
  brand: { alignItems:"flex-start", marginTop:4, marginBottom:18, paddingVertical:18,gap:10 },
  container: { paddingVertical:12 },
  subtitle: { color:theme.muted, fontSize:13, lineHeight:19, marginTop:3, marginBottom:10 },
  label: { color:theme.foreground, fontSize:13, fontWeight:"600", marginBottom:7, marginTop:13 },
  field: { minHeight:50, borderBottomWidth:StyleSheet.hairlineWidth, borderColor:theme.border,
    backgroundColor:"transparent", paddingStart:4, paddingEnd:4,
    flexDirection:"row", alignItems:"center", gap:8 },
  input: { flex:1, minWidth:0, borderWidth:0, minHeight:48, paddingHorizontal:0,
    backgroundColor:"transparent", color:theme.foreground, fontSize:15 },
  passwordHeader: { flexDirection:"row",flexWrap:"wrap",gap:8,alignItems:"center",justifyContent:"space-between" },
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
  googleText:{color:theme.foreground,fontWeight:"700",fontSize:14,flexShrink:1,textAlign:"center"},
  signupPrompt:{color:theme.muted,textAlign:"center",marginTop:20,fontSize:13},
  linkTarget:{minHeight:44,maxWidth:"100%",justifyContent:"center",paddingHorizontal:4},
  backLink:{color:theme.accentText,textAlign:"center",fontWeight:"700",fontSize:14,textDecorationLine:"underline"},
});
