import { devicePrivacyText } from "../../../lib/mobile-copy/device-privacy-copy";
import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { useEditorialType } from "../src/editorialType";
import { useHaptics } from "../src/native/haptics";
import { MembershipPreview } from "../components/MembershipPreview";
import { revokeNativeChatPushBeforeSignOut } from "../src/native/nativeChatPush";
import { supabase } from "../src/lib/supabase";
import type { ReactNode } from "react";
import { nativeFeatureText } from "../src/native/featureCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";
import { nativeText,nativeDirection } from "../src/native/languageCopy";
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
  const type=useEditorialType();
  const haptic=useHaptics();
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const nav=(label:string)=>nativeNavigationText(language,label);
  const local=(key:Parameters<typeof settingsAlertText>[1])=>settingsAlertText(language,key);
  const direction=nativeDirection(language);
  const chevron=direction==="rtl"?"chevron-back":"chevron-forward";
  const router = useRouter();
  const { preferences, update } = useDevicePreferences();
  const { account, loading: accountLoading, error: accountError, retry: retryAccount } = useNativeAccount();
  const signOutLock=useRef(false);
  const [signingOut,setSigningOut]=useState(false);
  const [showBenefits,setShowBenefits]=useState(false);
  async function signOut(){
    if(signOutLock.current)return;
    signOutLock.current=true;setSigningOut(true);setError("");
    let resumePush:(()=>void)|undefined;
    try {
      resumePush=await revokeNativeChatPushBeforeSignOut();
      const result=await supabase.auth.signOut({scope:"local"});
      if(result.error)throw result.error;
      router.replace("/sign-in");
    } catch {
      resumePush?.();setError("Couldn’t sign out. Please try again.");
    } finally{signOutLock.current=false;setSigningOut(false);}
  }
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
        const result = await LocalAuthentication.authenticateAsync({ promptMessage: devicePrivacyText(language, "enableAppLock"), disableDeviceFallback: false });
        if (!result.success) { setError("App lock was not enabled. You can try again."); return; }
      }
      await update({ appLock: enabled });
    } catch { setError("Unable to save app lock. Please try again."); }
    finally { setBusy(false); }
  }
  type Glyph=keyof typeof Ionicons.glyphMap;
  function row(icon:Glyph,title:string,open:()=>void,detail?:string) {
    return <Pressable key={title} accessibilityRole="button" accessibilityLabel={title} onPress={()=>{haptic("tab");open();}}
      style={({pressed})=>({minHeight:49,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border,paddingVertical:6,paddingHorizontal:8,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
      <Ionicons accessible={false} name={icon} size={19} color={theme.accentText}/>
      <View style={{minWidth:0,flex:1,gap:2}}><Text style={{...type("action",title),color:theme.foreground}}>{title}</Text>{detail?<Text style={{...type("label",detail),color:theme.muted}}>{detail}</Text>:null}</View>
      <Ionicons accessible={false} name={chevron} size={15} color={theme.muted}/>
    </Pressable>;
  }
  function group(title:string,children:ReactNode){
    return <View style={{gap:4}}><Text accessibilityRole="header" style={{color:theme.accentText,...type("action",title),paddingHorizontal:8,paddingBottom:2}}>{title}</Text>
      <View style={{backgroundColor:theme.surface,borderRadius:theme.radius.card,overflow:"hidden"}}>{children}</View></View>;
  }
  const tier=account?.tier==="premium"?"Premium":account?.tier==="pro"?"Pro":"Free";
  return <ScrollView testID="settings-theme-surface" style={{flex:1,backgroundColor:theme.dark?theme.background:orangeIdentity.lightBackground}} contentContainerStyle={{direction,padding:theme.spacing.md,paddingBottom:theme.spacing.xl,gap:theme.spacing.lg,width:"100%",maxWidth:680,alignSelf:"center"}}>
    {group(ft("Profile"),<>
      {row("person-circle-outline",local("profileAccount"),()=>router.push("/account"))}
      {row("create-outline",nav("Edit profile"),()=>router.push("/account/edit"))}
      {row("videocam-outline","Creator Studio",()=>router.push("/account/creator-studio"))}
      {row("people-outline",nav("Connections"),()=>router.push("/connections"))}
    </>)}
    <View accessibilityRole="radiogroup" accessibilityLabel={nativeText(language,"appearance")} style={{gap:5}}>
      <Text accessibilityRole="header" style={{color:theme.accentText,...type("action",nativeText(language,"appearance")),paddingHorizontal:8}}>{nativeText(language,"appearance")}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:5}}>
        {(["system","light","dark","midnight"] as const).map(value=>{
          const selected=preferences.theme===value;
          const label=value==="system"?local("systemTheme"):value==="midnight"?"Midnight Black":value==="light"?local("lightTheme"):local("darkTheme");
          return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={language==="en"&&value!=="system"?`${label} theme`:label} accessibilityState={{checked:selected,disabled:themeBusy}} aria-checked={selected} aria-disabled={themeBusy} disabled={themeBusy} onPress={()=>{
            setThemeBusy(true);setError("");haptic("tab");
            void update({theme:value}).catch(()=>setError("Couldn’t save appearance. Please try again.")).finally(()=>setThemeBusy(false));
          }} style={{flexGrow:1,flexBasis:121,minHeight:48,flexDirection:"row",alignItems:"center",gap:8,borderRadius:theme.radius.control,padding:8,backgroundColor:selected?theme.accentSurface:theme.surface,borderWidth:1,borderColor:selected?theme.accent:theme.border}}>
            <View accessible={false} style={{width:24,height:20,borderRadius:5,borderWidth:1,borderColor:theme.border,backgroundColor:value==="light"?"#F4F4F1":value==="dark"?"#171717":value==="midnight"?"#000000":theme.elevatedSurface,alignItems:"center",justifyContent:"center"}}>
              {value==="system"?<Ionicons name="contrast-outline" size={14} color={theme.foreground}/>:<View style={{width:10,height:3,backgroundColor:theme.button,borderRadius:2}}/>}
            </View><Text style={{...type("label",label),flex:1,color:theme.foreground}}>{label}</Text>{selected?<Ionicons accessible={false} name="checkmark" size={14} color={theme.accentText}/>:null}
          </Pressable>;
        })}
      </View>
    </View>
    <GlassAppearancePicker />
    {account?<AccountLanguageSetting key={account.user.id} owner={account.user.id}/>:null}
    {group(local("alertsMessages"),<>
      {row("notifications-outline",nav("Alerts"),()=>router.push("/notifications"))}
      {row("chatbubble-outline","HoopChat",()=>router.push("/messages"))}
    </>)}
    {group(nativeText(language,"membership"),<>
      {row("card-outline",ft("Manage membership"),()=>router.push("/membership"),account?`${tier} membership`:undefined)}
      {row("list-outline",showBenefits?"Hide membership benefits":"See membership benefits",()=>setShowBenefits(value=>!value))}
      {showBenefits?<View style={{padding:10}}><MembershipPreview/></View>:null}
    </>)}
    {group(ft("Privacy & safety"),<>
      {row("lock-closed-outline",ft("Two-factor authentication"),()=>router.push("/account/security"))}
      {row("shield-checkmark-outline",ft("Privacy Request Center"),()=>router.push("/account/privacy-center"))}
      {process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED==="true"?row("trash-outline",ft("Delete account"),()=>router.push("/account/delete")):null}
    </>)}
    <BlockedAccounts />
    {group(local("helpLegal"),<>
      {row("help-circle-outline",local("support"),()=>router.push("/account/support"))}
      {row("information-circle-outline","About HoopCheck",()=>router.push("/about"))}
      {row("document-text-outline",nativeText(language,"privacy"),()=>router.push({pathname:"/account/policies",params:{kind:"privacy"}}))}
      {row("document-text-outline",nativeText(language,"terms"),()=>router.push({pathname:"/account/policies",params:{kind:"terms"}}))}
    </>)}
    {account?.workspaces?.owner || account?.workspaces?.ambassador ? <View style={{gap:5}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,...theme.type.section}}>Private workspaces</Text>
      {account.workspaces.owner ? <Pressable testID="settings-owner-hq" accessibilityRole="button" onPress={()=>router.push("/account/owner-hq")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="shield-checkmark-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>Owner HQ</Text><Ionicons name={chevron} size={16} color={theme.muted}/></Pressable> : null}
      {account.workspaces.ambassador ? <Pressable testID="settings-ambassador-hq" accessibilityRole="button" onPress={()=>router.push("/account/ambassador-hq")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="megaphone-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>Ambassador HQ</Text><Ionicons name={chevron} size={16} color={theme.muted}/></Pressable> : null}
    </View> : null}
    {!account && !accountLoading && accountError ? <View style={{gap:6}}><Text accessibilityRole="alert" style={{color:theme.muted}}>{accountError}</Text><Pressable accessibilityRole="button" onPress={retryAccount} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent,fontWeight:"700"}}>Retry account verification</Text></Pressable></View> : null}
    {account && NATIVE2_ENABLED.travelMode ? <Pressable accessibilityRole="button" onPress={()=>router.push("/account/travel-mode")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="globe-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>Travel Mode</Text><Ionicons name={chevron} size={16} color={theme.muted}/></Pressable> : null}
    {account?.user.accountType==="player" && NATIVE2_ENABLED.highlightCamera ? <Pressable accessibilityRole="button" onPress={()=>router.push("/account/highlight-camera")} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Ionicons name="videocam-outline" size={20} color={theme.accent}/><Text style={{flex:1,color:theme.foreground,fontWeight:"700"}}>HoopCam</Text><Ionicons name={chevron} size={16} color={theme.muted}/></Pressable> : null}
    <AdminSafetyCenter />
    <StaffAccessCheck />
    <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:24,fontFamily:"HoopCheckDisplay"}}>{nativeText(language,"device")}</Text>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}><Text style={{ color: theme.foreground, fontSize: 17 }}>{devicePrivacyText(language, "haptics")}</Text><Switch accessibilityLabel={devicePrivacyText(language, "haptics")} value={preferences.haptics} onValueChange={value => void update({ haptics: value }).catch(() => setError("Couldn’t save haptics preference."))} /></View>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}><Text style={{ color: theme.foreground, fontSize: 17 }}>{devicePrivacyText(language, "appLock")}</Text><Switch accessibilityLabel={devicePrivacyText(language, "appLock")} disabled={busy} value={preferences.appLock} onValueChange={value => void setLock(value)} /></View>
    <Text style={{ color: theme.muted, lineHeight: 22 }}>Lock after five minutes in the background. Device passcode and normal sign-in remain available. Motion follows your device’s Reduce Motion setting.</Text>
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 21, fontFamily: "HoopCheckDisplay" }}>{local("storage")}</Text>
      <Text style={{ color: theme.muted, lineHeight: 20 }}>Clear downloaded public directory data on this device. Your account, saved posts, drafts and preferences are not deleted. Directory pages may need an internet connection to reload.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={devicePrivacyText(language, "clearCache")} accessibilityState={{ disabled: cacheBusy, busy: cacheBusy }} disabled={cacheBusy} onPress={() => void clearCachedDirectoryData()} style={{ minHeight: 48, justifyContent: "center", borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, paddingHorizontal: 14, borderRadius: theme.radius.control }}>
        <Text style={{ color: theme.foreground, fontWeight: "700" }}>{cacheBusy ? devicePrivacyText(language, "clearingCache") : devicePrivacyText(language, "clearCache")}</Text>
      </Pressable>
      {cacheMessage ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: theme.foreground }}>{cacheMessage}</Text> : null}
    </View>
    <PublicSystemLinksSetting />
    <AlternateIcons />
    <Pressable accessibilityRole="button" accessibilityLabel={local("signOutDevice")} accessibilityState={{disabled:signingOut,busy:signingOut}} onPress={()=>void signOut()} disabled={signingOut}
      style={{minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border,backgroundColor:theme.surface}}>
      <Text style={{...type("action",local("signOutDevice")),color:theme.accentText}}>{signingOut?ft("Loading…"):local("signOutDevice")}</Text>
    </Pressable>
    {error ? <Text accessibilityRole="alert" style={{ color: theme.accent }}>{error}</Text> : null}
  </ScrollView>;
}
