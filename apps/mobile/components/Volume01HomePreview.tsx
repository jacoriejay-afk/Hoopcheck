import { Link } from "expo-router";
import { Pressable } from "react-native";
import { AppText as Text } from "./AppText";
import { BrandHeading } from "./BrandHeading";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";

export function Volume01HomePreview(){
  const theme=useEntryTheme(),{language}=useNativeLanguage();
  return <Link href="/account/rewards" asChild>
    <Pressable testID="volume01-home-preview" accessibilityRole="link" accessibilityLabel="Volume 01 · Tip-Off" accessibilityHint="View season details" style={({pressed})=>({direction:nativeDirection(language),borderStartWidth:3,borderStartColor:theme.accent,paddingStart:11,paddingVertical:7,gap:3,opacity:pressed?.7:1})}>
      <Text style={{color:theme.accentText,fontSize:11,fontWeight:"700",letterSpacing:1}}>WHAT’S NEW</Text>
      <BrandHeading accessibilityRole="header">Volume 01 · Tip-Off</BrandHeading>
      <Text style={{color:theme.muted,fontSize:13,lineHeight:18}}>Explore HoopFeed, the global directory and Pre-Sign Check.</Text>
      <Text style={{color:theme.muted,fontSize:12,lineHeight:17}}>Planned rollout: HoopPass rewards, HoopReels and more fan tools.</Text>
      <Text style={{color:theme.accentText,fontSize:13,fontWeight:"700",marginTop:3}}>View season details</Text>
    </Pressable>
  </Link>;
}
