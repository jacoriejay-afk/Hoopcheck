import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Button } from "../src/primitives";
import { correctionRecordFromPath } from "../src/native/dataCorrection";
import { dataConfidence } from "../src/native/dataConfidence";
import { CountryChip, DirectoryCrest } from "./DirectoryIdentity";
import { ShareSheet } from "./ShareSheet";
import { useEntryTheme } from "../src/theme";
import { BrandHeading } from "./BrandHeading";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";

/** A competition masthead. A crest on record remains a directory asset, not an endorsement. */
export function EntityHero({ name, country, kind, label, path, logoUrl, logoHint, women = false }: {
  name: string; country: string | null; kind: "leagues"; label: string; path: string;
  logoUrl?: string | null; logoHint?: string; women?: boolean;
}) {
  const theme=useEntryTheme(),router=useRouter();
  const {language}=useNativeLanguage();
  const {width,fontScale}=useWindowDimensions();
  const direction=nativeDirection(language),rtl=direction==="rtl";
  const correction=correctionRecordFromPath(path);
  const edge=women?"#FF99BE":"#FFC092";
  const sideBySide=width>=350&&fontScale<1.32;
  const confidence=dataConfidence({kind:"directory-record"});
  return <View style={{gap:9,direction}}>
    <View testID="league-competition-masthead" style={{backgroundColor:"#160F0D",borderStartWidth:4,borderStartColor:edge,overflow:"hidden",borderRadius:theme.radius.card,padding:18,minHeight:166,justifyContent:"center",gap:9}}>
      <LinearGradient pointerEvents="none" colors={women?["#181014","#321125"]:["#18110E","#3D1F12"]} start={{x:rtl?1:0,y:0}} end={{x:rtl?0:1,y:1}} style={StyleSheet.absoluteFill}/>
      <View accessible={false} pointerEvents="none" style={{position:"absolute",end:-39,bottom:-47,width:148,height:148,borderRadius:74,borderWidth:1,borderColor:women?"#763751":"#70422D"}}/>
      <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
        <Ionicons accessible={false} name="trophy-outline" size={18} color={edge}/>
        <Text style={{...theme.type.caption,color:edge,fontWeight:"800",letterSpacing:.8,flex:1}}>{label}</Text>
      </View>
      <View style={{flexDirection:sideBySide?"row":"column",alignItems:sideBySide?"center":"flex-start",gap:12}}>
        <BrandHeading accessibilityRole="header" size="hero" tone="#FFF6EE" accessibilityLabel={name} style={sideBySide ? {flex:1,minWidth:0} : {alignSelf:"stretch"}}>{name}</BrandHeading>
        <DirectoryCrest name={name} kind={kind} logoUrl={logoUrl} size={sideBySide?72:54}/>
      </View>
    </View>
    <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:9}}><CountryChip country={country}/><Text style={{color:theme.muted,...theme.type.caption,flexShrink:1}}>{confidence.label} · {confidence.detail}</Text></View>
    {logoHint ? <Text style={{color:theme.muted,...theme.type.caption}}>{logoHint}. Official crest identity and usage rights require verification.</Text>:null}
    <ShareSheet title={name} path={path} />
    {process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED==="true"&&correction?<Button secondary onPress={()=>router.push({pathname:"/account/support",params:{correctionKind:correction.kind,correctionId:correction.entityId}})}>Suggest a directory correction</Button>:null}
  </View>;
}
