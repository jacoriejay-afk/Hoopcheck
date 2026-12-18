import { useRouter } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { Image, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { asphaltInitials } from "../src/native/asphaltHome";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { TipOffPanel } from "./TipOffPanel";
import { BrandHeading } from "./BrandHeading";
import { CourtCardPress } from "./CourtCardPress";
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
  const profileLabel = nativeNavigationText(language, "Profile");
  const membershipLabel = nativeText(language,"membership");
  const greeting = nativeText(language,"welcomeBack");
  const tierLabel = member ? (member.tier === "pro" ? "Pro" : member.tier === "premium" ? "Premium" : membershipLabel) : membershipLabel;
  const initials = displayName ? asphaltInitials(displayName) : "";
  const actionText = (label: string) => ({ ...editorial("label",label), color:theme.foreground, flexShrink:1 as const });
  const roomy = width >= 350 && fontScale <= 1.25;
  const actions = [
    {label: "HoopFeed", href:"/feed", primary:true},
    {label: nativeNavigationText(language, "Explore"), href:"/search", primary:false},
  ] as const;
  return <View testID="home-welcome-banner" style={{direction,gap:10}}>
    <TipOffPanel testID="tip-off-welcome-focus" style={{gap:5,paddingTop:13,paddingBottom:12,minHeight:84}}>
      {roomy?<Svg accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
        width={156} height={116} viewBox="0 0 156 116" style={{position:"absolute",end:0,top:0,transform:[{scaleX:rtl?-1:1}]}}>
        <Path d="M155 8H102a50 50 0 0 0 0 100h53 M151 28h-47v60h47" stroke={theme.accent} strokeWidth={1} strokeOpacity={theme.dark?.25:.17} fill="none"/>
        <Circle cx={104} cy={58} r={19} stroke={theme.accent} strokeOpacity={.22} strokeWidth={1} fill="none"/>
      </Svg>:null}
      <BrandHeading size="hero" accessibilityRole="header" style={{textAlign:rtl?"right":"left"}}>{greeting}</BrandHeading>
      {displayName?<Text style={{...editorial("name",displayName),color:theme.muted}}>{displayName}</Text>:
        pending?<View accessible={false} style={{width:104,height:16,borderRadius:6,backgroundColor:theme.border,marginVertical:4}}/>:null}
    </TipOffPanel>
    {!!member && <View testID="tip-off-home-actions" style={{flexDirection:roomy?"row":"column",gap:10}}>
      {actions.map(({label,href,primary})=><CourtCardPress key={href} accessibilityRole="link" accessibilityLabel={label} onPress={()=>router.push(href)}
        android_ripple={Platform.OS==="android"?{color:theme.glassBrandTint}:undefined}
        style={{flex:roomy?1:undefined,minHeight:48,gap:7,minWidth:0,borderRadius:theme.radius.control,paddingHorizontal:13,paddingVertical:7,
          backgroundColor:primary?theme.button:theme.surface,borderWidth:primary?0:StyleSheet.hairlineWidth,borderColor:theme.border,
          flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
        <Text style={{...editorial("action",label),flexShrink:1,color:primary?theme.onButton:theme.foreground}}>{label}</Text>
        <Ionicons accessible={false} name={rtl?"arrow-back":"arrow-forward"} size={17} color={primary?theme.onButton:theme.accentText}/>
      </CourtCardPress>)}
    </View>}
    {!!member&&<View style={{padding:12,gap:10,backgroundColor:theme.surface,borderRadius:theme.radius.card,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:11}}>
        <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{width:48,height:48,borderRadius:14,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center"}}>
          {initials?<Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{...editorial("name",initials),color:theme.accentText}}>{initials}</Text>:null}
        </View>
        <View style={{flex:1,minWidth:0,gap:2}}>
          {displayName?<Text style={{...editorial("name",displayName),color:theme.foreground}}>{displayName}</Text>:null}
          {member.role?<Text style={{...editorial("label",member.role),color:theme.muted,textTransform:"capitalize"}}>{member.role}</Text>:null}
        </View>
      </View>
      <View style={{flexDirection:fontScale>1.3?"column":"row",gap:8}}>
        {([{label:tierLabel,a11y:membershipLabel,href:"/membership"},{label:profileLabel,a11y:profileLabel,href:"/account"}] as const).map(({label,a11y,href})=>
          <CourtCardPress key={href} accessibilityRole="link" accessibilityLabel={a11y} onPress={()=>router.push(href)}
            style={{flex:1,minHeight:44,borderRadius:12,paddingHorizontal:9,paddingVertical:6,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:5,
              backgroundColor:theme.elevatedSurface}}>
            <Text style={actionText(label)}>{label}</Text>
            <Ionicons accessible={false} name={rtl?"chevron-back":"chevron-forward"} color={theme.accentText} size={14}/>
          </CourtCardPress>)}
      </View>
    </View>}
  </View>;
}
