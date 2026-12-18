import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import type { ComponentProps } from "react";
import { AppText as Text } from "./AppText";
import { useEntryTheme } from "../src/theme";
import { postDestinationState, type DestinationAccess, type PostDestination } from "../src/native/postDestination";
type Icon = ComponentProps<typeof Ionicons>["name"];
const options: { id: PostDestination; label: string; description: string; icon: Icon }[] = [
  { id: "feed", label: "HoopFeed", description: "Text, photos and videos on your timeline", icon: "basketball-outline" },
  { id: "story", label: "HoopStory", description: "Share a moment for 24 hours", icon: "ellipse-outline" },
  { id: "reel", label: "HoopReel", description: "Prepare a short video in Creator Studio", icon: "play-outline" },
];
export function PostDestinationList({access, choose, text, direction}:{
  access:DestinationAccess; choose:(destination:PostDestination)=>void; text:(value:string)=>string; direction:"ltr"|"rtl";
}) {
  const t=useEntryTheme();
  return <View testID="post-destination-list" style={{direction,gap:4}}>
    {options.map(option=>{
      const state=postDestinationState(option.id,access), disabled=state!=="ready";
      const description=text(state==="held"?"Not available in this build yet":state==="restricted"?"Not available for this account":option.description);
      return <Pressable key={option.id} testID={`post-destination-${option.id}`} accessibilityRole="button"
        accessibilityLabel={text(option.label)} accessibilityHint={description} accessibilityState={{disabled}} disabled={disabled}
        onPress={()=>choose(option.id)} style={({pressed})=>({minHeight:60,flexDirection:"row",alignItems:"center",gap:12,
          paddingHorizontal:10,paddingVertical:9,opacity:pressed?.7:1,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border})}>
        <View style={{width:38,height:38,borderRadius:19,backgroundColor:t.chip,alignItems:"center",justifyContent:"center"}}>
          <Ionicons accessible={false} name={option.icon} size={20} color={disabled?t.muted:t.accentText}/>
        </View>
        <View style={{flex:1,minWidth:0,gap:2}}>
          <Text style={{color:t.foreground,fontWeight:"700"}}>{text(option.label)}</Text>
          <Text style={{color:t.muted,fontSize:13}}>{description}</Text>
        </View>
        {!disabled?<Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} color={t.muted} size={17}/>:null}
      </Pressable>;
    })}
  </View>;
}
