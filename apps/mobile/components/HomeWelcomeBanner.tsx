import { useRouter } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { BrandHeading } from "./BrandHeading";
import Svg, { Circle, Path } from "react-native-svg";
import { useEditorialType } from "../src/editorialType";
import { welcomeBasketballLabel, welcomeEditorialLayout, welcomeGlass } from "../src/native/welcomeGlass";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled original artwork.
const darkMark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled original artwork.
const lightMark = require("../assets/hoopcheck-mark-light.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled original artwork.
const wordmark = require("../assets/launch-wordmark.png");

const homeBrandEnter = FadeInDown.duration(210).withInitialValues({ opacity: 0.82, transform: [{ translateY: -2 }] });

export function HomeBrandLockup({ size }: { size: number }) {
  const reduced = useMotionSetting();
  return <Animated.View entering={reduced ? undefined : homeBrandEnter} accessible accessibilityRole="image" accessibilityLabel="HoopCheck™"
    style={{flexDirection:"row",alignItems:"center",gap:5,maxWidth:"100%"}}>
    <Image accessible={false} source={darkMark} resizeMode="contain" fadeDuration={0} style={{width:size,height:size}} />
    <Image accessible={false} source={wordmark} resizeMode="contain" fadeDuration={0}
      style={{width:size*3.3,height:size*.9,flexShrink:1,minWidth:0,marginTop:size*.12}} />
  </Animated.View>;
}

/** Only the caller's verified profile can supply a name or membership. */
export function HomeWelcomeBanner({member,pending=false}: {member?: {name:string;tier:string};pending?:boolean}) {
  const router=useRouter();
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const rtl=direction==="rtl";
  const editorial=useEditorialType();
  const {width,fontScale}=useWindowDimensions();
  const title=nativeText(language,"welcomeHome");
  const displayName=member?.name.trim();
  const mark=theme.dark?darkMark:lightMark;
  if (!member && !pending) {
    const palette=theme.dark?welcomeGlass.dark:welcomeGlass.light;
    const layout=welcomeEditorialLayout(width,fontScale);
    const label=welcomeBasketballLabel(language);
    return <View testID="home-welcome-banner" style={{direction,overflow:"hidden",backgroundColor:theme.background,marginTop:theme.spacing.sm,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border}}>
      <View testID="guest-welcome-glass"
        style={{minHeight:layout.roomy?188:152,justifyContent:"center",paddingHorizontal:layout.roomy?theme.spacing.lg:theme.spacing.md,paddingVertical:theme.spacing.md}}>
        {layout.showCourt?<View testID="welcome-court-stencil" accessible={false} aria-hidden={true} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
          style={{position:"absolute",top:0,bottom:0,end:0,width:layout.courtSize,alignItems:"center",justifyContent:"center"}}>
          <Svg accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{transform:[{scaleX:rtl?-1:1}]}]} width="100%" height="100%" viewBox="0 0 120 140">
            <Path d="M115 10H55A51 51 0 0 0 55 130H115 M115 34H69V106H115 M115 53H82V87H115"
              fill="none" stroke={palette.court} strokeOpacity={.52} strokeWidth={1.25}/>
            <Circle cx={92} cy={70} r={22} fill="none" stroke={palette.court} strokeOpacity={.60} strokeWidth={1.25}/>
          </Svg>
          <View style={{opacity:.77,marginStart:layout.roomy?20:12}}><Image accessible={false} source={mark} resizeMode="contain" fadeDuration={0} style={{width:layout.roomy?66:48,height:layout.roomy?66:48}} /></View>
        </View>:null}
        <View style={{gap:6,marginEnd:layout.showCourt?Math.round(layout.courtSize*.74):0,minWidth:0,maxWidth:520}}>
          <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
            <View accessible={false} style={{width:14,height:2,backgroundColor:palette.court}}/>
            <Text style={{...editorial("label",label),color:theme.accentText,flexShrink:1,textTransform:"uppercase",letterSpacing:.65}}>{label}</Text>
          </View>
          <BrandHeading size="hero" tone={theme.foreground} accessibilityRole="header" style={{textAlign:rtl?"right":"left"}}>{title}</BrandHeading>
        </View>
      </View>
    </View>;
  }
  const inlineMembership=width>=356 && fontScale<=1.25;
  return <View testID="home-welcome-banner" style={{direction,backgroundColor:theme.background,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border}}>
    <View style={{paddingHorizontal:theme.spacing.sm,paddingVertical:theme.spacing.xs,minHeight:inlineMembership?76:104,
      flexDirection:inlineMembership?"row":"column",alignItems:inlineMembership?"center":"stretch",justifyContent:"space-between",gap:theme.spacing.xs}}>
      <View style={{flex:inlineMembership?1:undefined,minWidth:0,gap:3}}>
        <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
          <View accessible={false} style={{width:16,height:2,backgroundColor:theme.accent}} />
          <Text style={{...editorial("label",nativeText(language,"welcomeBack")),color:theme.accentText,flexShrink:1,textTransform:"uppercase",letterSpacing:.7}}>{nativeText(language,"welcomeBack")}</Text>
        </View>
        {displayName?<BrandHeading size="page" tone={theme.foreground} accessibilityRole="header" style={{textAlign:rtl?"right":"left"}}>{displayName}</BrandHeading>:
          pending?<View accessible={false} style={{width:104,height:16,borderRadius:3,backgroundColor:theme.border,marginVertical:4}} />:null}
      </View>
      {member ? <Pressable accessibilityRole="link" accessibilityLabel={nativeText(language,"membership")} onPress={()=>router.push("/membership")} style={({pressed})=>({alignSelf:inlineMembership?"center":"flex-start",minHeight:44,minWidth:44,maxWidth:inlineMembership?"42%":"100%",justifyContent:"center",flexDirection:"row",alignItems:"center",gap:5,opacity:pressed?.64:1})}>
        <Text style={{...editorial("label",member.tier==="free"?nativeText(language,"membership"):member.tier==="pro"?"Pro":"Premium"),color:theme.foreground,fontWeight:"700",flexShrink:1}}>{member.tier==="free"?nativeText(language,"membership"):member.tier==="pro"?"Pro":"Premium"}</Text>
        <Ionicons accessible={false} name={rtl?"arrow-back":"arrow-forward"} size={13} color={theme.foreground}/>
      </Pressable> : inlineMembership?null:<View accessible={false} style={{height:44}} />}
    </View>
  </View>;
}
