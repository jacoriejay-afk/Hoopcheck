import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandHeading } from "../components/BrandHeading";
import { devicePrivacyText, type DevicePrivacyKey } from "../../../lib/mobile-copy/device-privacy-copy";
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
import { BottomBarSetting } from "../components/bottom-bar-setting";
import { AlternateIcons } from "../components/AlternateIcons";
import { useRef, useState } from "react";
import { clearPublicCache } from "../src/native/cache";
import { useRouter } from "expo-router";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../components/AppText";
import { Ionicons } from "@expo/vector-icons";
import { useNativeAccount } from "../src/native/useNativeAccount";
import * as LocalAuthentication from "expo-local-authentication";
import { useDevicePreferences } from "../src/native/preferences";
import { useEntryTheme } from "../src/theme";

export default function Settings() {
  const theme = useEntryTheme();
  const insets=useSafeAreaInsets();
  const type=useEditorialType();
  const haptic=useHaptics();
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const nav=(label:string)=>nativeNavigationText(language,label);
  const local=(key:Parameters<typeof settingsAlertText>[1])=>settingsAlertText(language,key);
  const direction=nativeDirection(language);
  const {fontScale}=useWindowDimensions();
  const chevron=direction==="rtl"?"arrow-back":"arrow-forward";
  const router = useRouter();
  const { preferences, update } = useDevicePreferences();
  const { account, loading: accountLoading, error: accountError, retry: retryAccount } = useNativeAccount();
  const signOutLock=useRef(false);
  const [signingOut,setSigningOut]=useState(false);
  const [showBenefits,setShowBenefits]=useState(false);
  const [switchOpen,setSwitchOpen]=useState(false);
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
      resumePush?.();setError("signOutError");
    } finally{signOutLock.current=false;setSigningOut(false);}
  }
  const [themeBusy, setThemeBusy] = useState(false);
  const [error, setError] = useState<DevicePrivacyKey | "">("");
  const [busy, setBusy] = useState(false);
  const clearingCache = useRef(false);
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheMessage, setCacheMessage] = useState<DevicePrivacyKey | "">("");
  async function clearCachedDirectoryData() {
    if (clearingCache.current) return;
    clearingCache.current = true;
    setCacheBusy(true);
    setCacheMessage("");
    try {
      await clearPublicCache();
      setCacheMessage("cacheCleared");
    } catch {
      setCacheMessage("clearCacheError");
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
        if (!await LocalAuthentication.isEnrolledAsync()) { setError("enrollAppLockFirst"); return; }
        const result = await LocalAuthentication.authenticateAsync({ promptMessage: devicePrivacyText(language, "enableAppLock"), disableDeviceFallback: false });
        if (!result.success) { setError("appLockCancelled"); return; }
      }
      await update({ appLock: enabled });
    } catch { setError("appLockSaveError"); }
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
    return <View style={{gap:4}}><BrandHeading accessibilityRole="header" size="page" style={{paddingBottom:4}}>{title}</BrandHeading>
      <View style={{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:theme.border}}>{children}</View></View>;
  }
  const tier=account?.tier==="premium"?"Premium":account?.tier==="pro"?"Pro":"Free";
  return <ScrollView testID="settings-theme-surface" style={{flex:1,backgroundColor:theme.background}} contentContainerStyle={{direction,padding:theme.spacing.md,paddingBottom:Platform.OS==="ios"?insets.bottom+100:theme.spacing.xl,gap:theme.spacing.lg,width:"100%",maxWidth:680,alignSelf:"center"}}>
    {group(ft("Profile"),<>
      {row("person-circle-outline",local("profileAccount"),()=>router.push("/account"))}
      {row("create-outline",nav("Edit profile"),()=>router.push("/account/edit"))}
      {row("person-circle-outline",nativeText(language,"switchAccount"),()=>setSwitchOpen(value=>!value),nativeText(language,"anotherAccount"))}
      {switchOpen?<View style={{padding:12,gap:10}}>
        <Text style={{color:theme.foreground}}>{nativeText(language,"switchConfirm")}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{disabled:signingOut,busy:signingOut}} disabled={signingOut} onPress={()=>void signOut()} style={{minHeight:48,justifyContent:"center",alignItems:"center",borderRadius:theme.radius.control,backgroundColor:theme.accentSurface}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{signingOut?nativeText(language,"signingIn"):nativeText(language,"switchContinue")}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={signingOut} onPress={()=>setSwitchOpen(false)} style={{minHeight:44,justifyContent:"center",alignItems:"center"}}><Text style={{color:theme.foreground}}>{nativeText(language,"switchCancel")}</Text></Pressable>
      </View>:null}
    </>)}
    <View accessibilityRole="radiogroup" accessibilityLabel={nativeText(language,"appearance")} style={{gap:5}}>
      <Text accessibilityRole="header" style={{color:theme.accentText,...type("action",nativeText(language,"appearance")),paddingHorizontal:8}}>{nativeText(language,"appearance")}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:5}}>
        {(["system","light","dark","midnight"] as const).map(value=>{
          const selected=preferences.theme===value;
          const label=value==="system"?local("systemTheme"):value==="midnight"?"Midnight Black":value==="light"?local("lightTheme"):local("darkTheme");
          return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={language==="en"&&value!=="system"?`${label} theme`:label} accessibilityState={{checked:selected,disabled:themeBusy}} aria-checked={selected} aria-disabled={themeBusy} disabled={themeBusy} onPress={()=>{
            setThemeBusy(true);setError("");haptic("tab");
            void update({theme:value}).catch(()=>setError("appearanceSaveError")).finally(()=>setThemeBusy(false));
          }} style={{flexGrow:1,flexBasis:fontScale>=1.4?"100%":121,minWidth:0,minHeight:48,flexDirection:"row",alignItems:"center",gap:8,borderRadius:theme.radius.control,padding:8,backgroundColor:selected?theme.accentSurface:theme.surface,borderWidth:1,borderColor:selected?theme.accent:theme.border}}>
            <View accessible={false} style={{width:24,height:20,flexShrink:0,borderRadius:5,borderWidth:1,borderColor:theme.border,backgroundColor:value==="light"?"#F4F4F1":value==="dark"?"#171717":value==="midnight"?"#000000":theme.elevatedSurface,alignItems:"center",justifyContent:"center"}}>
              {value==="system"?<Ionicons name="contrast-outline" size={14} color={theme.foreground}/>:<View style={{width:10,height:3,backgroundColor:theme.button,borderRadius:2}}/>}
            </View><Text style={{...type("label",label),flex:1,minWidth:0,color:theme.foreground}}>{label}</Text>{selected?<Ionicons accessible={false} name="checkmark" size={14} color={theme.accentText}/>:null}
          </Pressable>;
        })}
      </View>
    </View>
    <GlassAppearancePicker />
    <AlternateIcons />
    {!accountLoading && account ? <BottomBarSetting key={account.user.id} owner={account.user.id} canUseFeed={account.features.canReadHoopFeed===true} /> : null}
    {account?<AccountLanguageSetting key={account.user.id} owner={account.user.id}/>:null}
    {group(local("alertsMessages"),<>
      {row("notifications-outline",nav("Alerts"),()=>router.push("/notifications"))}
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
    <AdminSafetyCenter />
    <StaffAccessCheck />
    {group(local("helpLegal"),<>
      {row("help-circle-outline",local("support"),()=>router.push("/account/support"))}
      {row("information-circle-outline","About HoopCheck",()=>router.push("/about"))}
      {row("document-text-outline",nativeText(language,"privacy"),()=>router.push({pathname:"/account/policies",params:{kind:"privacy"}}))}
      {row("document-text-outline",nativeText(language,"terms"),()=>router.push({pathname:"/account/policies",params:{kind:"terms"}}))}
    </>)}
    {!account && !accountLoading && accountError ? <View style={{gap:6}}><Text accessibilityRole="alert" style={{color:theme.muted}}>{accountError}</Text><Pressable accessibilityRole="button" onPress={retryAccount} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent,fontWeight:"700"}}>{devicePrivacyText(language, "retryAccount")}</Text></Pressable></View> : null}
    {group(nativeText(language,"device"),<>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, paddingHorizontal:12, minHeight:52 }}><Text style={{ flex:1,minWidth:0,color: theme.foreground, fontSize: 17 }}>{devicePrivacyText(language, "haptics")}</Text><Switch accessibilityLabel={devicePrivacyText(language, "haptics")} value={preferences.haptics} onValueChange={value => void update({ haptics: value }).catch(() => setError("hapticsSaveError"))} /></View>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, paddingHorizontal:12, minHeight:52 }}><Text style={{ flex:1,minWidth:0,color: theme.foreground, fontSize: 17 }}>{devicePrivacyText(language, "appLock")}</Text><Switch accessibilityLabel={devicePrivacyText(language, "appLock")} disabled={busy} value={preferences.appLock} onValueChange={value => void setLock(value)} /></View>
    <Text style={{ color: theme.muted, lineHeight: 22, paddingHorizontal:12, paddingBottom:10 }}>{devicePrivacyText(language, "lockDescription")}</Text>
    </>)}
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 21, fontFamily: "HoopCheckDisplay" }}>{local("storage")}</Text>
      <Text style={{ color: theme.muted, lineHeight: 20 }}>{devicePrivacyText(language, "directoryCacheDescription")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={devicePrivacyText(language, "clearCache")} accessibilityState={{ disabled: cacheBusy, busy: cacheBusy }} disabled={cacheBusy} onPress={() => void clearCachedDirectoryData()} style={{ minHeight: 48, justifyContent: "center", borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, paddingHorizontal: 14, borderRadius: theme.radius.control }}>
        <Text style={{ color: theme.foreground, fontWeight: "700" }}>{cacheBusy ? devicePrivacyText(language, "clearingCache") : devicePrivacyText(language, "clearCache")}</Text>
      </Pressable>
      {cacheMessage ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: theme.foreground }}>{devicePrivacyText(language, cacheMessage)}</Text> : null}
    </View>
    <PublicSystemLinksSetting />
    <Pressable accessibilityRole="button" accessibilityLabel={local("signOutDevice")} accessibilityState={{disabled:signingOut,busy:signingOut}} onPress={()=>void signOut()} disabled={signingOut}
      style={{minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border,backgroundColor:theme.surface}}>
      <Text style={{...type("action",local("signOutDevice")),color:theme.accentText}}>{signingOut?ft("Loading…"):local("signOutDevice")}</Text>
    </Pressable>
    {error ? <Text accessibilityRole="alert" style={{ color: theme.accent }}>{devicePrivacyText(language, error)}</Text> : null}
  </ScrollView>;
}
