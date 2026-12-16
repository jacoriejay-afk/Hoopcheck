import { Pressable, type PressableProps } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import { useHaptics } from "../src/native/haptics";
import { motion } from "../src/motion/config";
import { useMotionSetting } from "../src/motion/Provider";

/** Visible press feedback without shrinking the touch target or moving neighboring controls. */
export function CourtPress({children, onPress, ...props}: Omit<PressableProps,"children"> & {children: React.ReactNode}) {
  const reduced=useMotionSetting();
  const haptic=useHaptics();
  return <Pressable {...props} onPress={onPress ? event=>{haptic("tab");onPress(event);} : undefined}>
    {({pressed})=><Animated.View pointerEvents="none" style={{
      alignItems:"center",justifyContent:"center",opacity:pressed?.72:1,
      ...(!reduced ? {transform:[{scale:pressed?motion.tabIconPress:1}],transitionProperty:"transform",transitionDuration:motion.pressFeedback,transitionTimingFunction:cubicBezier(.23,1,.32,1)} as const : {}),
    }}>{children}</Animated.View>}
  </Pressable>;
}
