import { useMemo, type ReactNode } from "react";
import { PanResponder, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { useHaptics } from "../src/native/haptics";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";

/** Only claim deliberate horizontal gestures away from system back-swipe edges. */
export function SwipePanel<T extends string>({tabs,value,onChange,children,style}:{tabs:readonly T[];value:T;onChange:(next:T)=>void;children:ReactNode;style?:StyleProp<ViewStyle>}) {
 const {width}=useWindowDimensions();
 const {language}=useNativeLanguage();
 const rtl=nativeDirection(language)==="rtl";
 const haptic=useHaptics();
 const responder=useMemo(()=>PanResponder.create({
  onMoveShouldSetPanResponder:(_,g)=>g.numberActiveTouches===1&&g.x0>28&&g.x0<width-28&&Math.abs(g.dx)>24&&Math.abs(g.dx)>Math.abs(g.dy)*1.8,
  onPanResponderRelease:(_,g)=>{
   if(Math.abs(g.dx)<65||Math.abs(g.dx)<Math.abs(g.dy)*1.5)return;
   const delta=(g.dx<0?1:-1)*(rtl?-1:1);
   const index=tabs.indexOf(value),next=tabs[index+delta];
   if(index>=0&&next){haptic("tab");onChange(next);}
  },
  onPanResponderTerminationRequest:()=>true,
 }),[width,rtl,haptic,tabs,value,onChange]);
 return <View {...responder.panHandlers} style={style}>{children}</View>;
}
