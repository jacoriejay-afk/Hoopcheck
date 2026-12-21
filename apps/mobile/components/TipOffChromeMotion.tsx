import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, Platform, StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { tipOffOrange } from "../src/native/tipOffPalette";
import { tipOffEdgeSample, tipOffTracerWidth, tipOffSweepMs, type TipOffEdge } from "../src/motion/tipOffEdge";

type ChromeRadius = NonNullable<ViewStyle["borderRadius"]>;
type ChromeClock = {phase: SharedValue<number>; setSubscriber: () => () => void};
const Clock = createContext<ChromeClock | null>(null);

export function TipOffChromeClock({children}: {children: ReactNode}) {
  return Platform.OS==="ios" ? <IOSChromeClock>{children}</IOSChromeClock> : children;
}

function IOSChromeClock({children}: {children: ReactNode}) {
  const reduced=useMotionSetting();
  const [foreground,setForeground]=useState(()=>AppState.currentState!=="background"&&AppState.currentState!=="inactive");
  const [active,setActive]=useState(0);
  const phase=useSharedValue(0);
  const setSubscriber=useCallback(()=>{
    setActive(count=>count+1);
    return ()=>setActive(count=>Math.max(0,count-1));
  },[]);
  const value=useMemo(()=>({phase,setSubscriber}),[phase,setSubscriber]);
  useEffect(()=>{
    const sub=AppState.addEventListener("change",state=>setForeground(state==="active"));
    return ()=>sub.remove();
  },[]);
  const running=foreground&&!reduced&&active>0;
  useEffect(()=>{
    if(!running)return;
    phase.set(0);
    phase.set(withRepeat(withTiming(1,{duration:tipOffSweepMs,easing:Easing.linear}),-1,false));
    return ()=>{cancelAnimation(phase);phase.set(0);};
  },[phase,running]);
  return <Clock.Provider value={value}>{children}</Clock.Provider>;
}

export function TipOffChromeTracer({edge,radius,dark}: {edge:TipOffEdge;radius:ChromeRadius;dark:boolean}) {
  const clock=useContext(Clock);
  const reduced=useMotionSetting();
  return !clock||reduced ? null : <MotionTracer clock={clock} edge={edge} radius={radius} dark={dark} />;
}

function MotionTracer({clock,edge,radius,dark}: {clock:ChromeClock;edge:TipOffEdge;radius:ChromeRadius;dark:boolean}) {
  const [{width,height},setSize]=useState({width:0,height:0});
  const {phase,setSubscriber}=clock;
  const measure=useCallback((event:LayoutChangeEvent)=>{
    const {width,height}=event.nativeEvent.layout;
    const w=Math.round(width),h=Math.round(height);
    setSize(last=>last.width===w&&last.height===h?last:{width:w,height:h});
  },[]);
  const strip=tipOffTracerWidth(width);
  const measurable=strip>0&&height>4;
  const radiusPx=typeof radius==="number"?radius:height/2;
  useEffect(()=>measurable ? setSubscriber() : undefined,[measurable,setSubscriber]);
  const motion=useAnimatedStyle(()=>{
    const sample=tipOffEdgeSample(phase.get(),width,height,radiusPx,edge);
    return {opacity:sample.opacity*(dark ? .86 : .72),transform:[{translateX:sample.x-strip/2},{translateY:sample.y-1.25},{rotateZ:sample.angle+"deg"},{scaleX:sample.scale}]};
  });
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    testID={`tip-off-${edge}-live-tracer`} onLayout={measure}
    style={[StyleSheet.absoluteFillObject,{borderRadius:radius,borderCurve:"continuous",overflow:"hidden"}]}>
    {measurable ? <Animated.View style={[{position:"absolute",left:0,top:0,width:strip,height:2.5},motion]}>
      <LinearGradient colors={["transparent",tipOffOrange,"#FFDBCA",tipOffOrange,"transparent"]}
        locations={[0,.34,.5,.67,1]} start={{x:0,y:0}} end={{x:1,y:0}} style={StyleSheet.absoluteFill}/>
    </Animated.View> : null}
  </View>;
}
