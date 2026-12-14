import { GlassSurface } from "./GlassSurface";
import { CourtPress } from "./CourtPress";
import { useEntryTheme } from "../src/theme";
import type { ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { BrandLockup } from "./BrandLockup";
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
  const theme = useEntryTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { language } = useNativeLanguage();
  const rtl = nativeDirection(language) === "rtl";
  const markSize = width < 360 ? 29 : 36;
  const control = { minWidth: 44, minHeight: 44, alignItems: "center" as const, justifyContent: "center" as const };
  return <View testID="orange-identity-header" style={{ backgroundColor: theme.dark?theme.background:orangeIdentity.lightBackground, paddingTop: includeTopInset ? insets.top : 0, paddingLeft: Math.max(12, insets.left), paddingRight: Math.max(12, insets.right) }}>
    <GlassSurface navigation branded court style={{ flexDirection: "row", direction: rtl ? "rtl" : "ltr", alignItems: "center", minHeight: 62, gap: 4, borderRadius:28, paddingHorizontal:8, width:"100%",maxWidth:638,alignSelf:"center" }}>
      {onBack ? <CourtPress accessibilityRole="button" accessibilityLabel={nativeNavigationText(language,"Back")} onPress={onBack} style={control}><Ionicons name={rtl?"chevron-forward":"chevron-back"} size={23} color="#FFFFFF"/></CourtPress> : null}
      <CourtPress accessibilityRole="button" testID="orange-header-home" accessibilityLabel={nativeNavigationText(language,"Home")} onPress={()=>router.navigate("/dashboard")} style={{minHeight:44,justifyContent:"center",flexShrink:1}}><BrandLockup size={markSize} ink="#FFFFFF" monochrome /></CourtPress>
      <View style={{flex:1}}/>
      {children}
      <CourtPress accessibilityRole="button" testID="orange-header-alerts" accessibilityLabel={nativeNavigationText(language,"Alerts")} onPress={()=>router.navigate({pathname:"/notifications",params:{tab:"activity"}})} style={control}><Ionicons name="notifications-outline" size={24} color="#FFFFFF"/></CourtPress>
    </GlassSurface>
  </View>;
}
