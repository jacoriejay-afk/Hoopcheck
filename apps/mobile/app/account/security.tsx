import { accountStatusText, securityFailureStatus, type AccountStatusKey } from "../../../../lib/mobile-copy/account-status-copy";
import { normalizeMfaEntry } from "../../../../lib/auth/normalize-mfa-entry";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { accountSecurityText } from "../../../../lib/mobile-copy/account-security-copy";
import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { Button, GlassCard } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { useMfaSession } from "../../src/native/mfa";
import { supabase } from "../../src/lib/supabase";
import { enrollTotp, cancelTotpEnrollment, removeTotp, readStableMfaSession, sameVerifiedSession, verifyTotp } from "../../../../lib/auth/mfa-core";
import { readWithDeadline } from "../../src/native/readDeadline";

type AccountTwoFactorPolicy = "checking" | "optional" | "required" | "unavailable";
async function checkAccountTwoFactorPolicy(owner: string): Promise<"optional" | "required"> {
  const before = await readStableMfaSession(supabase, owner);
  if (before.assurance.required || before.assurance.level !== "aal2") throw Error("Verify security settings again.");
  const role = await readWithDeadline(() => supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization", "Bearer " + before.token));
  const after = await readStableMfaSession(supabase, owner);
  if (role.error || typeof role.data !== "boolean" || after.assurance.required || after.assurance.level !== "aal2" || !sameVerifiedSession(before, after)) throw Error("Verify security settings again.");
  return role.data ? "required" : "optional";
}
type Setup = { id: string; qr: string; secret: string };
export default function AccountSecurityScreen() {
  const { language } = useNativeLanguage();
  const theme = useEntryTheme();
  const security = useMfaSession();
  return security.owner ? <SecuritySettings key={security.owner} owner={security.owner} /> : <Text style={{ padding: 24, color: theme.foreground }}>{accountSecurityText(language, "Verifying security settings…")}</Text>;
}
function SecuritySettings({ owner }: { owner: string }) {
  const {language}=useNativeLanguage();
  const ft = (label: Parameters<typeof accountSecurityText>[1]) => accountSecurityText(language, label);
  const theme = useEntryTheme(); const security = useMfaSession(); const factors = security.state?.factors ?? []; const verified = factors.filter(factor => factor.verified && factor.type === "totp"); const incomplete = factors.filter(factor => !factor.verified && factor.type === "totp");
  const [policy,setPolicy] = useState<AccountTwoFactorPolicy>("checking");
  const [policyRevision, setPolicyRevision] = useState(0);
  const singleAuthenticator = verified.length === 1;
  const allowDisable = singleAuthenticator && factors.filter(factor => factor.verified).length === 1 && policy === "optional";
  useEffect(() => {
    let current = true;
    setPolicy("checking");
    if (security.phase === "ready" && security.owner === owner && singleAuthenticator) {
      void checkAccountTwoFactorPolicy(owner).then(value => { if (current) setPolicy(value); }).catch(() => { if (current) setPolicy("unavailable"); });
    }
    return () => { current = false; };
  }, [owner, security.owner, security.phase, security.state, singleAuthenticator, policyRevision]);
  const [name, setName] = useState("HoopCheck authenticator"); const [setup, setSetup] = useState<Setup | null>(null); const [showSecret, setShowSecret] = useState(false);
  const [code, setCode] = useState(""); const [remove, setRemove] = useState(""); const [verifyWith, setVerifyWith] = useState(verified[0]?.id ?? ""); const [confirmDisable, setConfirmDisable] = useState(false);
  const [busy, setBusy] = useState(false); const pending = busy || security.phase !== "ready"; const [message, setMessage] = useState(""); const [status, setStatus] = useState<AccountStatusKey | null>(null); const active = useRef(true); const working = useRef(false); const visibilityEpoch = useRef(0);
  useEffect(() => {
    active.current = true;
    const listener = AppState.addEventListener("change", state => { if (state !== "active") { visibilityEpoch.current++; setCode(""); setShowSecret(false); setSetup(current => current ? { ...current, qr: "", secret: "" } : null); } });
    return () => { active.current = false; listener.remove(); };
  }, []);
  async function action(kind: "enroll" | "verify" | "cancel" | "remove", factorId = "") {
    if (working.current || security.phase !== "ready") return; working.current = true; setBusy(true); setMessage(""); setStatus(null); const input = code; const enrollmentEpoch = visibilityEpoch.current; setCode("");
    try {
      if (kind === "enroll") { const result = await enrollTotp(supabase, owner, name); if (active.current) { setSetup(visibilityEpoch.current === enrollmentEpoch && AppState.currentState === "active" ? result : { id: result.id, qr: "", secret: "" }); setShowSecret(false); } }
      if (kind === "verify" && setup) { await verifyTotp(supabase, owner, setup.id, input); if (active.current) { setSetup(null); setShowSecret(false); setMessage("Authenticator enabled. Add a backup on another device for recovery."); } security.retry(); }
      if (kind === "cancel") { await cancelTotpEnrollment(supabase, owner, factorId || setup?.id || ""); if (active.current) { setSetup(null); setShowSecret(false); setMessage("Incomplete setup cancelled."); } security.retry(); }
      if (kind === "remove") {
        const latest = await readStableMfaSession(supabase, owner);
        if (latest.assurance.factors.filter(factor => factor.verified && factor.type === "totp").length <= 1 && await checkAccountTwoFactorPolicy(owner) !== "optional") throw Error("Two-factor sign-in is required for Admin.");
        await removeTotp(supabase, owner, remove, verifyWith, input, confirmDisable); if (active.current) { setRemove(""); setConfirmDisable(false); setMessage("Authenticator removed. Security settings refreshed."); } security.retry(); }
    } catch (error) { if (active.current) setStatus(securityFailureStatus(error)); }
    finally { if (active.current) { working.current = false; setBusy(false); } }
  }
  let svg = setup?.qr.slice(setup.qr.indexOf(",") + 1) ?? "";
  try { svg = decodeURIComponent(svg); } catch { /* Auth's SVG may already contain raw percent characters. */ }
  const codeInput = <TextInput accessibilityLabel={ft("Six-digit authenticator code")} value={code} onChangeText={value => setCode(normalizeMfaEntry(value))} maxLength={6} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" editable={!pending} style={{ minHeight: 52, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: 12, color: theme.foreground, backgroundColor: theme.input, fontSize: 20, letterSpacing: 4, writingDirection: "ltr" }} />;
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 18,direction:nativeDirection(language) }}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 26, fontWeight: "900" }}>{ft("Two-factor authentication")}</Text>
    <Text style={{ color: theme.muted }}>Use an authenticator app to protect password and Google sign-ins. A registered backup authenticator on a different device provides recovery; password reset does not bypass this protection.</Text>
    <GlassCard style={{gap:8}}>
      <Text accessibilityLiveRegion="polite" style={{color:theme.foreground,fontWeight:"800"}}>{security.phase!=="ready" ? ft("Verifying security settings…") : factors.some(factor=>factor.verified) ? ft("Two-factor sign-in is on") : ft("Two-factor sign-in is off")}</Text>
      {security.phase==="ready"?<Text style={{color:theme.muted}}>{verified.length?`${verified.length} verified authenticator${verified.length===1?"":"s"}`:ft("No authenticator enabled")}</Text>:null}
      {singleAuthenticator&&policy==="required"?<Text style={{color:theme.muted}}>{ft("Two-factor sign-in is required for Admin. Add a backup before removing your only authenticator.")}</Text>:null}
      {singleAuthenticator&&policy==="unavailable"?<Text style={{color:theme.muted}}>{ft("Couldn’t verify whether this account can turn off two-factor sign-in. Refresh security settings to try again.")}</Text>:null}
      {allowDisable&&!setup&&!remove?<Button secondary disabled={pending} onPress={()=>{setRemove(verified[0].id);setCode("");setConfirmDisable(false);setVerifyWith(verified[0].id);}}>{ft("Turn off two-factor sign-in")}</Button>:null}
    </GlassCard>
    {!setup && !remove && !incomplete.length ? <><Text style={{ color: theme.foreground }}>{ft("Authenticator device name")}</Text><TextInput accessibilityLabel={ft("Authenticator device name")} value={name} onChangeText={setName} maxLength={50} editable={!pending} style={{ minHeight: 48, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: 12, color: theme.foreground, backgroundColor: theme.input }} /><Button disabled={pending || !name.trim()} onPress={() => void action("enroll")}>{verified.length ? ft("Add backup authenticator") : ft("Set up authenticator")}</Button><Text style={{ color: theme.muted }}>{ft("Use a different device name for each authenticator.")}</Text></> : null}
    {setup ? <View style={{ gap: 12 }}>
      {setup.qr ? <><Text style={{ color: theme.foreground }}>{ft("Scan this QR code with your authenticator, then enter a current six-digit code.")}</Text><Text style={{ color: theme.muted }}>On this phone, show the setup key and press and hold to copy it into your authenticator app. Return here to enter the code.</Text><SvgXml xml={svg} width={220} height={220} style={{ alignSelf: "center", backgroundColor: theme.qrSurface }} accessibilityLabel="Authenticator setup QR code" /><Button secondary disabled={pending} onPress={() => setShowSecret(value => !value)}>{showSecret ? ft("Hide setup key") : ft("Show setup key")}</Button>{showSecret ? <Text selectable style={{ color: theme.foreground, writingDirection: "ltr" }}>{setup.secret}</Text> : null}</> : <Text style={{ color: theme.foreground }}>The setup key was cleared for your security. If you added it to your authenticator app, enter its current six-digit code below. If not, cancel and start again.</Text>}{codeInput}<Button disabled={pending || code.length !== 6} onPress={() => void action("verify")}>{ft("Verify and enable authenticator")}</Button>
      <Button secondary disabled={pending} onPress={() => void action("cancel")}>{ft("Cancel incomplete setup")}</Button>
    </View> : null}
    {!setup && !remove ? factors.map(factor => <GlassCard key={factor.id}><Text style={{ color: theme.foreground, fontWeight: "700" }}>{factor.name}</Text><Text style={{ color: theme.muted }}>{factor.verified ? "Verified" : ft("Setup incomplete")}</Text>{factor.type === "totp" ? <>{!factor.verified ? <Button disabled={pending} onPress={() => { setCode(""); setShowSecret(false); setSetup({ id: factor.id, qr: "", secret: "" }); }}>Resume setup</Button> : null}<Button secondary disabled={pending || (factor.verified && singleAuthenticator && !allowDisable)} onPress={() => { if (factor.verified) { setRemove(factor.id); setCode(""); setVerifyWith(verified[0]?.id ?? ""); } else void action("cancel", factor.id); }}>{factor.verified ? `Remove ${factor.name}` : `Cancel setup for ${factor.name}`}</Button></> : <Text style={{ color: theme.muted }}>Keep this verification method until it can be managed securely.</Text>}</GlassCard>) : null}
    {remove ? <View style={{ gap: 12 }}><Text style={{ color: theme.foreground }}>{ft("Verify using a current code from a registered authenticator before removing this device.")}</Text><View accessibilityRole="radiogroup" accessibilityLabel="Verify removal with" style={{ gap: 8 }}>{verified.map(factor => <Pressable key={factor.id} accessibilityRole="radio" accessibilityLabel={factor.name} accessibilityState={{ checked: verifyWith === factor.id }} disabled={pending} onPress={() => { setVerifyWith(factor.id); setCode(""); }} style={{ minHeight: 48, padding: 12, borderWidth: 1, borderColor: verifyWith === factor.id ? theme.accent : theme.border, borderRadius: 12 }}><Text style={{ color: theme.foreground }}>{factor.name}</Text></Pressable>)}</View>{codeInput}{factors.filter(factor => factor.verified).length === 1 ? <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><Text style={{ flex: 1, color: theme.foreground }}>{ft("I understand this disables two-factor protection.")}</Text><Switch accessibilityLabel={ft("I understand this disables two-factor protection.")} value={confirmDisable} onValueChange={setConfirmDisable} disabled={pending} /></View> : null}<Button disabled={pending || code.length !== 6 || (singleAuthenticator && (!allowDisable || !confirmDisable))} onPress={() => void action("remove")}>{ft("Verify and remove authenticator")}</Button><Button secondary disabled={pending} onPress={() => { setRemove(""); setCode(""); setConfirmDisable(false); }}>{ft("Keep authenticator")}</Button></View> : null}
    <Button secondary disabled={pending} onPress={() => { setSetup(null); setShowSecret(false); setCode(""); setPolicyRevision(value=>value+1); security.retry(); }}>{ft("Refresh security settings")}</Button>
    {busy ? <Text style={{ color: theme.muted }}>{ft("Confirming security change…")}</Text> : null}{(message || status) ? <Text selectable accessibilityRole="alert" style={{ color: theme.foreground }}>{status ? accountStatusText(language, status) : message}</Text> : null}
  </ScrollView></SafeAreaView>;
}
