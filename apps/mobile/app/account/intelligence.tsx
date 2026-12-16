import {ScrollView,Text} from "react-native";
import {IntelligenceGuide} from "../../components/IntelligenceGuide";
import {useEntryTheme} from "../../src/theme";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
export default function Screen(){
 const t=useEntryTheme(),{language}=useNativeLanguage();
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,paddingBottom:100,gap:12,direction:nativeDirection(language)}}>
  {process.env.EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED==="true"?<IntelligenceGuide/>:<Text accessibilityRole="alert" style={{color:t.muted}}>HoopCheck Intelligence is currently unavailable.</Text>}
 </ScrollView>;
}
