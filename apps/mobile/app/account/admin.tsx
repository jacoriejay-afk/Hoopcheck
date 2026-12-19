import {ScrollView} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {AdminDiscoveryWorkspace} from "../../components/AdminDiscovery";
import {useEntryTheme} from "../../src/theme";

export default function AdminScreen(){
  const theme=useEntryTheme();
  return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:theme.background}}>
    <ScrollView contentContainerStyle={{padding:16,paddingBottom:32}}>
      <AdminDiscoveryWorkspace/>
    </ScrollView>
  </SafeAreaView>;
}
