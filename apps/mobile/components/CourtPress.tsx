import { useEffect } from "react";
import { Pressable, type PressableProps } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useHaptics } from "../src/native/haptics";
import { motion } from "../src/motion/config";
import { useMotionSetting } from "../src/motion/Provider";

/** Visible press feedback without shrinking the touch target or moving neighboring controls.
 *  Feedback is driven by shared values set in onPressIn/onPressOut, so it starts
 *  on the UI thread at finger-down rather than after a press-state re-render. */
export function CourtPress({children, onPress, onPressIn, onPressOut, disabled, ...props}: Omit<PressableProps,"children"> & {children: React.ReactNode}) {
  const reduced=useMotionSetting();
  const haptic=useHaptics();
  const pressScale=useSharedValue(1);
  const pressOpacity=useSharedValue(1);
  useEffect(()=>{
    if(disabled){cancelAnimation(pressScale);cancelAnimation(pressOpacity);pressScale.set(1);pressOpacity.set(1);}
    if(reduced){cancelAnimation(pressScale);pressScale.set(1);}
    return ()=>{cancelAnimation(pressScale);cancelAnimation(pressOpacity);};
  },[reduced,disabled,pressScale,pressOpacity]);
  const animated=useAnimatedStyle(()=>({opacity:pressOpacity.get(),transform:[{scale:pressScale.get()}]}));
  return <Pressable {...props} disabled={disabled}
    onPressIn={event=>{
      if(!disabled){
        // The opacity dip is a state change, not motion: it applies even when
        // reduced motion is on, exactly as the previous implementation did.
        pressOpacity.set(withTiming(.72,{duration:motion.pressFeedback,easing:motion.easeOut}));
        if(!reduced)pressScale.set(withTiming(motion.tabIconPress,{duration:motion.pressFeedback,easing:motion.easeOut}));
      }
      onPressIn?.(event);
    }}
    onPressOut={event=>{
      if(!reduced){pressScale.set(withSpring(1,motion.spring));pressOpacity.set(withSpring(1,motion.spring));}
      else{pressScale.set(1);pressOpacity.set(withTiming(1,{duration:motion.pressFeedback,easing:motion.easeOut}));}
      onPressOut?.(event);
    }}
    onPress={onPress ? event=>{haptic("tab");onPress(event);} : undefined}>
    <Animated.View pointerEvents="none" style={[{alignItems:"center",justifyContent:"center"},animated]}>{children}</Animated.View>
  </Pressable>;
}
