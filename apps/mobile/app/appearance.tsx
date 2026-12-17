import { appearanceChoices } from "../src/native/themePreference";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useDevicePreferences } from "../src/native/preferences";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeText } from "../src/native/languageCopy";
import { devicePrivacyText } from "../../../lib/mobile-copy/device-privacy-copy";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";
import { useHaptics } from "../src/native/haptics";
import { GlassAppearancePicker } from "../components/glass-appearance-picker";
import { AsphaltBackdrop } from "../components/AsphaltBackdrop";
import { AppText as Text } from "../components/AppText";
import { useEntryTheme } from "../src/theme";

/** Device-only appearance is available before sign-in as well as in Settings. */
export default function AppearanceScreen() {
  const theme = useEntryTheme();
  const {preferences,ready,update}=useDevicePreferences();
  const {language}=useNativeLanguage();
  const haptic=useHaptics();
  const [saving,setSaving]=useState(false),[error,setError]=useState(false);
  return <View style={{flex:1,backgroundColor:theme.background}}><AsphaltBackdrop /><ScrollView style={{ flex: 1 }}
    contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl, maxWidth: 600, width: "100%", alignSelf: "center" }}>
    <View accessibilityRole="radiogroup" accessibilityLabel={nativeText(language,"appearance")} style={{gap:8,marginBottom:16}}>
      <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{nativeText(language,"appearance")}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{appearanceChoices.map(value=>{const label=value==="orange"?"Orange":value==="midnight"?"Darker":value==="dark"?"Asphalt":settingsAlertText(language,value==="system"?"systemTheme":"lightTheme");const checked=preferences.theme===value;return <Pressable key={value} accessibilityRole="radio" accessibilityState={{checked,disabled:!ready||saving}} disabled={!ready||saving} onPress={()=>{if(checked)return;haptic("tab");setSaving(true);setError(false);void update({theme:value}).catch(()=>setError(true)).finally(()=>setSaving(false));}} style={{flexGrow:1,flexBasis:130,minHeight:48,padding:10,borderRadius:theme.radius.control,borderWidth:1,borderColor:checked?theme.accent:theme.border,backgroundColor:checked?theme.accentSurface:theme.surface,justifyContent:"center"}}><Text style={{color:theme.foreground,fontWeight:checked?"700":"500"}}>{label}</Text></Pressable>;})}</View>
      {error?<Text accessibilityRole="alert" style={{color:theme.error}}>{devicePrivacyText(language,"appearanceSaveError")}</Text>:null}
    </View>
    <GlassAppearancePicker />
  </ScrollView></View>;
}
