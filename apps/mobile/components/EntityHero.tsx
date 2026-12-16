import { useRouter } from "expo-router";
import { AppText as Text } from "./AppText";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View, useWindowDimensions } from "react-native";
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
export function EntityHero({ name, country, kind, label, path, logoUrl, logoHint }: {
  name: string; country: string | null; kind: "leagues"; label: string; path: string;
  logoUrl?: string | null; logoHint?: string; women?: boolean;
}) {
  const theme=useEntryTheme(),router=useRouter();
  const {language}=useNativeLanguage();
  const {width,fontScale}=useWindowDimensions();
  const direction=nativeDirection(language);
  const correction=correctionRecordFromPath(path);
  const edge=theme.accentText;
  const sideBySide=width>=350&&fontScale<1.32;
  const confidence=dataConfidence({kind:"directory-record"});
  return <View style={{gap:9,direction}}>
    <View testID="league-competition-masthead" style={{borderTopWidth:2,borderTopColor:theme.accent,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,paddingVertical:22,minHeight:166,justifyContent:"center",gap:9}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
        <Ionicons accessible={false} name="trophy-outline" size={18} color={edge}/>
        <Text style={{...theme.type.caption,color:edge,fontWeight:"800",letterSpacing:.8,flex:1}}>{label}</Text>
      </View>
      <View style={{flexDirection:sideBySide?"row":"column",alignItems:sideBySide?"center":"flex-start",gap:12}}>
        <BrandHeading accessibilityRole="header" size="hero" accessibilityLabel={name} style={sideBySide ? {flex:1,minWidth:0} : {alignSelf:"stretch"}}>{name}</BrandHeading>
        <DirectoryCrest name={name} kind={kind} logoUrl={logoUrl} size={sideBySide?72:54}/>
      </View>
    </View>
    <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:9}}><CountryChip country={country}/><Text style={{color:theme.muted,...theme.type.caption,flexShrink:1}}>{confidence.label} · {confidence.detail}</Text></View>
    {logoHint ? <Text style={{color:theme.muted,...theme.type.caption}}>{logoHint}. Official crest identity and usage rights require verification.</Text>:null}
    <ShareSheet title={name} path={path} />
    {process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED==="true"&&correction?<Button secondary onPress={()=>router.push({pathname:"/account/support",params:{correctionKind:correction.kind,correctionId:correction.entityId}})}>Suggest a directory correction</Button>:null}
  </View>;
}
