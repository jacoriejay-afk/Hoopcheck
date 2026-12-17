import { useRef, useState } from "react";
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText as Text } from "./AppText";
import { asphaltTexture } from "./AsphaltBackdrop";
import { useDevicePreferences } from "../src/native/preferences";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { useHaptics } from "../src/native/haptics";
import { appearanceChoices, themeChoiceLabel } from "../src/native/themePreference";
import { getPreferredEntryTheme, useEntryTheme } from "../src/theme";
import { devicePrivacyText } from "../../../lib/mobile-copy/device-privacy-copy";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";

export function AsphaltModePicker() {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const { preferences, ready, update } = useDevicePreferences();
  const { width, fontScale } = useWindowDimensions();
  const haptic = useHaptics();
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const full = width < 350 || fontScale > 1.3;
  const heading = nativeText(language, "appearance");
  return <View accessibilityRole="radiogroup" accessibilityLabel={heading} style={{ gap: 10, direction: nativeDirection(language) }}>
    <Text accessibilityRole="header" style={{ ...theme.type.section, color: theme.foreground, marginStart: 4 }}>{heading}</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {appearanceChoices.map(value => {
        const mode = getPreferredEntryTheme(value);
        const label = themeChoiceLabel(value, settingsAlertText(language, "lightTheme"));
        const selected = preferences.theme === value;
        const disabled = !ready || saving;
        return <Pressable key={value} testID={`asphalt-mode-${value}`} accessibilityRole="radio"
          accessibilityLabel={language === "en" ? `${label} theme` : label}
          accessibilityState={{ checked: selected, disabled }} aria-checked={selected}
          disabled={disabled} onPress={() => {
            if (busy.current || selected) return;
            busy.current = true;
            setSaving(true);
            setError(false);
            haptic("tab");
            void update({ theme: value }).catch(() => setError(true)).finally(() => {
              busy.current = false;
              setSaving(false);
            });
          }}
          style={({ pressed }) => ({
            flexGrow: 1, flexBasis: full ? "100%" : "46%", minHeight: 94,
            padding: 7, gap: 6, borderWidth: selected ? 2 : 1,
            borderColor: selected ? theme.accentText : theme.border, borderRadius: 18,
            borderCurve: "continuous", backgroundColor: theme.surface, opacity: pressed ? .76 : 1,
          })}>
          <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
            style={{ height: 53, overflow: "hidden", borderCurve: "continuous", borderRadius: 12, backgroundColor: mode.background }}>
            <Image accessible={false} source={asphaltTexture(mode.bundleMode)} fadeDuration={0} resizeMode="cover"
              style={[StyleSheet.absoluteFillObject,{width:"100%",height:"100%",opacity:Number(mode.bundle["--teximg-op"]??".7")}]} />
            <View style={{marginHorizontal:9,marginTop:8,height:9,borderRadius:5,backgroundColor:mode.chrome.gradient[0],opacity:.94}}/>
            <View style={{flexDirection:"row",gap:5,marginHorizontal:9,marginTop:5}}>
              <View style={{height:19,flex:1,borderRadius:6,backgroundColor:mode.surface,borderWidth:1,borderColor:mode.border}} />
              <View style={{height:19,width:23,borderRadius:6,backgroundColor:mode.button}} />
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 24, paddingHorizontal: 3 }}>
            <Text style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: "600", color: theme.foreground }}>{label}</Text>
            {selected ? <Ionicons accessible={false} name="checkmark-circle" size={18} color={theme.accentText} /> : null}
          </View>
        </Pressable>;
      })}
    </View>
    {error ? <Text accessibilityRole="alert" style={{ color: theme.error }}>{devicePrivacyText(language, "appearanceSaveError")}</Text> : null}
  </View>;
}
