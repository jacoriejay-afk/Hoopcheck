import {ScrollView,Text} from "react-native";
import {HoopWorld} from "../../components/HoopWorld";
import {useEntryTheme} from "../../src/theme";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
export default function Screen(){
 const t=useEntryTheme(),{language}=useNativeLanguage();
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,paddingBottom:100,gap:12,direction:nativeDirection(language)}}>
  {true?<HoopWorld/>:<Text accessibilityRole="alert" style={{color:t.muted}}>HoopWorld is currently unavailable.</Text>}
 </ScrollView>;
}
