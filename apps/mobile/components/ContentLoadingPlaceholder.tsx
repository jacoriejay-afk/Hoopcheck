import { useEffect } from "react";
import { View, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { motion } from "../src/motion/config";
import { useMotionSetting } from "../src/motion/Provider";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { tokens, useEntryTheme } from "../src/theme";

type Variant = "teams" | "leagues" | "players" | "profile" | "fixtures" | "feed" | "comments" | "inbox";

function Bone({color,style}:{color:string;style:ViewStyle}){
  return <View style={[{backgroundColor:color,borderRadius:tokens.loading.skeletonRadius},style]}/>;
}

// Static footprint immediately; a single UI-thread opacity pulse starts only
// if a real load persists, and is cancelled on focus loss or Reduce Motion.
export function ContentLoadingPlaceholder({label,variant}:{label:string;variant:Variant}){
  const theme=useEntryTheme(),reduced=useMotionSetting(),active=useActiveScreen();
  const opacity=useSharedValue(1);
  useEffect(()=>{
    cancelAnimation(opacity);opacity.set(1);
    if(reduced||!active)return;
    const start=setTimeout(()=>{
      opacity.set(withRepeat(withTiming(0.52,{duration:motion.shimmer,easing:Easing.inOut(Easing.cubic),reduceMotion:ReduceMotion.System}),-1,true,undefined,ReduceMotion.System));
    },motion.skeletonDelay);
    return ()=>{clearTimeout(start);cancelAnimation(opacity);};
  },[active,opacity,reduced]);
  const pulse=useAnimatedStyle(()=>({opacity:opacity.get()}));
  const color=theme.elevatedSurface;
  return <View accessible accessibilityRole="progressbar" accessibilityState={{busy:true}} accessibilityLabel={label} accessibilityLiveRegion="polite" pointerEvents="none">
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{gap:variant==="fixtures"?theme.spacing.sm:theme.spacing.xs},!reduced&&active?pulse:null]}>
      {variant==="profile"?<>
        <View style={{gap:12,paddingVertical:8}}><Bone color={color} style={{height:104,width:"100%",borderRadius:theme.radius.card}}/>
          <View style={{flexDirection:"row",gap:12,alignItems:"center"}}><Bone color={color} style={{width:58,height:58,borderRadius:29}}/><View style={{flex:1,gap:7}}><Bone color={color} style={{height:18,width:"63%"}}/><Bone color={color} style={{height:10,width:"38%"}}/></View></View>
          <View style={{flexDirection:"row",gap:10}}>{[0,1,2].map(i=><Bone key={i} color={color} style={{flex:1,height:22}}/>)}</View>
        </View>
      </>:variant==="inbox"?<>
        {[0,1,2].map(i=><View key={i} style={{minHeight:66,flexDirection:"row",gap:12,alignItems:"center",borderBottomWidth:1,borderColor:color,paddingVertical:8}}><Bone color={color} style={{width:46,height:46,borderRadius:23}}/><View style={{flex:1,gap:8}}><Bone color={color} style={{height:15,width:i===1?"45%":"62%"}}/><Bone color={color} style={{height:11,width:"84%"}}/></View><Bone color={color} style={{height:10,width:36}}/></View>)}
      </>:variant==="comments"?<>
        {[0,1].map(i=><View key={i} style={{flexDirection:"row",gap:10,paddingVertical:7,alignItems:"flex-start"}}>
          <Bone color={color} style={{width:30,height:30,borderRadius:15}}/>
          <View style={{flex:1,gap:7}}><Bone color={color} style={{width:"32%",height:12}}/><Bone color={color} style={{width:i===0?"80%":"59%",height:12}}/></View>
        </View>)}
      </>:variant==="feed"?<>
        {[0,1].map(i=><View key={i} style={{gap:10,paddingVertical:12,borderBottomWidth:1,borderColor:color}}>
          <View style={{flexDirection:"row",gap:10,alignItems:"center"}}><Bone color={color} style={{width:34,height:34,borderRadius:17}}/><Bone color={color} style={{height:14,width:"40%"}}/></View>
          <Bone color={color} style={{height:12,width:"76%"}}/>
          <Bone color={color} style={{height:12,width:"63%"}}/>
          {i===0?<Bone color={color} style={{height:108,width:"100%",borderRadius:theme.radius.card}}/>:null}
          <View style={{flexDirection:"row",gap:11}}>{[0,1,2].map(key=><Bone key={key} color={color} style={{height:10,width:35}}/>)}</View>
        </View>)}
      </>:Array.from({length:variant==="fixtures"?3:4},(_,i)=>variant==="fixtures"?
        <View key={i} style={{minHeight:76,backgroundColor:theme.surface,borderRadius:theme.radius.card,padding:10,gap:10}}>
          <Bone color={color} style={{height:10,width:"36%"}}/>
          <View style={{flexDirection:"row",gap:14,alignItems:"center"}}><Bone color={color} style={{flex:1,height:14}}/><Bone color={color} style={{width:26,height:17}}/><Bone color={color} style={{flex:1,height:14}}/></View>
        </View>:
        <View key={i} style={{minHeight:variant==="leagues"?86:64,backgroundColor:theme.surface,borderRadius:theme.radius.card,padding:theme.spacing.sm,gap:theme.spacing.md,flexDirection:"row",alignItems:"center",borderWidth:theme.rule,borderColor:theme.border}}>
          <Bone color={color} style={{width:44,height:44,borderRadius:variant==="players"?22:9}}/>
          <View style={{flex:1,minWidth:0,gap:7}}><Bone color={color} style={{height:14,width:i%2===0?"62%":"76%"}}/><Bone color={color} style={{height:9,width:"47%"}}/>{variant==="leagues"?<Bone color={color} style={{height:9,width:"31%"}}/>:null}</View>
        </View>)}
    </Animated.View>
  </View>;
}
