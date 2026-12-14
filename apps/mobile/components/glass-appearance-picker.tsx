import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import { BrandHeading } from "./BrandHeading";
import { GlassSurface } from "./GlassSurface";
import { useDevicePreferences } from "../src/native/preferences";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { courtChrome } from "../src/native/courtChrome";
import { glassAppearanceCopy } from "../src/native/glassAppearanceCopy";
import type { GlassPreference } from "../src/native/glassPreference";

const styles = [
  { id: "system", title: "Automatic", detail: "Default finish", icon: "contrast-outline" },
  { id: "clear", title: "Clear", detail: "Subtle edge", icon: "water-outline" },
  { id: "tinted", title: "Tinted", detail: "HoopCheck orange edge", icon: "color-fill-outline" },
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
  const labels = glassAppearanceCopy(language, Platform.OS, nativeAvailable);
  const select = async (glass: GlassPreference) => {
    if (saving || !ready || selected === glass) return;
    setSaving(true); setError("");
    try { await update({ glass }); }
    catch { setError(copy("Couldn’t save glass appearance. Try again.")); }
    finally { setSaving(false); }
  };
  return <View testID="glass-appearance-picker" style={{ direction: nativeDirection(language), gap: 10 }}>
    <BrandHeading accessibilityRole="header" size="navigation">{labels.title}</BrandHeading>
    <Text style={{ ...theme.type.body, color: theme.muted }}>{copy("Choose the finish for navigation across HoopCheck.")}</Text>
    <View style={{ padding: 12, borderRadius: theme.radius.card, backgroundColor: theme.elevatedSurface }}>
      <GlassSurface navigation translucentContent branded court style={{ padding: 11, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-around", gap: 8 }}>
        <Ionicons accessible={false} name="home-outline" color={courtChrome.keyline} size={21} />
        <Ionicons accessible={false} name="search-outline" color={courtChrome.ink} size={21} />
        <Ionicons accessible={false} name="notifications-outline" color={courtChrome.ink} size={21} />
        <Ionicons accessible={false} name="person-outline" color={courtChrome.ink} size={21} />
      </GlassSurface>
    </View>
    <View accessibilityRole="radiogroup" accessibilityLabel={labels.title}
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
    <Text testID={nativeAvailable ? "appearance-native-glass" : "appearance-glass-fallback"} accessibilityLabel={labels.capability}
      style={{ ...theme.type.caption, color: theme.muted }}>{labels.capability}</Text>
    <Text testID={`appearance-active-${selected}`} accessibilityLiveRegion="polite" style={{ ...theme.type.caption, color: theme.muted }}>{copy("Current finish")}: {copy(styles.find(item => item.id === selected)?.title ?? "Automatic")}</Text>
    {Platform.OS === "ios" ? <Text style={{ ...theme.type.caption, color: theme.muted }}>{copy("Reduce Transparency always takes priority.")}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text> : null}
  </View>;
}
