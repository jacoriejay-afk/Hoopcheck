import { type ReactNode } from "react";
import { Platform, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { chromeMaximumWidth } from "../src/native/secondaryChrome";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useHaptics } from "../src/native/haptics";
import { AlertBell } from "./AlertBell";
import { BrandHeading } from "./BrandHeading";
import { GlassSurface } from "./GlassSurface";

const action = {minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"} as const;

/** The ordinary timeline owns top chrome while keeping its edge-to-edge reading layout. */
export function FeedReadingHeader({ backLabel, expandLabel, cameraAction, onBack, onExpand }: {
  backLabel: string; expandLabel: string; cameraAction?: ReactNode; onBack: () => void; onExpand: () => void;
}) {
  const theme=useEntryTheme(), active=useActiveScreen(), {language}=useNativeLanguage();
  const direction=nativeDirection(language),ink=theme.chrome.ink;
  const haptic=useHaptics();
  return <GlassSurface navigation branded fixedBackdrop clearChrome edgeTracer={active?"header":false}
    solid={Platform.OS==="android"} testID="feed-reading-top-glass"
    style={{flexDirection:"row",direction,alignItems:"center",gap:theme.spacing.xs,paddingHorizontal:theme.spacing.xs,minHeight:52,borderRadius:theme.glass.navigationRadius,width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center"}}>
    <Pressable testID="feed-reading-back" accessibilityRole="button" accessibilityLabel={backLabel} onPress={()=>{haptic("tab");onBack();}} style={({pressed})=>({...action,opacity:pressed?.65:1})}>
      <Ionicons accessible={false} name={direction==="rtl"?"arrow-forward":"arrow-back"} size={23} color={ink}/>
    </Pressable>
    <BrandHeading accessibilityRole="header" size="navigation" tone={ink} style={{flex:1,minWidth:0,writingDirection:direction}}>HoopFeed</BrandHeading>
    {cameraAction}
    <AlertBell ink={ink}/>
    <Pressable accessibilityRole="button" accessibilityLabel={expandLabel} onPress={onExpand} style={({pressed})=>({...action,opacity:pressed?.65:1})}>
      <Ionicons accessible={false} name="expand-outline" color={ink} size={22}/>
    </Pressable>
  </GlassSurface>;
}
