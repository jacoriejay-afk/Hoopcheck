import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import courtsideArena from "../assets/courtside-arena.webp";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { BrandHeading } from "./BrandHeading";
import { GlassSurface } from "./GlassSurface";
import Svg, { Circle, Path } from "react-native-svg";
import { BrandMark } from "./BrandLockup";
import { useEditorialType } from "../src/editorialType";
import { welcomeBasketballLabel, welcomeEditorialLayout, welcomeGlass } from "../src/native/welcomeGlass";

/** Only the caller's verified profile can supply a name or membership. */
export function HomeWelcomeBanner({member}: {member?: {name:string;tier:string}}) {
  const router=useRouter();
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const rtl=direction==="rtl";
  const editorial=useEditorialType();
  const {width,fontScale}=useWindowDimensions();
  const title=member?.name.trim() || (member ? "HoopCheck" : nativeText(language,"welcomeHome"));
  if (!member) {
    const palette=theme.dark?welcomeGlass.dark:welcomeGlass.light;
    const layout=welcomeEditorialLayout(width,fontScale);
    const label=welcomeBasketballLabel(language);
    return <View testID="home-welcome-banner" style={{direction,borderRadius:theme.radius.hero,overflow:"hidden",backgroundColor:palette.background,marginTop:theme.spacing.sm}}>
      <GlassSurface translucentContent darkChrome={theme.dark} testID="guest-welcome-glass"
        style={{borderRadius:theme.radius.hero,borderColor:palette.edge,minHeight:layout.roomy?148:130,justifyContent:"center",paddingHorizontal:layout.roomy?theme.spacing.lg:theme.spacing.md,paddingVertical:theme.spacing.md}}>
        {layout.showCourt?<View testID="welcome-court-stencil" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
          style={{position:"absolute",top:0,bottom:0,end:0,width:layout.courtSize,alignItems:"center",justifyContent:"center"}}>
          <Svg accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{transform:[{scaleX:rtl?-1:1}]}]} width="100%" height="100%" viewBox="0 0 120 140">
            <Path d="M115 10H55A51 51 0 0 0 55 130H115 M115 34H69V106H115 M115 53H82V87H115"
              fill="none" stroke={palette.court} strokeOpacity={.52} strokeWidth={1.25}/>
            <Circle cx={92} cy={70} r={22} fill="none" stroke={palette.court} strokeOpacity={.60} strokeWidth={1.25}/>
          </Svg>
          <View style={{opacity:.77,marginStart:layout.roomy?20:12}}><BrandMark size={layout.roomy?66:48} ink={palette.mark}/></View>
        </View>:null}
        <View style={{gap:6,marginEnd:layout.showCourt?Math.round(layout.courtSize*.74):0,minWidth:0,maxWidth:520}}>
          <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
            <View accessible={false} style={{width:14,height:2,backgroundColor:palette.court}}/>
            <Text style={{...editorial("label",label),color:palette.label,flexShrink:1,textTransform:"uppercase",letterSpacing:.65}}>{label}</Text>
          </View>
          <BrandHeading size="hero" tone={palette.ink} accessibilityRole="header" style={{textAlign:rtl?"right":"left"}}>{title}</BrandHeading>
        </View>
      </GlassSurface>
    </View>;
  }
  return <View testID="home-welcome-banner" style={{direction,backgroundColor:"#12100F",overflow:"hidden",minHeight:138}}>
    <Image accessible={false} alt="" source={courtsideArena} resizeMode="cover" style={[StyleSheet.absoluteFill,{width:"100%",height:"100%",opacity:.73}]}/>
    <LinearGradient pointerEvents="none" colors={["#100D0C","rgba(16,13,12,.94)","rgba(16,13,12,.57)"]} locations={[0,.52,1]} start={{x:rtl?1:0,y:.5}} end={{x:rtl?0:1,y:.5}} style={StyleSheet.absoluteFill}/>
    <View accessible={false} pointerEvents="none" style={{position:"absolute",end:-15,bottom:0,width:102,height:10,backgroundColor:theme.brand.orange,transform:[{skewX:rtl?"35deg":"-35deg"}]}}/>
    <View style={{paddingHorizontal:15,paddingVertical:12,gap:5,minHeight:136,justifyContent:"center"}}>
      <Text style={{color:"#FFB486",fontSize:12,fontWeight:"800",letterSpacing:1.15,textTransform:"uppercase"}}>{nativeText(language,"welcomeBack")}</Text>
      <BrandHeading size="hero" tone="#FFFFFF" accessibilityRole="header" style={{textAlign:rtl?"right":"left",maxWidth:475}}>{title}</BrandHeading>
      <Pressable accessibilityRole="link" accessibilityLabel={nativeText(language,"membership")} onPress={()=>router.push("/membership")} style={({pressed})=>({alignSelf:"flex-start",minHeight:44,justifyContent:"center",flexDirection:"row",alignItems:"center",gap:5,opacity:pressed?.64:1})}>
        <Text style={{color:"#FFE1C9",fontWeight:"700",fontSize:12}}>{member.tier==="free"?nativeText(language,"membership"):member.tier==="pro"?"Pro":"Premium"}</Text>
        <Ionicons accessible={false} name={rtl?"arrow-back":"arrow-forward"} size={13} color="#FFE1C9"/>
      </Pressable>
    </View>
  </View>;
}
