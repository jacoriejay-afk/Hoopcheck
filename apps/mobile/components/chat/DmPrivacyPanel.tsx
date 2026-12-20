import {Pressable,ScrollView,Switch,View} from "react-native";
import type {DmPrivacy,DmWhoCanMessage} from "../../../../lib/hoopchat/dm1-contract";
import type {EntryTheme} from "../../src/theme";
import {AppText as Text} from "../AppText";

const WHO_OPTIONS:{value:DmWhoCanMessage;label:string}[]=[
 {value:"everyone",label:"Everyone"},
 {value:"following",label:"People I follow"},
 {value:"verified",label:"Verified only"},
 {value:"no_one",label:"No one"},
];

export function DmPrivacyPanel({privacy,theme,onSave}:{
 privacy:DmPrivacy;theme:EntryTheme;onSave:(patch:Partial<DmPrivacy>)=>void;
}){
 const line={color:theme.foreground},muted={color:theme.muted};
 const toggle=(label:string,value:boolean,patch:Partial<DmPrivacy>)=>(
  <View style={{flexDirection:"row",alignItems:"center",gap:10,minHeight:52,borderBottomColor:theme.border,borderBottomWidth:1}}>
   <Text style={{...line,flex:1}}>{label}</Text>
   <Switch value={value} onValueChange={next=>onSave({...patch,[Object.keys(patch)[0]]:next})} accessibilityLabel={label}/>
  </View>);
 return <ScrollView contentContainerStyle={{padding:14,gap:10}}>
  <Text accessibilityRole="header" style={{...theme.type.section,...line}}>Who can message me</Text>
  {WHO_OPTIONS.map(option=>{
   const selected=privacy.who_can_message===option.value;
   return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{selected}} accessibilityLabel={option.label} onPress={()=>onSave({who_can_message:option.value})} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:8,borderBottomColor:theme.border,borderBottomWidth:1}}>
    <Text style={{...line,flex:1,fontWeight:selected?"800":"400"}}>{option.label}</Text>
    {selected?<Text style={{color:theme.accentText,fontWeight:"800"}}>Selected</Text>:null}
   </Pressable>;
  })}
  <Text style={muted}>“No one” stops new first contacts; existing conversations continue.</Text>
  <Text accessibilityRole="header" style={{...theme.type.section,...line,marginTop:8}}>Visibility</Text>
  {toggle("Show my presence",privacy.presence_visible,{presence_visible:privacy.presence_visible})}
  {toggle("Show typing",privacy.typing_visible,{typing_visible:privacy.typing_visible})}
  {toggle("Read receipts",privacy.read_receipts,{read_receipts:privacy.read_receipts})}
 </ScrollView>;
}
