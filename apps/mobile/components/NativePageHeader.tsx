import { memo, type ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { chromeMaximumWidth, iosChromeGutter } from "../src/native/secondaryChrome";
import { BrandHeading } from "./BrandHeading";
import { BrandLogo } from "./BrandLogo";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { settingsAlertText } from "../../../lib/mobile-copy/settings-alert-copy";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { useEntryTheme } from "../src/theme";
import { GlassSurface } from "./GlassSurface";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useHaptics } from "../src/native/haptics";

/** A single compact, accessible navigation strip. No previous-page label. */
export const NativePageHeader = memo(function NativePageHeader({ title, onBack, branded = false, trailing, overlay = false }: { title: string; onBack?: () => void; branded?: boolean; trailing?: ReactNode; overlay?: boolean }) {
  const theme = useEntryTheme();
  const active = useActiveScreen();
  const haptic = useHaptics();
  const {language}=useNativeLanguage();
  const localizedTitle=title==="Appearance"?nativeText(language,"appearance"):
    title==="Help & Support"?settingsAlertText(language,"support"):nativeFeatureText(language,title);
  const rtl=nativeDirection(language)==="rtl";
  const insets = useSafeAreaInsets();
  const navigation = theme.courtside.navigation;
  const ink = theme.chrome.ink;
  const iosGutter = Platform.OS==="ios" ? iosChromeGutter(insets.left,insets.right) : undefined;
  return <View testID="native-page-header" pointerEvents={overlay ? "box-none" : undefined} style={{ paddingTop: insets.top + theme.spacing.xs, paddingBottom: theme.spacing.xs,
    paddingLeft: iosGutter ?? Math.max(theme.spacing.sm, insets.left), paddingRight: iosGutter ?? Math.max(theme.spacing.sm, insets.right), backgroundColor: overlay || Platform.OS==="ios" ? "transparent" : theme.background }}>
    {overlay ? <View pointerEvents="none" accessible={false} style={{position:"absolute",top:0,left:0,right:0,height:insets.top,backgroundColor: theme.background}}/> : null}
    <View testID="native-page-header-backdrop" style={{width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center",borderRadius:theme.glass.navigationRadius,backgroundColor:Platform.OS==="ios"?"transparent":theme.background}}>
    <GlassSurface navigation branded fixedBackdrop clearChrome edgeTracer={active?"header":false} solid={Platform.OS==="android"} style={{ minHeight: theme.touch.prominent, width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center",...(Platform.OS==="android"?{borderWidth:0,borderRadius:0}:{borderRadius:theme.glass.navigationRadius}),
      flexDirection: "row", direction:rtl?"rtl":"ltr", alignItems: "center", paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs, gap: theme.spacing.xs }}>
      {onBack ? <View style={{ width: navigation.touchTarget,flexShrink:0 }}> <Pressable accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Back")}
        onPress={()=>{haptic("tab");onBack();}} style={({ pressed }) => ({ width: navigation.touchTarget, height: navigation.touchTarget, alignItems: "center", justifyContent: "center", opacity: pressed ? .65 : 1 })}>
        <Ionicons accessible={false} name={rtl?"chevron-forward":"chevron-back"} size={navigation.iconSize} color={ink} />
      </Pressable></View> : null}
      {branded ? <View accessibilityRole="header" accessibilityLabel={localizedTitle} style={{ flex: 1, minWidth: 0 }}><BrandLogo markFirst fit chrome /></View> : <BrandHeading size="navigation" tone={ink} accessibilityRole="header" accessibilityLabel={localizedTitle} textBreakStrategy="balanced" lineBreakStrategyIOS="standard"
        style={{ flex: 1, minWidth: 0, writingDirection: rtl ? "rtl" : "ltr", textAlign: onBack ? (rtl?"right":"left") : "center" }}>{localizedTitle}</BrandHeading>}
      {trailing ? <View style={{ flexShrink: 1, maxWidth: "40%", minWidth: 0 }}>{trailing}</View> : null}
    </GlassSurface>
    </View>
  </View>;
});
