import { useRouter } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { asphaltHomeSurface, asphaltInitials } from "../src/native/asphaltHome";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { BrandHeading } from "./BrandHeading";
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
  const reduced = useMotionSetting();
  const { foreground, muted } = useEntryTheme();
  const { language } = useNativeLanguage();
  const editorial = useEditorialType();
  const tagline = welcomeBasketballLabel(language);
  return <Animated.View entering={reduced ? undefined : homeBrandEnter} accessible accessibilityRole="image" accessibilityLabel="HoopCheck™"
    style={{alignItems:"flex-start",justifyContent:"center",gap:1,maxWidth:"100%"}}>
    <Image accessible={false} source={wordmark} resizeMode="contain" fadeDuration={0}
      style={{width:size*4.4,height:size*.9,flexShrink:1,minWidth:0,marginTop:size*.12,tintColor:foreground}} />
    <Text accessible={false} numberOfLines={1} style={{...editorial("label",tagline),color:muted,fontSize:9,lineHeight:12,letterSpacing:1.7,textTransform:"uppercase"}}>{tagline}</Text>
  </Animated.View>;
}

/** Only the caller's verified profile can supply a name or membership. */
export function HomeWelcomeBanner({member,pending=false}: {member?: {name:string;tier:string;role?:string};pending?:boolean}) {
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
  const material = asphaltHomeSurface(theme.mode,theme.family);
  const profileLabel = nativeNavigationText(language, "Profile");
  const membershipLabel = nativeText(language,"membership");
  const greeting = nativeText(language,"welcomeBack");
  const tierLabel = member ? (member.tier === "pro" ? "Pro" : member.tier === "premium" ? "Premium" : membershipLabel) : membershipLabel;
  const initials = displayName ? asphaltInitials(displayName) : "";
  const markSize = width < 350 ? 55 : 74;
  const actionText = (label: string) => ({ ...editorial("label",label), color:theme.foreground, flexShrink:1 as const });
  return <View testID="home-welcome-banner" style={{direction,backgroundColor:material.panel,borderRadius:theme.radius.card,overflow:"hidden",borderWidth:1,borderColor:material.line,padding:11,gap:10}}>
    <View style={{flexDirection:"row",alignItems:"flex-start",gap:11,minHeight:markSize}}>
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{width:markSize,height:markSize,borderRadius:9,backgroundColor:material.frame,borderWidth:1,borderColor:material.line,alignItems:"center",justifyContent:"center",overflow:"hidden"}}>
        <Svg width="100%" height="100%" viewBox="0 0 66 66" style={StyleSheet.absoluteFill}>
          <Circle cx={57} cy={51} r={35} fill="none" stroke={theme.accent} strokeWidth={1.5} opacity={.5}/>
          <Path d="M0 57 66 26M0 64 66 33M8 9H63M8 15H63M8 21H63M8 27H63M14 4v30M22 4v30M30 4v30M38 4v30M46 4v30M54 4v30M62 4v30" fill="none" stroke={theme.accent} strokeWidth={1} opacity={.32}/>
          <Path d="M42 15h15v11H42z M43 27h13l-3 8h-7z" fill="none" stroke={theme.foreground} strokeWidth="1.1" opacity={.65}/>
        </Svg>
        {initials?<Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{...editorial("numbers",initials),color:theme.foreground}}>{initials}</Text>:
          <Image accessible={false} source={mark} resizeMode="contain" fadeDuration={0} style={{width:markSize*.55,height:markSize*.55}}/>}
      </View>
      <View style={{flex:1,minWidth:0,gap:3}}>
        <View style={{flexDirection:"row",alignItems:"center",gap:6}}>
          <Text accessible={false} style={{color:theme.accentText,...editorial("numbers","///"),fontSize:15,lineHeight:19}}>///</Text>
          <Text style={{...editorial("label",greeting),color:theme.accentText,flexShrink:1,textTransform:"uppercase",letterSpacing:.65}}>{greeting}</Text>
        </View>
        {displayName?<BrandHeading size="page" accessibilityRole="header" style={{textAlign:rtl?"right":"left",textTransform:"none"}}>{displayName}</BrandHeading>:
          pending?<View accessible={false} style={{width:104,height:16,borderRadius:3,backgroundColor:theme.border,marginVertical:4}}/>:null}
        {member?.role?<Text style={{...editorial("label",member.role),alignSelf:"flex-start",overflow:"hidden",borderRadius:5,borderWidth:1,borderColor:material.line,paddingHorizontal:7,paddingVertical:2,color:theme.foreground,textTransform:"capitalize"}}>{member.role}</Text>:null}
      </View>
    </View>
    {member?<View style={{flexDirection:fontScale>1.3?"column":"row",flexWrap:"wrap",alignItems:"stretch",gap:8,borderTopColor:material.line,borderTopWidth:StyleSheet.hairlineWidth,paddingTop:8}}>
      <Pressable accessibilityRole="link" accessibilityLabel={membershipLabel} onPress={()=>router.push("/membership")} style={({pressed})=>({flex:1,minWidth:108,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:5,borderColor:material.line,borderWidth:1,borderRadius:9,paddingHorizontal:10,opacity:pressed?.7:1})}>
        <Text style={actionText(tierLabel)}>{tierLabel}</Text>
        <Ionicons accessible={false} name={rtl?"chevron-back":"chevron-forward"} color={theme.accentText} size={15}/>
      </Pressable>
      <Pressable accessibilityRole="link" accessibilityLabel={profileLabel} onPress={()=>router.push("/account")} style={({pressed})=>({flex:1,minWidth:108,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:5,borderColor:material.line,borderWidth:1,borderRadius:9,paddingHorizontal:10,opacity:pressed?.7:1})}>
        <Text style={actionText(profileLabel)}>{profileLabel}</Text>
        <Ionicons accessible={false} name={rtl?"chevron-back":"chevron-forward"} color={theme.accentText} size={15}/>
      </Pressable>
    </View>:null}
  </View>;
}
