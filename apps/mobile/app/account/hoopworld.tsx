import {ScrollView} from "react-native";
import {useRouter} from "expo-router";
import {Button} from "../../src/primitives";
import {NATIVE2_ENABLED} from "../../src/lib/native2/contracts";
import {HoopWorld} from "../../components/HoopWorld";
import {useEntryTheme} from "../../src/theme";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
export default function Screen(){
 const t=useEntryTheme(),{language}=useNativeLanguage(),router=useRouter();
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,paddingBottom:100,gap:12,direction:nativeDirection(language)}}>
  {NATIVE2_ENABLED.travelMode?<Button secondary onPress={()=>router.push("/account/travel-mode")}>Travel Mode</Button>:null}
  <HoopWorld defaultOpen/>
 </ScrollView>;
}
