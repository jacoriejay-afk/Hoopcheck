import { useEffect, useRef } from "react";
import { Pressable, type PressableProps } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useHaptics } from "../src/native/haptics";
import { motion } from "../src/motion/config";
import { useMotionSetting } from "../src/motion/Provider";

/** Visible press feedback without shrinking the touch target or moving neighboring controls.
 *  Feedback is driven by shared values set in onPressIn/onPressOut, so it starts
 *  on the UI thread at finger-down rather than after a press-state re-render. */
export function CourtPress({children, onPress, onPressIn, onPressOut, disabled, selectionHaptic=true, ...props}: Omit<PressableProps,"children"> & {children: React.ReactNode;selectionHaptic?:boolean}) {
  const reduced=useMotionSetting();
  const haptic=useHaptics();
  const pressScale=useSharedValue(1);
  const pressOpacity=useSharedValue(1);
  const pressed=useRef(false);
  useEffect(()=>{
    if(disabled) pressed.current=false;
    if(disabled || reduced){
      cancelAnimation(pressScale);
      cancelAnimation(pressOpacity);
      pressScale.set(1);
      pressOpacity.set(pressed.current ? .72 : 1);
    }
    return ()=>{cancelAnimation(pressScale);cancelAnimation(pressOpacity);};
  },[reduced,disabled,pressScale,pressOpacity]);
  const animated=useAnimatedStyle(()=>({opacity:pressOpacity.get(),transform:[{scale:pressScale.get()}]}));
  return <Pressable {...props} disabled={disabled}
    onPressIn={event=>{
      if(!disabled){
        pressed.current=true;
        // Keep visible feedback without interpolating either property under Reduce Motion.
        pressOpacity.set(reduced ? .72 : withTiming(.72,{duration:motion.pressFeedback,easing:motion.easeOut}));
        if(!reduced)pressScale.set(withTiming(motion.tabIconPress,{duration:motion.pressFeedback,easing:motion.easeOut}));
      }
      onPressIn?.(event);
    }}
    onPressOut={event=>{
      pressed.current=false;
      if(!reduced && !disabled){pressScale.set(withSpring(1,motion.spring));pressOpacity.set(withSpring(1,motion.spring));}
      else{pressScale.set(1);pressOpacity.set(1);}
      onPressOut?.(event);
    }}
    onPress={onPress ? event=>{if(disabled)return;if(selectionHaptic)haptic("tab");onPress(event);} : undefined}>
    <Animated.View pointerEvents="none" style={[{alignItems:"center",justifyContent:"center"},animated]}>{children}</Animated.View>
  </Pressable>;
}
