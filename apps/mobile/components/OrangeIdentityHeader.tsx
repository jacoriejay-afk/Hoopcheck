import { chromeMaximumWidth, iosChromeGutter } from "../src/native/secondaryChrome";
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
export function OrangeIdentityHeader({ includeTopInset = false, onBack, children, floating = false, onHeight }: {
  includeTopInset?: boolean;
  onBack?: () => void;
  children?: ReactNode;
  /** Only screen-local measured scroll surfaces may opt in. */
  floating?: boolean;
  onHeight?: (height:number) => void;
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
  const measureBrand = (event: LayoutChangeEvent) => {
    // Never rerender the original lockup for sub-point layout jitter, nor round up its available space.
    const measured = Math.floor(event.nativeEvent.layout.width);
    setBrandWidth(previous => previous===measured ? previous : measured);
  };
  // The lockup renders an original 1× shield, an 8 dp gap, and a 3.15× wordmark.
  // Fit against the actual space left by actions instead of the outer window.
  const fittedMarkSize = Math.floor((brandWidth - 8) / 4.15);
  const showWordmark = fittedMarkSize >= 24;
  const markSize = showWordmark ? Math.min(preferredMarkSize, fittedMarkSize) : Math.min(preferredMarkSize, Math.max(24, brandWidth || 24));
  const control = { minWidth: 44, minHeight: 44, alignItems: "center" as const, justifyContent: "center" as const };
  const overlay=floating&&Platform.OS==="ios";
  const iosGutter=Platform.OS==="ios"?iosChromeGutter(insets.left,insets.right):undefined;
  return <View testID="orange-identity-header" pointerEvents={overlay?"box-none":undefined}
    onLayout={overlay&&onHeight?event=>onHeight(event.nativeEvent.layout.height):undefined}
    style={{ backgroundColor: Platform.OS==="ios"?"transparent":theme.background, paddingTop: includeTopInset ? insets.top : 0, paddingLeft: iosGutter ?? Math.max(12, insets.left), paddingRight: iosGutter ?? Math.max(12, insets.right),...(overlay?{position:"absolute",top:0,left:0,right:0,zIndex:2}:null) }}>
    {overlay&&includeTopInset?<View pointerEvents="none" accessible={false} style={{position:"absolute",top:0,left:0,right:0,height:insets.top,backgroundColor:theme.background}}/>:null}
    <GlassSurface navigation branded fixedBackdrop clearChrome edgeTracer={active?"header":false} solid={Platform.OS==="android"} motionKey={pathname} style={{ flexDirection: "row", direction: rtl ? "rtl" : "ltr", alignItems: "center", minHeight: 54, gap: theme.spacing.xs, borderRadius:theme.glass.navigationRadius, paddingHorizontal:theme.spacing.sm, width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center" }}>
      {onBack ? <CourtPress accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Back")} onPress={onBack} style={control}><Ionicons name={rtl?"chevron-forward":"chevron-back"} size={23} color={theme.chrome.ink}/></CourtPress> : null}
      <CourtPress accessibilityRole="button" testID="orange-header-home" accessibilityLabel={nativeNavigationText(language,"Home")} onPress={()=>router.navigate("/dashboard")} style={{minHeight:44,minWidth:44,justifyContent:"center",flex:1}}><View onLayout={measureBrand} style={{width:"100%",overflow:"hidden"}}>
        {showWordmark ? <BrandLockup size={markSize} ink={theme.chrome.ink} animated /> : <BrandMark size={markSize} ink={theme.chrome.ink} animated />}
      </View></CourtPress>
      {children}
      <AlertBell ink={theme.chrome.ink} />
    </GlassSurface>
  </View>;
}
