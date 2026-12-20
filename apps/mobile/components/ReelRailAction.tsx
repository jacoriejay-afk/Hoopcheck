import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text } from "react-native";
import type { ComponentProps } from "react";
import { tipOffOrange } from "../src/native/tipOffPalette";

export function ReelRailAction({icon,label,onPress,selected,disabled=false,count}:{
  icon:ComponentProps<typeof Ionicons>["name"];label:string;onPress:()=>void;selected?:boolean;disabled?:boolean;count?:number;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={count===undefined?label:label+", "+count} accessibilityState={{disabled,selected}}
    disabled={disabled} onPress={onPress} style={({pressed})=>({minHeight:44,minWidth:44,padding:4,alignItems:"center",justifyContent:"center",borderRadius:28,backgroundColor:pressed?"#292929":"rgba(0,0,0,.76)"})}>
    <Ionicons name={icon} size={25} color={disabled?"#D0D0D0":selected?tipOffOrange:"#FFFFFF"}/>
    {count===undefined?null:<Text style={{color:"#FFFFFF",fontSize:11,fontVariant:["tabular-nums"]}}>{count}</Text>}
  </Pressable>;
}
