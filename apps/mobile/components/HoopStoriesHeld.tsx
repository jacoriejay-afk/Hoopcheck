import {StyleSheet,Text,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {useEntryTheme} from "../src/theme";

/** Discovery only: no press target, media, browser navigation or Story data request while held. */
export function HoopStoriesHeld(){
 const theme=useEntryTheme();
 return <View testID="hoopstories-held" style={{flexDirection:"row",alignItems:"center",gap:10,minHeight:56,paddingVertical:6,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
  <Ionicons accessible={false} name="images-outline" size={21} color={theme.accentText}/>
  <View style={{flex:1,minWidth:0,gap:2}}>
   <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:15,fontWeight:"700"}}>HoopStories</Text>
   <Text style={{color:theme.muted,fontSize:13}}>Not available in this version.</Text>
  </View>
 </View>;
}
