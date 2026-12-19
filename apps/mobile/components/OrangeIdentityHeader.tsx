import { chromeMaximumWidth } from "../src/native/secondaryChrome";
import { AlertBell } from "./AlertBell";
import { GlassSurface } from "./GlassSurface";
import { CourtPress } from "./CourtPress";
import { useEntryTheme } from "../src/theme";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useState, type ReactNode } from "react";
import { Platform, View, type LayoutChangeEvent, useWindowDimensions } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { BrandLockup, BrandMark } from "./BrandLockup";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { nativeDirection } from "../src/native/languageCopy";

export const orangeIdentity = { header: "#F54B0B", lightBackground: "#FCF6EF", headerInk: "#FFFFFF", subnav: "#AD3106", controlBackground: "#862408" } as const;

/** Shared top chrome for the signed-in social destinations. */
export function OrangeIdentityHeader({ includeTopInset = false, onBack, children }: {
  includeTopInset?: boolean;
  onBack?: () => void;
  children?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const active = useActiveScreen();
  const theme = useEntryTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { language } = useNativeLanguage();
  const rtl = nativeDirection(language) === "rtl";
  const preferredMarkSize = width < 360 ? 34 : 43;
  const [brandWidth, setBrandWidth] = useState(0);
  const measureBrand = (event: LayoutChangeEvent) => setBrandWidth(event.nativeEvent.layout.width);
  // The lockup renders an original 1× shield, an 8 dp gap, and a 3.15× wordmark.
  // Fit against the actual space left by actions instead of the outer window.
  const fittedMarkSize = Math.floor((brandWidth - 8) / 4.15);
  const showWordmark = fittedMarkSize >= 24;
  const markSize = showWordmark ? Math.min(preferredMarkSize, fittedMarkSize) : Math.min(preferredMarkSize, Math.max(24, brandWidth || 24));
  const control = { minWidth: 44, minHeight: 44, alignItems: "center" as const, justifyContent: "center" as const };
  return <View testID="orange-identity-header" style={{ backgroundColor: theme.background, paddingTop: includeTopInset ? insets.top : 0, paddingLeft: Math.max(12, insets.left), paddingRight: Math.max(12, insets.right) }}>
    <GlassSurface navigation branded fixedBackdrop clearChrome edgeTracer={active?"header":false} solid={Platform.OS==="android"} motionKey={pathname} style={{ flexDirection: "row", direction: rtl ? "rtl" : "ltr", alignItems: "center", minHeight: 54, gap: 4, borderRadius:28, paddingHorizontal:8, width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center" }}>
      {onBack ? <CourtPress accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Back")} onPress={onBack} style={control}><Ionicons name={rtl?"chevron-forward":"chevron-back"} size={23} color={theme.chrome.ink}/></CourtPress> : null}
      <CourtPress accessibilityRole="button" testID="orange-header-home" accessibilityLabel={nativeNavigationText(language,"Home")} onPress={()=>router.navigate("/dashboard")} style={{minHeight:44,minWidth:44,justifyContent:"center",flex:1}}><View onLayout={measureBrand} style={{width:"100%",overflow:"hidden"}}>
        {showWordmark ? <BrandLockup size={markSize} ink={theme.chrome.ink} animated /> : <BrandMark size={markSize} ink={theme.chrome.ink} animated />}
      </View></CourtPress>
      {children}
      <AlertBell ink={theme.chrome.ink} />
    </GlassSurface>
  </View>;
}
