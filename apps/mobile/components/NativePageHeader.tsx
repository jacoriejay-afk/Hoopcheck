import { memo, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { BrandHeading } from "./BrandHeading";
import { BrandLogo } from "./BrandLogo";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { nativeDirection } from "../src/native/languageCopy";
import { useEntryTheme } from "../src/theme";
import { GlassSurface } from "./GlassSurface";

/** A single compact, accessible navigation strip. No previous-page label. */
export const NativePageHeader = memo(function NativePageHeader({ title, onBack, branded = false, onArena = false, trailing }: { title: string; onBack?: () => void; branded?: boolean; onArena?: boolean; trailing?: ReactNode }) {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const localizedTitle=nativeNavigationText(language,title);
  const rtl=nativeDirection(language)==="rtl";
  const insets = useSafeAreaInsets();
  const navigation = theme.courtside.navigation;
  return <View testID="native-page-header" style={{ paddingTop: insets.top + theme.spacing.xs, paddingBottom: onArena ? 0 : theme.spacing.xs,
    paddingLeft: Math.max(theme.spacing.sm, insets.left), paddingRight: Math.max(theme.spacing.sm, insets.right), backgroundColor: onArena ? "#09090B" : theme.background }}>
    <GlassSurface navigation branded={!onArena} darkChrome={onArena} style={{ minHeight: theme.touch.prominent, borderRadius: branded ? 0 : navigation.radius, ...(branded || onArena ? { borderWidth: 0 } : {}), ...(onArena ? { borderRadius: 0 } : {}),
      flexDirection: "row", direction:rtl?"rtl":"ltr", alignItems: "center", paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs, gap: theme.spacing.xs }}>
      {onBack ? <View style={{ width: navigation.touchTarget }}> <Pressable accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Back")}
        onPress={onBack} style={({ pressed }) => ({ width: navigation.touchTarget, height: navigation.touchTarget, alignItems: "center", justifyContent: "center", opacity: pressed ? .65 : 1 })}>
        <Ionicons name={rtl?"chevron-forward":"chevron-back"} size={navigation.iconSize} color={onArena ? "#FFF" : theme.accentText} />
      </Pressable></View> : null}
      {branded ? <View accessibilityRole="header" accessibilityLabel={localizedTitle} style={{ flex: 1, minWidth: 0 }}><BrandLogo markFirst fit /></View> : <BrandHeading size="navigation" tone={onArena ? "#FFF" : theme.foreground} accessibilityRole="header" accessibilityLabel={localizedTitle}
        style={{ flex: 1, minWidth: 0, textAlign: onArena ? "center" : onBack ? (rtl?"right":"left") : "center" }}>{localizedTitle}</BrandHeading>}
      {trailing}
      {onArena && onBack ? <View style={{ width: navigation.touchTarget }} /> : null}
    </GlassSurface>
  </View>;
});
