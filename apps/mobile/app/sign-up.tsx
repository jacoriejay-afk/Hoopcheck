import { guardNativeRawHttp } from "../src/native/reviewRawEffects";
import { nativeEnvironment } from "../src/lib/runtimeEnvironment";
import { BrandHeading } from "../components/BrandHeading";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeText, nativeDirection, type NativeLanguageKey } from "../src/native/languageCopy";
import { LanguagePicker, type AppLanguage } from "../components/LanguagePicker";
import { useNativeCaptcha } from "../components/NativeCaptcha";
import { rememberSignupMembership, signupMembershipRoute } from "../src/native/signup-membership";
import { rememberCareerSignup } from "../src/native/careerSignup";
import AsyncStorage from "../src/lib/scopedAsyncStorage";
import { recordFreshSignIn } from "../src/native/lockPolicy";
import { useDevicePreferences } from "../src/native/preferences";
import { Input, Button } from "../src/primitives";
import { BrandLockup } from "../components/BrandLockup";
import { useEntryTheme, type EntryTheme } from "../src/theme";
import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { completePendingSignup, pendingSignup, type PendingSignup } from "../src/native/socialSignup";
import { takeDestination } from "../src/native/pendingDestination";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase, supabaseConfigurationError } from "../src/lib/supabase";
import UsernameField, { type UsernameFieldHandle } from "../components/UsernameField";

const TERMS_VERSION = "2026-10-01";
const ACCOUNT_TYPES = [
  { value: "player", label: "Player" },
  { value: "coach", label: "Coach" },
  { value: "manager", label: "Team Manager / Club" },
  { value: "scout", label: "Scout" },
  { value: "agent", label: "Agent" },
  { value: "fan", label: "Fan" },
] as const;

function validBirthdate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function ageAtDate(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age--;
  return age;
}

export default function SignUpScreen() {
  const { social } = useLocalSearchParams<{ social?: string }>();
  return social === "1" ? <SocialSignupGate key="social" /> : <SignupForm key="email" />;
}

function SocialSignupGate() {
  const theme = useEntryTheme();
  const router = useRouter();
  const [identity, setIdentity] = useState<PendingSignup | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let active = true;
    let expectedOwner: string | null = null;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (expectedOwner && session?.user.id !== expectedOwner)) {
        active = false;
        setIdentity(null);
        setChecking(false);
      }
    });
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) return;
        expectedOwner = data.session.user.id;
        const verified = await supabase.auth.getUser(data.session.access_token);
        const current = await supabase.auth.getSession();
        if (!active || verified.error || current.data.session?.user.id !== expectedOwner || verified.data.user?.id !== expectedOwner) return;
        setIdentity(pendingSignup(verified.data.user));
      } catch { /* Never expose the social form without a verified owner. */ }
      finally { if (active) setChecking(false); }
    })();
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  if (identity) return <SignupForm key={identity.owner} socialIdentity={identity} />;
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background, padding: 24, justifyContent: "center", gap: 14 }}>
    <Text style={{ color: theme.foreground }}>{checking ? "Verifying your social account…" : "Sign in again to finish setting up your account."}</Text>
    {!checking ? <Button onPress={() => router.replace("/sign-in")}>Return to sign in</Button> : null}
  </SafeAreaView>;
}

function SignupForm({ socialIdentity }: { socialIdentity?: PendingSignup }) {
  const captcha = useNativeCaptcha();
  const theme = useEntryTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const { preferences } = useDevicePreferences();
  const {guestLanguage:language,setGuestLanguage}=useNativeLanguage();
  const setLanguage=(next:AppLanguage)=>setGuestLanguage(next);
  const t = (key: NativeLanguageKey) => nativeText(language,key);
  const rtl = nativeDirection(language) === "rtl";
  const [accountType, setAccountType] = useState<(typeof ACCOUNT_TYPES)[number]["value"]>("player");
  useEffect(() => { if (preferences.role) setAccountType(preferences.role); }, [preferences.role]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const usernameFieldRef = useRef<UsernameFieldHandle>(null);
  const [birthdate, setBirthdate] = useState("");
  const [gender, setGender] = useState("");
  const [position, setPosition] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function createAccount() {
    if (submitting.current) return;
    if (nativeEnvironment().mode !== "ordinary") { setErrorMessage("New account registration is unavailable in the isolated review environment."); return; }
    setErrorMessage("");
    if (supabaseConfigurationError) { setErrorMessage(supabaseConfigurationError); return; }
    if (firstName.trim().length < 2 || lastName.trim().length < 2) { setErrorMessage(t("invalidName")); return; }
    if (!validBirthdate(birthdate)) { setErrorMessage(t("invalidBirthdate")); return; }
    if (ageAtDate(birthdate) < 18) { setErrorMessage(t("minimumAge")); return; }
    if (!["male", "female", "non_binary", "prefer_not_to_say"].includes(gender)) { setErrorMessage(t("selectGender")); return; }
    if (accountType === "player" && !["PG", "SG", "SF", "PF", "C"].includes(position)) { setErrorMessage(t("selectPosition")); return; }
    if (!socialIdentity && password.length < 6) { setErrorMessage(t("shortPassword")); return; }
    if (!socialIdentity && password !== confirmPassword) { setErrorMessage(t("passwordMismatch")); return; }
    if (!accepted) { setErrorMessage(t("consentRequired")); return; }

    submitting.current = true;
    setBusy(true);
    try {
      if (socialIdentity) {
        // The owner-bound completion RPC validates and reserves the username atomically.
        if (!/^[a-z0-9_]{3,20}$/.test(username.trim().toLowerCase())) {
          setErrorMessage(t("usernameRule"));
          return;
        }
      } else {
        const field = usernameFieldRef.current;
        const usernameCheck = await field?.validate();
        if (!usernameCheck?.valid) {
          setErrorMessage(usernameCheck?.message || "Choose an available username.");
          field?.focus();
          return;
        }
      }
      const normalizedEmail = email.trim().toLowerCase();
      const metadata = {
          full_name: `${firstName.trim()} ${lastName.trim()}`,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          account_type: accountType,
          preferred_language: language,
          username: username.trim().toLowerCase(),
          basketball_type: accountType === "player" && gender === "female" ? "womens" : accountType === "player" ? "mens" : null,
          position: accountType === "player" ? position : null,
          years_pro: accountType === "player" ? 0 : null,
          professional_experience: false,
          former_team_ids: [],
          favorite_teams: "",
          is_adult: true,
          birthdate,
          gender,
          agreed_to_terms: true,
          terms_accepted_at: new Date().toISOString(),
          terms_version: TERMS_VERSION,
      };
      if (socialIdentity) {
        const owner = await completePendingSignup(socialIdentity, metadata, {
          session: async () => { const r = await supabase.auth.getSession(); if (r.error) throw r.error; return r.data.session; },
          verifiedUser: async token => { const r = await supabase.auth.getUser(token); return r.error ? null : r.data.user; },
          submit: async (rpc, token, signup) => {
            // Pin the request to the verified owner instead of the mutable SDK session.
            const origin = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
            const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
            if (!origin || !key || supabaseConfigurationError) throw new Error("Missing account configuration.");
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 15000);
            try {
              const response = await guardNativeRawHttp(()=>fetch(new URL("/rest/v1/rpc/" + rpc, origin).href, {
                method: "POST",
                headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ signup }),
                signal: controller.signal,
              }));
              if (!response.ok) {
                const body: { code?: string } | null = await response.json().catch(() => null);
                if (body?.code === "23505") throw new Error("username_taken");
                throw new Error("Account setup could not be completed. Check your username and details.");
              }
            } finally { clearTimeout(timer); }
          },
          refresh: async () => { const r = await supabase.auth.refreshSession(); if (r.error) throw r.error; return r.data.session; },
        });
        recordFreshSignIn(owner);
        const destination = takeDestination();
        if (destination) router.replace(destination as "/dashboard");
        else router.replace(signupMembershipRoute(accountType === "player"));
        return;
      }
      const captchaToken = await captcha.requestToken();
      const { data, error } = await supabase.auth.signUp({ email: normalizedEmail, password, options: { data: metadata, ...(captchaToken ? { captchaToken } : {}) } });
      if (error) {
        // Auth can mask a database uniqueness race as a generic signup error.
        if (error.code === "unexpected_failure") {
          const availability = await supabase.rpc("is_username_available", { candidate_username: metadata.username });
          if (!availability.error && availability.data === false) throw new Error("username_taken");
        }
        throw error;
      }
      if (data.session) {
        recordFreshSignIn(data.session.user.id);
        const destination = takeDestination();
        if (destination) router.replace(destination as "/dashboard");
        else router.replace(signupMembershipRoute(accountType === "player"));
      } else {
        if (data.user?.id && data.user.identities?.length) {
          await rememberSignupMembership(AsyncStorage, data.user.id);
          if (accountType === "player") await rememberCareerSignup(AsyncStorage, data.user.id);
        }
        Alert.alert("Check your email", "If this address can receive a confirmation message, follow its instructions. If you already have an account, sign in or reset your password.", [
          { text: "Go to sign in", onPress: () => router.replace("/sign-in") },
        ]);
      }
    } catch (error) {
      if (error instanceof Error && error.message === "username_taken") {
        setErrorMessage(t("usernameTaken"));
        usernameFieldRef.current?.focus();
      } else {
        setErrorMessage("Could not create the account. Please check your details and try again.");
      }
    } finally { submitting.current = false; setBusy(false); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[styles.container,{direction:rtl?"rtl":"ltr"}]} keyboardShouldPersistTaps="handled">
          <View style={{alignItems:"flex-start",paddingVertical:18,marginBottom:18,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border}}><BrandLockup size={48} ink={theme.foreground} monochrome /></View>
          <BrandHeading accessibilityRole="header" size="hero">{socialIdentity ? t("finishTitle") : t("createTitle")}</BrandHeading>
          <Text style={styles.subtitle}>{t("subtitle")}</Text>

          <LanguagePicker value={language} onChange={setLanguage} disabled={busy} />
          <Text style={styles.label}>{t("accountType")}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={t("accountType")} style={styles.choices}>
            {ACCOUNT_TYPES.map((item) => (
              <Pressable key={item.value} accessibilityRole="radio" aria-checked={accountType === item.value} accessibilityState={{ checked: accountType === item.value }} onPress={() => setAccountType(item.value)} style={[styles.choice, accountType === item.value && styles.choiceSelected]}>
                <Text style={[styles.choiceText, accountType === item.value && styles.choiceTextSelected]}>{t(item.value)}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>{t("firstName")}</Text>
          <Input placeholderTextColor={theme.muted} value={firstName} onChangeText={setFirstName} autoComplete="given-name" style={[styles.input,{textAlign:rtl?"right":"left"}]} accessibilityLabel={t("firstName")} placeholder={t("firstName")} />
          <Text style={styles.label}>{t("lastName")}</Text>
          <Input placeholderTextColor={theme.muted} value={lastName} onChangeText={setLastName} autoComplete="family-name" style={[styles.input,{textAlign:rtl?"right":"left"}]} accessibilityLabel={t("lastName")} placeholder={t("lastName")} />
          {socialIdentity ? <><Text style={styles.label}>{t("username")}</Text><Input value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} maxLength={20} placeholder="yourname" accessibilityLabel={t("username")} style={[styles.input,styles.machineInput]} /><Text style={styles.hint}>{t("usernameRule")}</Text></> : <UsernameField ref={usernameFieldRef} value={username} onChange={setUsername} disabled={busy} language={language} />}
          <Text style={styles.label}>{t("birthdate")} {"\u2066YYYY-MM-DD\u2069"}</Text>
          <Input placeholderTextColor={theme.muted} value={birthdate} onChangeText={setBirthdate} keyboardType="numbers-and-punctuation" placeholder="1990-04-23" accessibilityLabel={t("birthdate")} style={[styles.input,styles.machineInput]} maxLength={10} />
          <Text style={styles.hint}>Your birthdate is used to enforce HoopCheck’s 18+ account requirement.</Text>
          <Text style={styles.label}>{t("gender")}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={t("gender")} style={styles.genderChoices}>
            {[
              ["male", t("male")], ["female", t("female")], ["non_binary", t("non_binary")], ["prefer_not_to_say", t("prefer_not_to_say")],
            ].map(([value, label]) => (
              <Pressable key={value} accessibilityRole="radio" aria-checked={gender === value} accessibilityState={{ checked: gender === value }} onPress={() => setGender(value)} style={[styles.choice, gender === value && styles.choiceSelected]}>
                <Text style={[styles.choiceText, gender === value && styles.choiceTextSelected]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {accountType === "player" ? (
            <>
              <Text style={styles.label}>{t("position")}</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel={t("position")} style={styles.choices}>
                {[["PG", "Point guard"], ["SG", "Shooting guard"], ["SF", "Small forward"], ["PF", "Power forward"], ["C", "Center"]].map(([value, label]) => (
                  <Pressable key={value} accessibilityRole="radio" aria-checked={position === value} accessibilityState={{ checked: position === value }} onPress={() => setPosition(value)} style={[styles.choice, position === value && styles.choiceSelected]}>
                    <Text style={[styles.choiceText, position === value && styles.choiceTextSelected]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          {accountType === "player" ? <Text style={styles.hint}>After signup, pick your current team and add past teams privately if available. Only verified club seasons can count toward review eligibility.</Text> : null}
          {!socialIdentity ? <>
          <Text style={styles.label}>{t("email")}</Text>
          <Input placeholderTextColor={theme.muted} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" style={[styles.input,styles.machineInput]} accessibilityLabel={t("email")} placeholder="you@example.com" />
          <Text style={styles.label}>{t("password")}</Text>
          <Input placeholderTextColor={theme.muted} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" style={[styles.input,{textAlign:rtl?"right":"left"}]} accessibilityLabel={t("password")} placeholder="At least 6 characters" />
          <Text style={styles.label}>{t("confirmPassword")}</Text>
          <Input placeholderTextColor={theme.muted} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoComplete="new-password" style={[styles.input,{textAlign:rtl?"right":"left"}]} accessibilityLabel={t("confirmPassword")} placeholder="Enter password again" />
          </> : null}

          <Pressable onPress={() => setAccepted(!accepted)} accessibilityRole="checkbox" aria-checked={accepted} accessibilityState={{ checked: accepted }} style={styles.consent}>
            <View style={[styles.checkbox, accepted && styles.checkboxChecked]}><Text style={styles.checkmark}>{accepted ? "✓" : ""}</Text></View>
            <Text style={styles.consentText}>{t("consent")}</Text>
          </Pressable>
          <View style={styles.legalLinks}>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/legal", params: { document: "terms" } })} style={({pressed})=>({minHeight:44,justifyContent:"center",opacity:pressed?.65:1})}><Text style={styles.link}>{t("terms")}</Text></Pressable>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/legal", params: { document: "privacy" } })} style={({pressed})=>({minHeight:44,justifyContent:"center",opacity:pressed?.65:1})}><Text style={styles.link}>{t("privacy")}</Text></Pressable>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/legal", params: { document: "community-guidelines" } })} style={({pressed})=>({minHeight:44,justifyContent:"center",opacity:pressed?.65:1})}><Text style={styles.link}>{t("guidelines")}</Text></Pressable>
          </View>
          {errorMessage ? <Text accessibilityRole="alert" style={styles.error}>{errorMessage}</Text> : null}
          <Button onPress={createAccount} disabled={busy} style={[styles.button, busy && styles.dim]}><Text style={styles.buttonText}>{busy ? t("creating") : socialIdentity ? t("complete") : t("create")}</Text></Button>
          {socialIdentity ? <Button secondary disabled={busy} onPress={async () => { const r = await supabase.auth.getSession(); if (r.data.session?.user.id === socialIdentity.owner) await supabase.auth.signOut(); router.replace("/sign-in"); }}>{t("returnSignIn")}</Button> : <Text style={styles.bottomText}>{t("existing")} <Link href="/sign-in" style={styles.link}>{t("signIn")}</Link></Text>}
        </ScrollView>
      </KeyboardAvoidingView>
      {captcha.challenge}
    </SafeAreaView>
  );
}

const createStyles = (theme: EntryTheme) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background }, flex: { flex: 1 },
  container: { padding: 20, paddingBottom: 36, width: "100%", maxWidth: 640, alignSelf: "center" },
  subtitle: { color: theme.muted, fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 18 },
  label: { color: theme.foreground, fontWeight: "700", marginTop: 15, marginBottom: 7 },
  input: { minHeight: 48, borderColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, backgroundColor: "transparent", paddingHorizontal: 13, color: theme.foreground, fontSize: 16 },
  machineInput: { writingDirection:"ltr",textAlign:"left" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  genderChoices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight:44,maxWidth:"100%",justifyContent:"center",borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: theme.surface },
  choiceSelected: { borderColor: theme.button, backgroundColor: theme.accentSurface },
  choiceText: { color: theme.foreground, fontWeight: "600" }, choiceTextSelected: { color: theme.foreground },
  hint: { color: theme.muted, fontSize: 12, lineHeight: 17, marginTop: 5 },
  consent: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 20, minHeight:44,paddingVertical:4 },
  checkbox: { width: 22, height: 22, flexShrink:0, borderWidth: 1, borderColor: theme.border, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  checkboxChecked: { backgroundColor: theme.surface, borderColor: theme.border },
  checkmark: { color: theme.foreground, fontWeight: "800" },
  consentText: { flex: 1, minWidth:0, color: theme.foreground, fontSize: 13, lineHeight: 19 },
  legalLinks: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 10, alignItems: "center" },
  link: { color: theme.accentText, fontWeight: "700", textDecorationLine: "underline", fontSize: 14 },
  error: { color: theme.foreground, backgroundColor: theme.surface, padding: 12, borderRadius: 8, marginTop: 14, lineHeight: 20 },
  button: { minHeight: 52, borderRadius: theme.radius.control, backgroundColor: theme.button, alignItems: "center", justifyContent: "center", marginTop: 22 },
  dim: { opacity: 0.65 }, buttonText: { color: theme.onButton, fontWeight: "800", fontSize: 16 },
  bottomText: { color: theme.muted, textAlign: "center", marginTop: 22 },
});
