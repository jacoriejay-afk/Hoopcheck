import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path, Defs, RadialGradient, Stop, ClipPath, G } from "react-native-svg";
import courtsideArena from "../assets/courtside-arena.webp";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { BrandHeading } from "./BrandHeading";

/** Only the caller's verified profile can supply a name or membership. */
export function HomeWelcomeBanner({member}: {member?: {name:string;tier:string}}) {
  const router=useRouter();
  const t=useEntryTheme();
  const {language}=useNativeLanguage();
  const rtl=nativeDirection(language)==="rtl";
  const title=member?.name.trim() || (member ? "HoopCheck" : nativeText(language,"welcomeHome"));
  return <View testID="home-welcome-banner" style={{direction:nativeDirection(language),overflow:"hidden",borderRadius:20,backgroundColor:t.surface,borderWidth:1,borderColor:t.border}}>
        <Image accessible={false} alt="" source={courtsideArena} resizeMode="cover" style={[StyleSheet.absoluteFill,{width:"100%",height:"100%",opacity:t.dark ? .38 : .13}]}/>
        <LinearGradient pointerEvents="none" colors={t.dark?["#101010","rgba(16,16,16,.9)","rgba(255,90,31,.22)"]:["#FFFFFF","rgba(255,255,255,.9)","rgba(255,90,31,.13)"]} start={{x:rtl?1:0,y:.5}} end={{x:rtl?0:1,y:.5}} style={StyleSheet.absoluteFill}/>
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{position:"absolute",end:-28,top:-22,width:166,height:166,opacity:t.dark ? .56 : .16}}>
          <Svg width="100%" height="100%" viewBox="0 0 160 160">
            <Defs><RadialGradient id="hcBallLight" cx="30%" cy="23%" r="82%"><Stop offset="0" stopColor="#FFAC68"/><Stop offset=".46" stopColor="#DC5B1D"/><Stop offset="1" stopColor="#38170D"/></RadialGradient><ClipPath id="hcBallClip"><Circle cx="80" cy="80" r="76"/></ClipPath></Defs>
            <Circle cx="80" cy="80" r="76" fill="url(#hcBallLight)" stroke="#FF8D47" strokeWidth="1"/>
            <G clipPath="url(#hcBallClip)" fill="none" stroke="#271710" strokeWidth="4"><Path d="M80 1 C32 38 32 115 80 159 M80 1 C128 38 128 115 80 159 M2 80 C44 63 116 63 158 80 M9 40 C65 99 101 99 151 40"/></G>
          </Svg>
        </View>
        <LinearGradient pointerEvents="none" colors={t.dark?["#101010","rgba(16,16,16,.96)","rgba(16,16,16,.30)"]:["#FFFFFF","rgba(255,255,255,.96)","rgba(255,255,255,.30)"]} locations={[0,.52,1]} start={{x:rtl?1:0,y:.5}} end={{x:rtl?0:1,y:.5}} style={StyleSheet.absoluteFill}/>
        <View style={{padding:14,gap:6,minHeight: member ? 112 : 92,justifyContent:"center"}}>
          {member ? <Text style={{color:t.accentText,fontSize:11,fontWeight:"700",letterSpacing:1.1,textTransform:"uppercase"}}>{nativeText(language,"welcomeBack")}</Text> : null}
          <View style={{flexDirection:"row",alignItems:"center",gap:9}}>
            <View pointerEvents="none" style={{width:5,height:30,backgroundColor:t.accent,borderRadius:2,transform:[{skewX:rtl?"15deg":"-15deg"}]}}/>
            <BrandHeading size="page" accessibilityRole="header" style={{flex:1,minWidth:0,textAlign:rtl?"right":"left"}}>{title}</BrandHeading>
          </View>
          {member ? <Pressable accessibilityRole="link" accessibilityLabel={nativeText(language,"membership")} onPress={()=>router.push("/membership")} style={({pressed})=>({alignSelf:"flex-end",minHeight:44,justifyContent:"center",paddingHorizontal:5,opacity:pressed?.65:1})}>
            <Text style={{color:t.accentText,fontWeight:"700",fontSize:12}}>{member.tier==="free"?nativeText(language,"membership"):member.tier==="pro"?"Pro":"Premium"}</Text>
          </Pressable> : null}
        </View>
      </View>;
}
