import { useMotionSetting } from "../src/motion/Provider";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, BackHandler, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheetBackdrop, BottomSheetModal, BottomSheetScrollView, type BottomSheetBackdropProps } from "@gorhom/bottom-sheet";
import { BlurView } from "expo-blur";
import { ReduceMotion } from "react-native-reanimated";
import { useEntryTheme } from "../src/theme";
import { observeReducedTransparency } from "../src/native/reducedTransparency";
import { motion } from "../src/motion/config";

const VERTICAL_INTENT = [-8, 8] as const;
const HORIZONTAL_FAILURE = [-18, 18] as const;

export function Sheet({ open, onClose, title, children, dismissible = true, closeLabel = "Close" }: { closeLabel?: string; dismissible?: boolean; open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<BottomSheetModal>(null);
  const current = useRef({ open, dismissible, onClose });
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const insets = useSafeAreaInsets();
  const [reduceTransparency, setReduceTransparency] = useState(true);
  const canDrag = dismissible && !reduced;

  useLayoutEffect(() => { current.current = { open, dismissible, onClose }; }, [open, dismissible, onClose]);
  useEffect(() => {
    if (!open) { setReduceTransparency(true); return; }
    if (Platform.OS !== "ios") return;
    return observeReducedTransparency(
      () => AccessibilityInfo.isReduceTransparencyEnabled(),
      listener => AccessibilityInfo.addEventListener("reduceTransparencyChanged", listener),
      setReduceTransparency,
    );
  }, [open]);
  const glassBackdrop = open && Platform.OS === "ios" && !reduceTransparency && theme.glass.material !== "solid";

  const requestClose = useCallback(() => {
    if (current.current.open && current.current.dismissible) ref.current?.dismiss();
  }, []);
  const handleDismiss = useCallback(() => {
    const latest = current.current;
    if (!latest.open) return; // The owner already closed it.
    if (!latest.dismissible) {
      // If an operation became busy while a dismiss spring was already in flight,
      // restore the sheet and keep the operation's controls in front of the user.
      ref.current?.present();
      return;
    }
    latest.onClose();
  }, []);
  useEffect(() => { if (open) ref.current?.present(); else ref.current?.dismiss(); }, [open]);
  useEffect(() => {
    if (!open || Platform.OS !== "android") return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      requestClose();
      return true; // Never pop the underlying screen while its sheet is presented.
    });
    return () => listener.remove();
  }, [open, requestClose]);

  const backdrop = useCallback((props: BottomSheetBackdropProps) => <>
    {glassBackdrop ? <BlurView accessible={false} pointerEvents="none" tint={theme.dark ? "dark" : "light"} intensity={theme.glass.backdropIntensity} style={props.style} /> : null}
    <BottomSheetBackdrop {...props} accessible={false} appearsOnIndex={0} disappearsOnIndex={-1}
      pressBehavior={dismissible ? "close" : "none"} />
  </>, [dismissible, glassBackdrop, theme.dark, theme.glass.backdropIntensity]);

  return <BottomSheetModal ref={ref} onDismiss={handleDismiss} enableDynamicSizing keyboardBehavior="interactive" keyboardBlurBehavior="restore"
    enablePanDownToClose={canDrag} enableHandlePanningGesture={canDrag} enableContentPanningGesture={false}
    activeOffsetY={[...VERTICAL_INTENT]} failOffsetX={[...HORIZONTAL_FAILURE]}
    overrideReduceMotion={reduced ? ReduceMotion.Always : ReduceMotion.System} animateOnMount={!reduced} animationConfigs={motion.spring}
    accessible={false} backgroundStyle={{ backgroundColor: theme.surface, borderRadius: theme.radius.hero }}
    handleStyle={{ minHeight: 44, justifyContent: "center" }}
    handleIndicatorStyle={{ backgroundColor: canDrag ? theme.muted : "transparent" }}
    backdropComponent={backdrop}>
    <BottomSheetScrollView keyboardShouldPersistTaps="handled">
      <View accessibilityViewIsModal onAccessibilityEscape={requestClose}
        style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.sm, paddingBottom: Math.max(insets.bottom, theme.spacing.xxl) + theme.spacing.sm, gap: theme.spacing.lg }}>
        <Text accessibilityRole="header" style={{ ...theme.type.sheetTitle, color: theme.foreground, fontFamily:"HoopCheckDisplay", fontWeight:"400" }}>{title}</Text>
        {children}
        <Pressable accessibilityRole="button" disabled={!dismissible} accessibilityState={{ disabled: !dismissible }} onPress={requestClose} style={({pressed})=>({ minHeight: theme.touch.prominent, justifyContent:"center", alignItems:"center", borderRadius:theme.radius.control, borderWidth:1, borderColor:theme.border, opacity: !dismissible ? .5 : pressed ? .75 : 1 })}><Text style={{ color: theme.accentText, fontWeight:"700" }}>{closeLabel}</Text></Pressable>
      </View>
    </BottomSheetScrollView>
  </BottomSheetModal>;
}
