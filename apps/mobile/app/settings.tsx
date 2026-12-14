import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { GlassSurface } from "../components/GlassSurface";
import { nativeFeatureText } from "../src/native/featureCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeText } from "../src/native/languageCopy";
import { AccountLanguageSetting } from "../components/AccountLanguageSetting";
import { PublicSystemLinksSetting } from "../components/PublicSystemLinks";
import { StaffAccessCheck } from "../components/StaffAccessCheck";
import { BlockedAccounts } from "../components/BlockedAccounts";
import { AdminSafetyCenter } from "../components/AdminSafetyCenter";
import { GlassAppearancePicker } from "../components/glass-appearance-picker";
import { AlternateIcons } from "../components/AlternateIcons";
import { useRef, useState } from "react";
import { clearPublicCache } from "../src/native/cache";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNativeAccount } from "../src/native/useNativeAccount";
import * as LocalAuthentication from "expo-local-authentication";
import { useDevicePreferences } from "../src/native/preferences";
import { useEntryTheme } from "../src/theme";
import { NATIVE2_ENABLED } from "../src/lib/native2/contracts";

export default function Settings() {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const router = useRouter();
  const { preferences, update } = useDevicePreferences();
  const { account, loading: accountLoading, error: accountError, retry: retryAccount } = useNativeAccount();
  const [themeBusy, setThemeBusy] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const clearingCache = useRef(false);
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheMessage, setCacheMessage] = useState("");
  async function clearCachedDirectoryData() {
    if (clearingCache.current) return;
    clearingCache.current = true;
    setCacheBusy(true);
    setCacheMessage("");
    try {
      await clearPublicCache();
      setCacheMessage("Cached directory data cleared. It will be downloaded again as needed.");
    } catch {
      setCacheMessage("Could not clear cached directory data. Please try again.");
    } finally {
      clearingCache.current = false;
      setCacheBusy(false);
    }
  }
  async function setLock(enabled: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      if (enabled) {
        if (!await LocalAuthentication.isEnrolledAsync()) { setError("Set up device authentication first. Normal sign-in remains available."); return; }
        const result = await LocalAuthentication.authenticateAsync({ promptMessage: "Enable HoopCheck app lock", disableDeviceFallback: false });
        if (!result.success) { setError("App lock was not enabled. You can try again."); return; }
      }
      await update({ appLock: enabled });
    } catch { setError("Unable to save app lock. Please try again."); }
    finally { setBusy(false); }
  }
  return <ScrollView testID="settings-theme-surface" style={{ flex: 1, backgroundColor: theme.dark?theme.background:orangeIdentity.lightBackground }} contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.xl }}>
    <GlassSurface navigation branded style={{padding:12,borderRadius:22,gap:8}}><View accessibilityRole="radiogroup" accessibilityLabel={nativeText(language,"appearance")} style={{gap:8}}>
      <Text style={{ color: theme.foreground, ...theme.type.section }}>{nativeText(language,"appearance")}</Text>
      {(["system", "light", "dark", "midnight"] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value === "system" ? "Use device theme" : `${value === "midnight" ? "Midnight Black" : value === "light" ? "Light" : "Dark"} theme`} accessibilityState={{ checked: preferences.theme === value, disabled: themeBusy }} aria-checked={preferences.theme === value} aria-disabled={themeBusy} disabled={themeBusy} onPress={() => {
        setThemeBusy(true); setError("");
        void update({ theme: value }).catch(() => setError("Couldn’t save appearance. Please try again.")).finally(() => setThemeBusy(false));
      }} style={{ minHeight: 58, flexDirection:"row", alignItems:"center", gap:12, borderRadius: theme.radius.control, paddingHorizontal: 12, backgroundColor: preferences.theme === value ? theme.accentSurface : theme.surface, borderWidth: 1, borderColor: preferences.theme === value ? theme.accent : theme.border }}>
        <View accessible={false} style={{width:34,height:26,borderRadius:5,borderWidth:1,borderColor:theme.border,backgroundColor:value==="light"?"#F4F4F1":value==="dark"?"#171717":value==="midnight"?"#000000":theme.elevatedSurface,alignItems:"center",justifyContent:"center"}}>{value==="system"?<Ionicons name="contrast-outline" size={18} color={theme.foreground}/>:<View style={{width:14,height:3,backgroundColor:theme.button,borderRadius:2}}/>}</View><Text style={{ color: theme.foreground,flex:1,fontWeight:"600" }}>{value === "system" ? "Use device theme" : value === "midnight" ? "Midnight Black" : value === "light" ? "Light" : "Dark"}{preferences.theme === value ? " ✓" : ""}</Text>
      </Pressable>)}
    </View></GlassSurface>
    <GlassAppearancePicker />
    {account ? <AccountLanguageSetting key={account.user.id} owner={account.user.id} /> : null}
    <View style={{gap:8}}>
      <Text accessibilityRole="header" style={{...theme.type.title,color:theme.foreground}}>{nativeText(language,"membership")}</Text>
      {([{title:"Account and profile",path:"/account",open:()=>router.push("/account"),icon:"person-circle-outline"},{title:"Edit profile",path:"/account/edit",open:()=>router.push("/account/edit"),icon:"create-outline"},{title:"Creator Studio",path:"/account/creator-studio",open:()=>router.push("/account/creator-studio"),icon:"videocam-outline"},{title:"Connections",path:"/connections",open:()=>router.push("/connections"),icon:"people-outline"},{title:"Membership & billing",path:"/membership",open:()=>router.push("/membership"),icon:"card-outline"},{title:"Notifications & messages",path:"/notifications",open:()=>router.push("/notifications"),icon:"notifications-outline"},{title:"Account security",path:"/account/security",open:()=>router.push("/account/security"),icon:"lock-closed-outline"},{title:"Help & Support",path:"/account/support",open:()=>router.push("/account/support"),icon:"help-circle-outline"},{title:"Privacy Request Center",path:"/account/privacy-center",open:()=>router.push("/account/privacy-center"),icon:"shield-checkmark-outline"}] as const).map(item=>
        <Pressable key={item.path} accessibilityRole="button" onPress={item.open}
          style={({pressed})=>({minHeight:56,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border,paddingHorizontal:4,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
          <Ionicons name={item.icon} size={20} color={theme.accent}/>
          <Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>{item.title}</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.muted}/>
        </Pressable>)}
    </View>
    {account?.workspaces?.owner || account?.workspaces?.ambassador ? <View style={{gap:5}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,...theme.type.section}}>Private workspaces</Text>
      {account.workspaces.owner ? <Pressable testID="settings-owner-hq" accessibilityRole="button" onPress={()=>router.push("/account/owner-hq")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="shield-checkmark-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>Owner HQ</Text><Ionicons name="chevron-forward" size={16} color={theme.muted}/></Pressable> : null}
      {account.workspaces.ambassador ? <Pressable testID="settings-ambassador-hq" accessibilityRole="button" onPress={()=>router.push("/account/ambassador-hq")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="megaphone-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>Ambassador HQ</Text><Ionicons name="chevron-forward" size={16} color={theme.muted}/></Pressable> : null}
    </View> : null}
    {!account && !accountLoading && accountError ? <View style={{gap:6}}><Text accessibilityRole="alert" style={{color:theme.muted}}>{accountError}</Text><Pressable accessibilityRole="button" onPress={retryAccount} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent,fontWeight:"700"}}>Retry account verification</Text></Pressable></View> : null}
    {account && NATIVE2_ENABLED.travelMode ? <Pressable accessibilityRole="button" onPress={()=>router.push("/account/travel-mode")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="globe-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>Travel Mode</Text><Ionicons name="chevron-forward" size={16} color={theme.muted}/></Pressable> : null}
    {account?.user.accountType==="player" && NATIVE2_ENABLED.highlightCamera ? <Pressable accessibilityRole="button" onPress={()=>router.push("/account/highlight-camera")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="videocam-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>HoopCam</Text><Ionicons name="chevron-forward" size={16} color={theme.muted}/></Pressable> : null}
    <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{ft("Privacy & safety")}</Text>
    <BlockedAccounts />
    <View style={{gap:5}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:24,fontFamily:"HoopCheckDisplay"}}>Policies</Text>
      {(["privacy","terms"] as const).map(kind=><Pressable key={kind} accessibilityRole="button" onPress={()=>router.push({pathname:"/account/policies",params:{kind}})} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="document-text-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>{kind==="privacy"?"Privacy Policy":"Terms of Service"}</Text><Ionicons name="chevron-forward" size={16} color={theme.muted}/></Pressable>)}
    </View>
    <AdminSafetyCenter />
    <StaffAccessCheck />
    <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:24,fontFamily:"HoopCheckDisplay"}}>{nativeText(language,"device")}</Text>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}><Text style={{ color: theme.foreground, fontSize: 17 }}>Haptics</Text><Switch accessibilityLabel="Haptics" value={preferences.haptics} onValueChange={value => void update({ haptics: value }).catch(() => setError("Couldn’t save haptics preference."))} /></View>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}><Text style={{ color: theme.foreground, fontSize: 17 }}>Face ID / device app lock</Text><Switch accessibilityLabel="Device app lock" disabled={busy} value={preferences.appLock} onValueChange={value => void setLock(value)} /></View>
    <Text style={{ color: theme.muted, lineHeight: 22 }}>Lock after five minutes in the background. Device passcode and normal sign-in remain available. Motion follows your device’s Reduce Motion setting.</Text>
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 21, fontFamily: "HoopCheckDisplay" }}>Storage</Text>
      <Text style={{ color: theme.muted, lineHeight: 20 }}>Clear downloaded public directory data on this device. Your account, saved posts, drafts and preferences are not deleted. Directory pages may need an internet connection to reload.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Clear cached directory data" accessibilityState={{ disabled: cacheBusy, busy: cacheBusy }} disabled={cacheBusy} onPress={() => void clearCachedDirectoryData()} style={{ minHeight: 48, justifyContent: "center", borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, paddingHorizontal: 14, borderRadius: theme.radius.control }}>
        <Text style={{ color: theme.foreground, fontWeight: "700" }}>{cacheBusy ? "Clearing cached data…" : "Clear cached directory data"}</Text>
      </Pressable>
      {cacheMessage ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: theme.foreground }}>{cacheMessage}</Text> : null}
    </View>
    <PublicSystemLinksSetting />
    {process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED === "true" ? <Pressable accessibilityRole="button" accessibilityLabel={ft("Delete account")} onPress={() => router.push("/account/delete")}
      style={{ minHeight: 48, justifyContent: "center", borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, paddingHorizontal: 14 }}>
      <Text style={{ color: theme.foreground, fontWeight: "700" }}>{ft("Delete account")}</Text>
    </Pressable> : null}
    <AlternateIcons />
    {error ? <Text accessibilityRole="alert" style={{ color: theme.accent }}>{error}</Text> : null}
  </ScrollView>;
}
