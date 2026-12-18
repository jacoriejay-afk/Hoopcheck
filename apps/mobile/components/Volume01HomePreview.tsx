import { Text, View } from "react-native";
import { BrandHeading } from "./BrandHeading";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";

/** Editorial only. The separate Volume01Shortcut owns all capability and reward state. */
export function Volume01HomePreview(){
  const theme=useEntryTheme(),{language}=useNativeLanguage();
  return <View testID="volume01-home-preview" style={{direction:nativeDirection(language),borderStartWidth:3,borderStartColor:theme.accent,paddingStart:11,paddingVertical:7,gap:3}}>
    <Text style={{color:theme.accentText,fontSize:11,fontWeight:"800",letterSpacing:1}}>WHAT’S NEW</Text>
    <BrandHeading accessibilityRole="header">Volume 01 · Tip-Off</BrandHeading>
    <Text style={{color:theme.muted,fontSize:13,lineHeight:18}}>Explore HoopFeed, the global directory and Pre-Sign Check.</Text>
    <Text style={{color:theme.muted,fontSize:12,lineHeight:17}}>Planned rollout: HoopPass rewards, HoopReels and more fan tools.</Text>
  </View>;
}
