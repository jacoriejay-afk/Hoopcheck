import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import courtsideArena from "../assets/courtside-arena.webp";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { BrandHeading } from "./BrandHeading";
import { GlassSurface } from "./GlassSurface";
import { welcomeGlass } from "../src/native/welcomeGlass";

/** Only the caller's verified profile can supply a name or membership. */
export function HomeWelcomeBanner({member}: {member?: {name:string;tier:string}}) {
  const router=useRouter();
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const rtl=direction==="rtl";
  const title=member?.name.trim() || (member ? "HoopCheck" : nativeText(language,"welcomeHome"));
  if (!member) {
    return <View testID="home-welcome-banner" style={{direction,borderRadius:theme.radius.hero,overflow:"hidden",backgroundColor:welcomeGlass.background,padding:12,marginTop:8}}>
      <Image accessible={false} alt="" source={courtsideArena} resizeMode="cover" style={[StyleSheet.absoluteFill,{width:"100%",height:"100%"}]} />
      <GlassSurface translucentContent darkChrome intensity={16} testID="guest-welcome-glass" style={{borderRadius:theme.radius.control,borderColor:welcomeGlass.edge,minHeight:92,justifyContent:"center",paddingHorizontal:14,paddingVertical:14}}>
        <LinearGradient pointerEvents="none" colors={welcomeGlass.scrim} start={{x:rtl?1:0,y:0}} end={{x:rtl?0:1,y:1}} style={StyleSheet.absoluteFill}/>
        <BrandHeading size="hero" tone={welcomeGlass.ink} accessibilityRole="header" style={{textAlign:rtl?"right":"left",maxWidth:475}}>{title}</BrandHeading>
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
