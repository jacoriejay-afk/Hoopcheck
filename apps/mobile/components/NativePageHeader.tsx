import { memo, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { chromeMaximumWidth } from "../src/native/secondaryChrome";
import { courtChrome } from "../src/native/courtChrome";
import { BrandHeading } from "./BrandHeading";
import { BrandLogo } from "./BrandLogo";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { useEntryTheme } from "../src/theme";
import { GlassSurface } from "./GlassSurface";

/** A single compact, accessible navigation strip. No previous-page label. */
export const NativePageHeader = memo(function NativePageHeader({ title, onBack, branded = false, onArena = false, trailing }: { title: string; onBack?: () => void; branded?: boolean; onArena?: boolean; trailing?: ReactNode }) {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const localizedTitle=title==="Appearance"?nativeText(language,"appearance"):
    title==="Help & Support"?settingsAlertText(language,"support"):nativeFeatureText(language,title);
  const rtl=nativeDirection(language)==="rtl";
  const insets = useSafeAreaInsets();
  const navigation = theme.courtside.navigation;
  return <View testID="native-page-header" style={{ paddingTop: insets.top + theme.spacing.xs, paddingBottom: onArena ? 0 : theme.spacing.xs,
    paddingLeft: Math.max(theme.spacing.sm, insets.left), paddingRight: Math.max(theme.spacing.sm, insets.right), backgroundColor: onArena ? "#09090B" : theme.background }}>
    <GlassSurface navigation branded={!onArena} fixedBackdrop={!onArena} court={!onArena} darkChrome={onArena} style={{ minHeight: theme.touch.prominent, ...(onArena ? {borderRadius:0,borderWidth:0} : {width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center"}),
      flexDirection: "row", direction:rtl?"rtl":"ltr", alignItems: "center", paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs, gap: theme.spacing.xs }}>
      {onBack ? <View style={{ width: navigation.touchTarget,flexShrink:0 }}> <Pressable accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Back")}
        onPress={onBack} style={({ pressed }) => ({ width: navigation.touchTarget, height: navigation.touchTarget, alignItems: "center", justifyContent: "center", opacity: pressed ? .65 : 1 })}>
        <Ionicons accessible={false} name={rtl?"chevron-forward":"chevron-back"} size={navigation.iconSize} color={courtChrome.ink} />
      </Pressable></View> : null}
      {branded ? <View accessibilityRole="header" accessibilityLabel={localizedTitle} style={{ flex: 1, minWidth: 0 }}><BrandLogo markFirst fit bright /></View> : <BrandHeading size="navigation" tone={courtChrome.ink} accessibilityRole="header" accessibilityLabel={localizedTitle} textBreakStrategy="balanced" lineBreakStrategyIOS="standard"
        style={{ flex: 1, minWidth: 0, writingDirection: rtl ? "rtl" : "ltr", textAlign: onArena ? "center" : onBack ? (rtl?"right":"left") : "center" }}>{localizedTitle}</BrandHeading>}
      {trailing ? <View style={{ flexShrink: 1, maxWidth: "40%", minWidth: 0 }}>{trailing}</View> : null}
      {onArena && onBack && !trailing ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: navigation.touchTarget, flexShrink: 0 }} /> : null}
    </GlassSurface>
  </View>;
});
