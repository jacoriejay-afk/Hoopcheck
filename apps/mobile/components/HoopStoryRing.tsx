import {useEffect,type ReactNode} from "react";
import {View} from "react-native";
import Animated,{cancelAnimation,Easing,useAnimatedStyle,useSharedValue,withRepeat,withTiming} from "react-native-reanimated";
import {useMotionSetting} from "../src/motion/Provider";
import {useEntryTheme} from "../src/theme";
/** Presentation only: orbit means a currently visible story, never viewer/read status. */
export function HoopStoryRing({children,selected,animate}:{children:ReactNode;selected:boolean;animate:boolean}){
 const t=useEntryTheme(),reduced=useMotionSetting();
 const rotation=useSharedValue(0);
 useEffect(()=>{
  cancelAnimation(rotation);
  rotation.set(0);
  if(animate&&!selected&&!reduced)rotation.set(withRepeat(withTiming(360,{duration:2600,easing:Easing.linear}),-1,false));
  return ()=>cancelAnimation(rotation);
 },[animate,selected,reduced,rotation]);
 const spin=useAnimatedStyle(()=>({transform:[{rotateZ:rotation.get()+"deg"}]}));
 return <View style={{width:62,height:62,borderRadius:31,padding:4,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:selected?t.foreground:t.border}}>
  <Animated.View pointerEvents="none" accessible={false} style={[{position:"absolute",top:0,left:0,right:0,bottom:0,borderRadius:31,borderWidth:3,borderColor:selected?t.foreground:t.accent,borderTopColor:selected?t.foreground:t.border,borderRightColor:selected?t.foreground:t.border},spin]}/>
  {children}
 </View>;
}
