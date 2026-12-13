import { useMotionSetting } from "../src/motion/Provider";
import { useEffect, useRef, type ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheetBackdrop, BottomSheetModal, BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { BlurView } from "expo-blur";
import { ReduceMotion } from "react-native-reanimated";
import { useEntryTheme } from "../src/theme";
import { motion } from "../src/motion/config";

export function Sheet({ open, onClose, title, children, dismissible = true }: { dismissible?: boolean; open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<BottomSheetModal>(null);
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const insets = useSafeAreaInsets();
  useEffect(() => { if (open) ref.current?.present(); else ref.current?.dismiss(); }, [open]);
  return <BottomSheetModal ref={ref} onDismiss={onClose} enablePanDownToClose={dismissible} enableDynamicSizing keyboardBehavior="interactive" keyboardBlurBehavior="restore"
    overrideReduceMotion={reduced ? ReduceMotion.Always : ReduceMotion.System} animateOnMount={!reduced} animationConfigs={motion.spring}
    backgroundStyle={{ backgroundColor: theme.surface, borderRadius: theme.radius.hero }} handleIndicatorStyle={{ backgroundColor: theme.muted }}
    backdropComponent={props => <><BlurView pointerEvents="none" tint={theme.dark ? "dark" : "light"} intensity={theme.glass.backdropIntensity} style={props.style} /><BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior={dismissible ? "close" : "none"} /></>}>
    <BottomSheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: theme.spacing.xl, paddingBottom: Math.max(insets.bottom, theme.spacing.xxl) + theme.spacing.sm, gap: theme.spacing.lg }}>
      <Text accessibilityRole="header" style={{ ...theme.type.sheetTitle, color: theme.foreground, fontFamily:"HoopCheckDisplay", fontWeight:"400" }}>{title}</Text>
      {children}
      <Pressable accessibilityRole="button" disabled={!dismissible} accessibilityState={{ disabled: !dismissible }} onPress={() => ref.current?.dismiss()} style={({pressed})=>({ minHeight: theme.touch.prominent, justifyContent:"center", alignItems:"center", borderRadius:theme.radius.control, borderWidth:1, borderColor:theme.border, opacity: !dismissible ? .5 : pressed ? .75 : 1 })}><Text style={{ color: theme.accentText, fontWeight:"700" }}>Close</Text></Pressable>
    </BottomSheetScrollView>
  </BottomSheetModal>;
}
