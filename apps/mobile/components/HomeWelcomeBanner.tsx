import { useLayoutEffect,useRef } from "react";
import Animated, { cancelAnimation, FadeInDown, useAnimatedStyle,useSharedValue,withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { Image, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { BrandHeading } from "./BrandHeading";
import { Volume01EntryMark } from "./Volume01EntryMark";
import { TipOffPanel } from "./TipOffPanel";
import { CourtIdentityMotion } from "./CourtIdentityMotion";
import Svg, { Circle, Path } from "react-native-svg";
import { useEditorialType } from "../src/editorialType";
import { welcomeBasketballLabel, welcomeEditorialLayout, welcomeGlass } from "../src/native/welcomeGlass";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled original artwork.
const darkMark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled original artwork.
const lightMark = require("../assets/hoopcheck-mark-light.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled original artwork.
const wordmark = require("../assets/appearance/hoopcheck-wordmark.png");

const homeBrandEnter = FadeInDown.duration(210).withInitialValues({ opacity: 0.82, transform: [{ translateY: -2 }] });

export function HomeBrandLockup({ size }: { size: number }) {
  // Web can unmount this layout before a Reanimated entry cleanup completes.
  // Keep iPhone/Android entry and touch feedback; the web route swaps immediately.
  const reduced = useMotionSetting() || Platform.OS === "web";
  const { foreground } = useEntryTheme();
  return <Animated.View entering={reduced ? undefined : homeBrandEnter} accessible accessibilityRole="image" accessibilityLabel="HoopCheck™"
    style={{alignItems:"flex-start",justifyContent:"center",maxWidth:"100%"}}>
    <Image accessible={false} source={wordmark} resizeMode="contain" fadeDuration={0}
      style={{width:size*4.4,maxWidth:"100%",height:size*.9,flexShrink:1,minWidth:0,tintColor:foreground}} />
  </Animated.View>;
}

/** Only the caller's verified profile can supply a name or membership. */
export function HomeWelcomeBanner({member,pending=false}: {member?: {name:string;tier:string;role?:string};pending?:boolean}) {
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const rtl=direction==="rtl";
  const editorial=useEditorialType();
  const {width,fontScale}=useWindowDimensions();
  const title=nativeText(language,"welcomeHome");
  const displayName=member?.name.trim();
  const memberReady=Boolean(member);
  const reduced=useMotionSetting();
  const active=useActiveScreen();
  const played=useRef(false);
  const arrival=useSharedValue(1);
  useLayoutEffect(()=>{
    // One short greeting settle on the first verified, active Home entry.
    // Refreshes, same-screen updates, refocus and account switches never re-arm it.
    if(!memberReady||!active||played.current)return;
    played.current=true;
    if(reduced||Platform.OS!=="ios")return;
    arrival.set(0);
    arrival.set(withTiming(1,{...motion.timing,duration:180}));
    return ()=>{cancelAnimation(arrival);arrival.set(1);};
  },[memberReady,active,reduced,arrival]);
  const arrivalStyle=useAnimatedStyle(()=>{
    const progress=arrival.get();
    return {opacity:.94+.06*progress,transform:[{translateY:3*(1-progress)}]};
  });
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
          <CourtIdentityMotion>
          <Svg accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{transform:[{scaleX:rtl?-1:1}]}]} width="100%" height="100%" viewBox="0 0 120 140">
            <Path d="M115 10H55A51 51 0 0 0 55 130H115 M115 34H69V106H115 M115 53H82V87H115"
              fill="none" stroke={palette.court} strokeOpacity={.52} strokeWidth={1.25}/>
            <Circle cx={92} cy={70} r={22} fill="none" stroke={palette.court} strokeOpacity={.60} strokeWidth={1.25}/>
          </Svg>
          <View style={{opacity:.77,marginStart:layout.roomy?20:12}}><Image accessible={false} source={mark} resizeMode="contain" fadeDuration={0} style={{width:layout.roomy?66:48,height:layout.roomy?66:48}} /></View>
          </CourtIdentityMotion>
        </View>:null}
        <View style={{gap:6,marginEnd:layout.showCourt?Math.round(layout.courtSize*.74):0,minWidth:0,maxWidth:520}}>
          <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
            <View accessible={false} style={{width:14,height:2,backgroundColor:palette.court}}/>
            <Text style={{...editorial("label",label),color:theme.accentText,flexShrink:1,textTransform:"uppercase",letterSpacing:.65}}>{label}</Text>
          </View>
          <BrandHeading size="hero" tone={theme.foreground} accessibilityRole="header" style={{textAlign:rtl?"right":"left"}}>{title}</BrandHeading>
          <Volume01EntryMark ink={theme.accentText} accent={theme.accent} />
        </View>
      </View>
    </View>;
  }
  const greeting = nativeText(language,"welcomeBack");
  const date=new Date().toLocaleDateString(language,{weekday:"short",month:"short",day:"numeric"});
  const identity=[greeting,displayName].filter(Boolean).join(" · ");
  const label=[identity,date].filter(Boolean).join(" · ");
  // Reserve two display-font lines plus one date line before the verified name
  // arrives. Longer names and accessibility text can still expand naturally.
  const scale=Number.isFinite(fontScale)&&fontScale>0?Math.max(1,fontScale):1;
  const cardWidth=Math.max(0,Math.min(width,680)-36);
  const showCourt=!rtl&&cardWidth>=340&&cardWidth/scale>=320&&scale<=1.20;
  const minHeight=24+Math.ceil(84*scale);
  return <TipOffPanel testID="home-welcome-banner" identityEdge
    style={{direction,minHeight,justifyContent:"center",paddingHorizontal:theme.spacing.lg,paddingVertical:theme.spacing.md}}>
    {showCourt?<View testID="member-court-stencil" accessible={false} aria-hidden={true}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={{position:"absolute",top:0,bottom:0,end:0,width:96,alignItems:"center",justifyContent:"center"}}>
      <CourtIdentityMotion>
      <Svg accessible={false} importantForAccessibility="no-hide-descendants"
        width="100%" height="100%" viewBox="0 0 96 108" style={StyleSheet.absoluteFill}>
        <Path d="M95 4H52A50 50 0 0 0 52 104H95 M95 26H56V82H95 M95 40H73V68H95"
          fill="none" stroke={theme.accentText} strokeOpacity={.25} strokeWidth={1.2}/>
        <Circle cx={81} cy={54} r={19} fill="none" stroke={theme.accentText} strokeOpacity={.30} strokeWidth={1.2}/>
      </Svg>
      <Image accessible={false} source={mark} resizeMode="contain" fadeDuration={0}
        style={{width:48,height:48,marginStart:14}}/>
      </CourtIdentityMotion>
    </View>:null}
    <Animated.View style={[{gap:6,minWidth:0,marginEnd:showCourt?88:0,alignItems:"flex-start"},!reduced&&active&&Platform.OS==="ios"?arrivalStyle:undefined]}>
      <Text accessible={false} importantForAccessibility="no" style={{...theme.type.caption,fontWeight:"600",color:theme.muted,maxWidth:"100%"}}>{date}</Text>
      <BrandHeading size="page" tone={theme.foreground} accessibilityRole="header" accessibilityLabel={label}
        style={{textAlign:rtl?"right":"left",maxWidth:"100%"}}>{identity}</BrandHeading>
    </Animated.View>
  </TipOffPanel>;
}
