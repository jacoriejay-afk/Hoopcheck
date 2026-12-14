import {useLayoutEffect,type ReactNode} from "react";
import Animated,{cancelAnimation,useAnimatedStyle,useSharedValue,withTiming} from "react-native-reanimated";
import {useMotionSetting} from "../src/motion/Provider";
import {motion} from "../src/motion/config";

/** Cosmetic translation only: never changes measurements, visibility,
 * playback eligibility or React state on animation frames. */
export function FeedEntryMotion({scope,rowId,ready,claim,children}:{
 scope:string;rowId:string;ready:boolean;claim:(scope:string,id:string)=>boolean;children:ReactNode;
}){
 const reduced=useMotionSetting();
 const translateY=useSharedValue(0);
 useLayoutEffect(()=>{
  cancelAnimation(translateY);
  translateY.set(0);
  if(ready&&!reduced&&claim(scope,rowId)){
   translateY.set(4);
   translateY.set(withTiming(0,{...motion.timing,duration:motion.menuReveal}));
  }
  // A recycled row immediately restores the neutral presentation.
  return ()=>{cancelAnimation(translateY);translateY.set(0);};
 },[scope,rowId,ready,claim,reduced,translateY]);
 const style=useAnimatedStyle(()=>({transform:[{translateY:translateY.get()}]}));
 return <Animated.View style={style}>{children}</Animated.View>;
}
