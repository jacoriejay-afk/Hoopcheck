import {FollowPrivacySetting} from "../components/FollowPrivacySetting";
import {nativeFollowPrivacyEnabled} from "../src/native/followPrivacyClient";
import { TipOffModePicker } from "../components/TipOffModePicker";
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
import { settingsSectionTitle } from "../../../lib/mobile-copy/settings-section-copy";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";
import { nativeText,nativeDirection } from "../src/native/languageCopy";
import { AccountLanguageSetting } from "../components/AccountLanguageSetting";
import { PublicSystemLinksSetting } from "../components/PublicSystemLinks";
import { StaffAccessCheck } from "../components/StaffAccessCheck";
import { BlockedAccounts } from "../components/BlockedAccounts";
import { AdminDiscoveryEntry } from "../components/AdminDiscovery";
import { AdminSafetyCenter } from "../components/AdminSafetyCenter";
import { GlassAppearancePicker } from "../components/glass-appearance-picker";
import { BottomBarSetting } from "../components/bottom-bar-setting";
import { AlternateIcons } from "../components/AlternateIcons";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import AsyncStorage from "../src/lib/scopedAsyncStorage";
import { accountPickerKey } from "../../../lib/auth/remembered-accounts";
import { loadSwitchEmails, settleSwitchPicker, type SwitchPicker } from "../src/native/accountSwitchPicker";
import { rememberSwitchEmail } from "../src/native/recoveryEmail";
import { clearPublicCache } from "../src/native/cache";
import { readWithDeadline } from "../src/native/readDeadline";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { Ionicons } from "@expo/vector-icons";
import { useNativeAccount } from "../src/native/useNativeAccount";
import * as LocalAuthentication from "expo-local-authentication";
import { useDevicePreferences } from "../src/native/preferences";
import { useEntryTheme } from "../src/theme";

type Glyph=keyof typeof Ionicons.glyphMap;
function SettingsRow({icon,title,open,detail,theme,type,haptic,chevron}:{
  icon:Glyph;title:string;open:()=>void;detail?:string;
  theme:ReturnType<typeof useEntryTheme>;type:ReturnType<typeof useEditorialType>;
  haptic:ReturnType<typeof useHaptics>;chevron:Glyph;
}) {
    return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={()=>{haptic("tab");open();}}
      style={({pressed})=>({minHeight:49,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border,paddingVertical:6,paddingHorizontal:8,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
      <Ionicons accessible={false} name={icon} size={19} color={theme.accentText}/>
      <View style={{minWidth:0,flex:1,gap:2}}><Text style={{...type("action",title),color:theme.foreground}}>{title}</Text>{detail?<Text style={{...type("label",detail),color:theme.muted}}>{detail}</Text>:null}</View>
      <Ionicons accessible={false} name={chevron} size={15} color={theme.muted}/>
    </Pressable>;
  }

export default function Settings() {
  const theme = useEntryTheme();
  const type=useEditorialType();
  const haptic=useHaptics();
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const nav=(label:string)=>nativeNavigationText(language,label);
  const local=(key:Parameters<typeof settingsAlertText>[1])=>settingsAlertText(language,key);
  const direction=nativeDirection(language);
  const chevron=direction==="rtl"?"arrow-back":"arrow-forward";
  const router = useRouter();
  const { preferences, update } = useDevicePreferences();
  const { account, loading: accountLoading, error: accountError, retry: retryAccount } = useNativeAccount();
  const signOutLock=useRef(false);
  const [signingOut,setSigningOut]=useState(false);
  const [showBenefits,setShowBenefits]=useState(false);
  const [switchPicker,setSwitchPicker]=useState<SwitchPicker|null>(null);
  const pickerRequest=useRef(0);
  const switchOwner=account?.user.id??null;
  const switchOpen=Boolean(switchOwner&&switchPicker?.owner===switchOwner);
  const invalidateSwitchPicker=useCallback(()=>{pickerRequest.current++;},[]);
  function closeSwitchPicker(){invalidateSwitchPicker();setSwitchPicker(null);}
  useLayoutEffect(()=>{
    invalidateSwitchPicker();
    setSwitchPicker(null);
    return invalidateSwitchPicker;
  },[switchOwner,invalidateSwitchPicker]);
  async function openSwitchPicker(){
    if(!switchOwner||signOutLock.current)return;
    if(switchOpen){closeSwitchPicker();return;}
    const owner=switchOwner,request=++pickerRequest.current;
    setSwitchPicker({owner,request,emails:null});
    const emails=await loadSwitchEmails(owner,
      ()=>readWithDeadline(()=>AsyncStorage.getItem(accountPickerKey),2000),
      ()=>readWithDeadline(()=>supabase.auth.getSession(),2000));
    if(pickerRequest.current===request)setSwitchPicker(current=>settleSwitchPicker(current,owner,request,emails));
  }
  async function signOut(nextEmail="",expectedOwner?:string){
    if(signOutLock.current)return;
    signOutLock.current=true;setSigningOut(true);setError("");
    let resumePush:(()=>void)|undefined;
    try {
      const verifySwitchOwner=async()=>{
        if(!expectedOwner)return;
        const session=await readWithDeadline(()=>supabase.auth.getSession(),2000);
        if(session.error||session.data.session?.user.id!==expectedOwner)throw Error("Your account changed");
      };
      await verifySwitchOwner();
      resumePush=await revokeNativeChatPushBeforeSignOut();
      await verifySwitchOwner();
      rememberSwitchEmail(nextEmail);
      const result=await supabase.auth.signOut({scope:"local"});
      if(result.error)throw result.error;
      router.replace("/sign-in");
    } catch {
      rememberSwitchEmail("");resumePush?.();setError("signOutError");
    } finally{signOutLock.current=false;setSigningOut(false);}
  }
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
  function row(icon:Glyph,title:string,open:()=>void,detail?:string) {
    return <SettingsRow key={title} {...{icon,title,detail,open,theme,type,haptic,chevron}}/>;
  }
  function group(title:string,children:ReactNode){
    return <View style={{gap:4}}><BrandHeading accessibilityRole="header" size="page" style={{paddingBottom:4}}>{title}</BrandHeading>
      <View style={{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:theme.border}}>{children}</View></View>;
  }
  const tier=account?.tier==="premium"?"Premium":account?.tier==="pro"?"Pro":"Free";
  return <ScrollView testID="settings-theme-surface" style={{flex:1,backgroundColor:theme.background}} contentContainerStyle={{direction,padding:theme.spacing.md,paddingBottom:theme.spacing.xl,gap:theme.spacing.lg,width:"100%",maxWidth:680,alignSelf:"center"}}>
    <AdminDiscoveryEntry />
    {group(settingsSectionTitle(language,"account"),<>
      {row("person-circle-outline",local("profileAccount"),()=>router.push("/account"))}
      {row("create-outline",nav("Edit profile"),()=>router.push("/account/edit"))}
      {switchOwner?<SettingsRow icon="person-circle-outline" title={nativeText(language,"switchAccount")}
        detail={nativeText(language,"chooseAccount")} open={openSwitchPicker} {...{theme,type,haptic,chevron}}/>:null}
      {switchOpen?<View style={{padding:12,gap:10}}>
        <Text style={{color:theme.muted}}>{nativeText(language,"switchConfirm")}</Text>
        {switchPicker?.emails===null?<Text accessibilityRole="progressbar" style={{color:theme.muted}}>{ft("Loading…")}</Text>:null}
        {switchPicker?.emails?.map(email=><Pressable key={email} accessibilityRole="button" disabled={signingOut}
          onPress={()=>{if(switchOwner)void signOut(email,switchOwner);}} style={({pressed})=>({minHeight:48,justifyContent:"center",paddingHorizontal:12,borderRadius:theme.radius.control,backgroundColor:pressed?theme.accentSurface:theme.surface})}>
          <Text style={{color:theme.foreground,fontWeight:"700"}}>{email}</Text>
        </Pressable>)}
        <Pressable accessibilityRole="button" accessibilityState={{disabled:signingOut,busy:signingOut}} disabled={signingOut} onPress={()=>{if(switchOwner)void signOut("",switchOwner);}} style={{minHeight:48,justifyContent:"center",alignItems:"center",borderRadius:theme.radius.control,backgroundColor:theme.accentSurface}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{signingOut?ft("Loading…"):nativeText(language,"anotherAccount")}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={signingOut} onPress={closeSwitchPicker} style={{minHeight:44,justifyContent:"center",alignItems:"center"}}><Text style={{color:theme.foreground}}>{nativeText(language,"switchCancel")}</Text></Pressable>
      </View>:null}
      {row("card-outline",ft("Manage membership"),()=>router.push("/membership"),account?`${tier} membership`:undefined)}
      {row("list-outline",showBenefits?"Hide membership benefits":"See membership benefits",()=>setShowBenefits(value=>!value))}
      {showBenefits?<View style={{padding:10}}><MembershipPreview/></View>:null}
    <TipOffModePicker />
    <GlassAppearancePicker />
    <AlternateIcons />
    {!accountLoading && account ? <BottomBarSetting key={account.user.id} owner={account.user.id} canUseFeed={account.features.canReadHoopFeed===true} /> : null}
    {account?<AccountLanguageSetting key={account.user.id} owner={account.user.id}/>:null}
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, paddingHorizontal:12, minHeight:52 }}><Text style={{ flex:1,minWidth:0,color: theme.foreground, fontSize: 17 }}>{devicePrivacyText(language, "haptics")}</Text><Switch accessibilityLabel={devicePrivacyText(language, "haptics")} value={preferences.haptics} onValueChange={value => void update({ haptics: value }).catch(() => setError("hapticsSaveError"))} /></View>
    {!account && !accountLoading && accountError ? <View style={{gap:6}}><Text accessibilityRole="alert" style={{color:theme.muted}}>{accountError}</Text><Pressable accessibilityRole="button" onPress={retryAccount} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{devicePrivacyText(language, "retryAccount")}</Text></Pressable></View> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={local("signOutDevice")} accessibilityState={{disabled:signingOut,busy:signingOut}} onPress={()=>void signOut()} disabled={signingOut}
      style={{minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border,backgroundColor:theme.surface}}>
      <Text style={{...type("action",local("signOutDevice")),color:theme.accentText}}>{signingOut?ft("Loading…"):local("signOutDevice")}</Text>
    </Pressable>
    </>)}
    {group(settingsSectionTitle(language,"notifications"),<>
      {row("notifications-outline",nav("Alerts"),()=>router.push("/notifications"))}
    </>)}
    {group(settingsSectionTitle(language,"privacy"),<>
      {nativeFollowPrivacyEnabled&&switchOwner?<FollowPrivacySetting key={switchOwner} owner={switchOwner}/>:null}
      {row("lock-closed-outline",ft("Two-factor authentication"),()=>router.push("/account/security"))}
      {row("shield-checkmark-outline",ft("Privacy Request Center"),()=>router.push("/account/privacy-center"))}
      {process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED==="true"?row("trash-outline",ft("Delete account"),()=>router.push("/account/delete")):null}
      {row("document-text-outline",nativeText(language,"privacy"),()=>router.push({pathname:"/account/policies",params:{kind:"privacy"}}))}
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, paddingHorizontal:12, minHeight:52 }}><Text style={{ flex:1,minWidth:0,color: theme.foreground, fontSize: 17 }}>{devicePrivacyText(language, "appLock")}</Text><Switch accessibilityLabel={devicePrivacyText(language, "appLock")} disabled={busy} value={preferences.appLock} onValueChange={value => void setLock(value)} /></View>
    <Text style={{ color: theme.muted, lineHeight: 22, paddingHorizontal:12, paddingBottom:10 }}>{devicePrivacyText(language, "lockDescription")}</Text>
    <BlockedAccounts />
    <StaffAccessCheck />
    <AdminSafetyCenter />
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 21, fontFamily: "HoopCheckDisplay" }}>{local("storage")}</Text>
      <Text style={{ color: theme.muted, lineHeight: 20 }}>{devicePrivacyText(language, "directoryCacheDescription")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={devicePrivacyText(language, "clearCache")} accessibilityState={{ disabled: cacheBusy, busy: cacheBusy }} disabled={cacheBusy} onPress={() => void clearCachedDirectoryData()} style={{ minHeight: 48, justifyContent: "center", borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, paddingHorizontal: 14, borderRadius: theme.radius.control }}>
        <Text style={{ color: theme.foreground, fontWeight: "700" }}>{cacheBusy ? devicePrivacyText(language, "clearingCache") : devicePrivacyText(language, "clearCache")}</Text>
      </Pressable>
      {cacheMessage ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: theme.foreground }}>{devicePrivacyText(language, cacheMessage)}</Text> : null}
    </View>
    </>)}
    {group(settingsSectionTitle(language,"about"),<>
      {row("help-circle-outline",local("support"),()=>router.push("/account/support"))}
      {row("information-circle-outline","About HoopCheck",()=>router.push("/about"))}
      {row("document-text-outline",nativeText(language,"terms"),()=>router.push({pathname:"/account/policies",params:{kind:"terms"}}))}
    <PublicSystemLinksSetting />
    </>)}
    {error ? <Text accessibilityRole="alert" style={{ color: theme.accentText }}>{devicePrivacyText(language, error)}</Text> : null}
  </ScrollView>;
}
