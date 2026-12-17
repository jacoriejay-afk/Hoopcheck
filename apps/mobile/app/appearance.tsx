import { ScrollView, View } from "react-native";
import { AsphaltBackdrop } from "../components/AsphaltBackdrop";
import { AsphaltModePicker } from "../components/AsphaltModePicker";
import { GlassAppearancePicker } from "../components/glass-appearance-picker";
import { useEntryTheme } from "../src/theme";

/** Appearance is available before sign-in as well as in Settings. */
export default function AppearanceScreen() {
  const theme=useEntryTheme();
  return <View style={{flex:1,backgroundColor:theme.background}}>
    <AsphaltBackdrop />
    <ScrollView style={{flex:1}} contentContainerStyle={{padding:theme.spacing.lg,paddingBottom:theme.spacing.xxl,gap:18,maxWidth:600,width:"100%",alignSelf:"center"}}>
      <AsphaltModePicker />
      <GlassAppearancePicker />
    </ScrollView>
  </View>;
}
