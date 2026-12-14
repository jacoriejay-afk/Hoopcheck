import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import { GlassSurface } from "./GlassSurface";
import { useDevicePreferences } from "../src/native/preferences";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import type { GlassPreference } from "../src/native/glassPreference";

const styles = [
  { id: "system", title: "Automatic", detail: "Standard iOS glass", icon: "contrast-outline" },
  { id: "clear", title: "Clear", detail: "Lighter glass", icon: "water-outline" },
  { id: "tinted", title: "Tinted", detail: "HoopCheck orange", icon: "color-fill-outline" },
  { id: "solid", title: "Solid", detail: "No transparency", icon: "square-outline" },
] as const;

export function GlassAppearancePicker() {
  const theme = useEntryTheme();
  const { preferences, update, ready } = useDevicePreferences();
  const { language } = useNativeLanguage();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 355 || fontScale > 1.25;
  const copy = (label: string) => nativeFeatureText(language, label);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const selected = preferences.glass ?? "system";
  const nativeAvailable = Platform.OS === "ios" && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  const select = async (glass: GlassPreference) => {
    if (saving || !ready || selected === glass) return;
    setSaving(true); setError("");
    try { await update({ glass }); }
    catch { setError(copy("Couldn’t save glass appearance. Try again.")); }
    finally { setSaving(false); }
  };
  return <View testID="glass-appearance-picker" style={{ direction: nativeDirection(language), gap: 10 }}>
    <Text accessibilityRole="header" style={{ ...theme.type.navigationTitle, color: theme.foreground }}>{copy("Liquid Glass")}</Text>
    <Text style={{ ...theme.type.body, color: theme.muted }}>{copy("Choose the finish for navigation across HoopCheck.")}</Text>
    <View style={{ padding: 12, borderRadius: theme.radius.card, backgroundColor: theme.dark ? "#28190F" : "#FFE2CE" }}>
      <GlassSurface navigation translucentContent={Platform.OS === "ios"} style={{ padding: 11, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-around", gap: 8 }}>
        <Ionicons accessible={false} name="home-outline" color={theme.accentText} size={21} />
        <Ionicons accessible={false} name="search-outline" color={theme.foreground} size={21} />
        <Ionicons accessible={false} name="notifications-outline" color={theme.foreground} size={21} />
        <Ionicons accessible={false} name="person-outline" color={theme.foreground} size={21} />
      </GlassSurface>
    </View>
    <View accessibilityRole="radiogroup" accessibilityLabel={copy("Liquid Glass finish")}
      style={{ flexDirection: compact ? "column" : "row", flexWrap: compact ? "nowrap" : "wrap", gap: 8 }}>
      {styles.map(option => <Pressable key={option.id} testID={`appearance-glass-${option.id}`} accessibilityRole="radio"
        accessibilityLabel={copy(option.title)} accessibilityHint={copy(option.detail)}
        accessibilityState={{ checked: selected === option.id, disabled: saving || !ready }}
        disabled={saving || !ready} onPress={() => void select(option.id)}
        style={({ pressed }) => ({ width: compact ? "100%" : "48%", minHeight: 61, padding: 9, gap: 8, flexDirection: "row", alignItems: "center",
          borderWidth: 1, borderColor: selected === option.id ? theme.accentText : theme.border,
          backgroundColor: selected === option.id ? theme.accentSurface : theme.surface, borderRadius: theme.radius.control, opacity: pressed ? .76 : 1 })}>
        <Ionicons accessible={false} name={option.icon} color={theme.accentText} size={20} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: theme.foreground, fontWeight: "800" }}>{copy(option.title)}</Text>
          <Text style={{ color: theme.muted, fontSize: 11, lineHeight: 16 }}>{copy(option.detail)}</Text>
        </View>
        {selected === option.id ? <Ionicons accessible={false} name="checkmark" color={theme.accentText} size={15} /> : null}
      </Pressable>)}
    </View>
    <Text testID={nativeAvailable ? "appearance-native-glass" : "appearance-glass-fallback"} accessibilityLabel={copy(nativeAvailable ? "Native Liquid Glass supported" : "Using a compatible fallback")}
      style={{ ...theme.type.caption, color: theme.muted }}>{copy(nativeAvailable ? "Native Liquid Glass supported" : "Using a compatible fallback")}</Text>
    <Text testID={`appearance-active-${selected}`} accessibilityLiveRegion="polite" style={{ ...theme.type.caption, color: theme.muted }}>{copy("Current finish")}: {copy(styles.find(item => item.id === selected)?.title ?? "Automatic")}</Text>
    <Text style={{ ...theme.type.caption, color: theme.muted }}>{copy("Reduce Transparency always takes priority.")}</Text>
    {error ? <Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text> : null}
  </View>;
}
