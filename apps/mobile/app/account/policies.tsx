import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { useEntryTheme } from "../../src/theme";
import { Button } from "../../src/primitives";
import { legalDocuments } from "../../src/native/legalDocuments";

export default function Policies(){
  const {kind}=useLocalSearchParams<{kind?:string}>(),router=useRouter(),theme=useEntryTheme();
  const current=kind==="terms"?"terms":"privacy";
  const doc=legalDocuments[current];
  return <ScrollView style={{flex:1,backgroundColor:theme.background}} contentContainerStyle={{padding:theme.spacing.lg,paddingBottom:100,gap:theme.spacing.md,maxWidth:760,width:"100%",alignSelf:"center"}}>
    <Stack.Screen options={{title:doc.title}}/>
    <Text accessibilityRole="header" style={{...theme.type.title,color:theme.foreground}}>{doc.title}</Text>
    <Text style={{...theme.type.ui,...theme.type.body,color:theme.muted}}>{doc.intro}</Text>
    {doc.blocks.map((block,index)=><Text key={index} accessibilityRole={block.kind==="h2"?"header":undefined} selectable style={{...theme.type.ui,...(block.kind==="h2"?theme.type.section:theme.type.body),color:theme.foreground,marginTop:block.kind==="h2"?theme.spacing.md:0}}>{block.kind==="li"?"• ":""}{block.text}</Text>)}
    <View style={{gap:theme.spacing.sm}}>
      <Button secondary onPress={()=>router.replace({pathname:"/account/policies",params:{kind:current==="terms"?"privacy":"terms"}})}>{current==="terms"?"Privacy Policy":"Terms of Service"}</Button>
      <Button secondary onPress={()=>router.push("/account/support")}>Help & Support</Button>
      <Button secondary onPress={()=>router.push("/membership")}>Membership</Button>
    </View>
  </ScrollView>;
}
