import { useEditorialType } from "../src/editorialType";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";

/** A reading rail for facts already exposed by a page, not a source of statistics. */
export function DetailFacts({ facts, label }: { facts: ReadonlyArray<{label:string;value:string|null|undefined}>;label:string }) {
  const theme=useEntryTheme();
  const type=useEditorialType();
  const {language}=useNativeLanguage();
  const {width,fontScale}=useWindowDimensions();
  const stacked=width<350 || fontScale>1.28;
  return <View testID="detail-facts" accessibilityLabel={nativeFeatureText(language,label)}
    style={{direction:nativeDirection(language),flexDirection:stacked?"column":"row",gap:stacked?7:10,paddingVertical:12,paddingHorizontal:8,backgroundColor:theme.surface,borderRadius:theme.radius.card,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border,borderTopColor:theme.accent,borderTopWidth:2}}>
    {facts.map(fact=><View key={fact.label} style={{flex:stacked?undefined:1,minWidth:0,borderStartWidth:1,borderStartColor:theme.border,paddingStart:9,gap:3}}>
      <Text style={{color:theme.muted,...type("label",nativeFeatureText(language,fact.label)),letterSpacing:.35,textTransform:"uppercase"}}>{nativeFeatureText(language,fact.label)}</Text>
      <Text selectable style={{color:theme.foreground,...type("name",fact.value||nativeFeatureText(language,"Not listed"))}}>{fact.value?.trim()||nativeFeatureText(language,"Not listed")}</Text>
    </View>)}
  </View>;
}
