import { Platform, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useEntryTheme } from "../src/theme";
import { Volume01EntryMark } from "./Volume01EntryMark";

// Literal local references keep the owner-approved artwork in the build.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const brightMark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const darkInkMark = require("../assets/hoopcheck-mark-light.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const openingWordmark = require("../assets/launch-wordmark.png");
const wordmarkReveal = FadeInDown.duration(motion.entryTransition).withInitialValues({opacity:.35,transform:[{translateY:4}]});
const wordmarkPosition = {position:"absolute",top:"50%",marginTop:68,alignItems:"center",gap:6} as const;

function StartupWordmark({ink}:{ink:string}) {
  return <Image testID="startup-hoopcheck-wordmark" accessible={false} alt="" source={openingWordmark} contentFit="contain" transition={0} tintColor={ink} style={{width:180,height:46}} />;
}

/** Home geometry only. Never hydrates a name, a private cache, or any gates. */
export function StartupHomeSkeleton({ decorative = false, branded = false }: { decorative?: boolean; branded?: boolean }) {
  const theme = useEntryTheme();
  const insets = useSafeAreaInsets();
  const reduced = useMotionSetting();
  if (branded) return <View testID="startup-static-curtain" pointerEvents="none"
    accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.background, alignItems: "center", justifyContent: "center" }]}>
    <StatusBar style={theme.dark ? "light" : "dark"} />
    <Image accessible={false} alt="" source={theme.dark ? brightMark : darkInkMark} contentFit="contain" transition={0}
      style={{width: 120, height: 120}} />
    {/* The native wordmark can settle without a delay; web and the first frame
        keep an ordinary view, avoiding browser layout animation in auth covers. */}
    <View pointerEvents="none" style={wordmarkPosition}>
      {Platform.OS === "ios" && !reduced && !decorative ? <Animated.View entering={wordmarkReveal}>
        <StartupWordmark ink={theme.foreground}/>
      </Animated.View> : <StartupWordmark ink={theme.foreground}/>}
      <Volume01EntryMark ink={theme.accentText} accent={theme.accent} centered />
    </View>
  </View>;
  const surface = theme.surface;
  const line = theme.border;
  return <View testID="startup-home-skeleton" style={[StyleSheet.absoluteFillObject, {
    backgroundColor: theme.background, paddingTop: insets.top + 4,
    paddingLeft: Math.max(insets.left, 12), paddingRight: Math.max(insets.right, 12),
    paddingBottom: insets.bottom + 12, gap: 14, overflow: "hidden",
  }]} pointerEvents="none" accessible={!decorative} accessibilityRole="progressbar"
    accessibilityState={{busy: true}} accessibilityLabel={decorative ? undefined : "Loading HoopCheck, Volume 01 Tip-Off"}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? "no-hide-descendants" : "yes"}>
    <StatusBar style={theme.dark ? "light" : "dark"} />
    <View style={{minHeight: 56, borderRadius: 28, paddingHorizontal: 14, flexDirection: "row",
      alignItems: "center", gap: 8, backgroundColor: surface}}>
      <View style={{flex: 1}}><View style={{width: "76%", maxWidth: 150, height: 16, borderRadius: 6, backgroundColor: line}} /></View>
      {[0, 1, 2].map(slot => <View key={slot} style={{width: 28, height: 28, borderRadius: 14, backgroundColor: line}} />)}
    </View>
    <View style={{marginHorizontal: 6, minHeight: 102, borderRadius: 16, backgroundColor: surface,
      padding: 16, gap: 10, justifyContent: "center"}}>
      <Volume01EntryMark ink={theme.accentText} accent={theme.accent} />
      <View style={{height: 25, width: "57%", borderRadius: 8, backgroundColor: line}} />
    </View>
    <View style={{flexDirection: "row", gap: 8, marginHorizontal: 6}}>
      {[0, 1].map(slot => <View key={slot} style={{flex: 1, minHeight: 54, borderRadius: 16, backgroundColor: surface}} />)}
    </View>
    <View style={{marginHorizontal: 6, minHeight: 94, borderRadius: 16, backgroundColor: surface}} />
  </View>;
}
