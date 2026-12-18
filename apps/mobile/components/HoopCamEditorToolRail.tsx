import type {ComponentProps} from "react";
import {Pressable,ScrollView,Text,View,useWindowDimensions} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {GlassSurface} from "./GlassSurface";
import {useEntryTheme} from "../src/theme";

type Icon=ComponentProps<typeof Ionicons>["name"];
type Tool<T extends string>={id:T;label:string;icon:Icon};
type HistoryAction={label:string;enabled:boolean;run:()=>void};

export function HoopCamEditorToolRail<T extends string>({tools,selected,blocked,onTool,undo,redo,rtl=false}:{
 tools:readonly Tool<T>[];selected:T|null;blocked:boolean;onTool:(id:T)=>void;undo:HistoryAction;redo:HistoryAction;rtl?:boolean;
}){
 const t=useEntryTheme(),{fontScale}=useWindowDimensions(),compact=fontScale<=1.25;
 const control={minWidth:48,minHeight:44,alignItems:"center",justifyContent:"center"} as const;
 const history=(action:HistoryAction,icon:Icon,testID:string)=>action.enabled?<Pressable testID={testID} accessibilityRole="button" accessibilityLabel={action.label}
  accessibilityState={{disabled:blocked||!action.enabled}} disabled={blocked||!action.enabled} onPress={action.run}
  style={({pressed})=>({...control,borderRadius:18,opacity:blocked||!action.enabled ? .38 : pressed ? .75 : 1})}>
   <Ionicons name={icon} size={21} color="#fff"/>
  </Pressable>:null;
 const hasHistory=undo.enabled||redo.enabled;
 return <GlassSurface navigation darkChrome branded style={{marginHorizontal:8,borderRadius:23,padding:4}}>
  <View style={{flexDirection:rtl?"row-reverse":"row",alignItems:"center"}}>
  <ScrollView testID="hoopcam-editor-tool-rail" style={{flex:1}} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{gap:3,alignItems:"center",direction:rtl?"rtl":"ltr"}}>
   {tools.map(item=>{
    const chosen=selected===item.id;
    return <Pressable key={item.id} testID={"hoopcam-tool-"+item.id} accessibilityRole="button" accessibilityLabel={item.label}
     accessibilityState={{selected:chosen,disabled:blocked}} disabled={blocked} onPress={()=>onTool(item.id)}
     style={({pressed})=>({...control,minWidth:compact?48:76,maxWidth:compact?78:150,minHeight:44,gap:2,paddingHorizontal:6,paddingVertical:4,
      borderRadius:17,backgroundColor:chosen?t.accentSurface:pressed?"rgba(255,255,255,.12)":"transparent",opacity:blocked ? .5 : 1})}>
     <Ionicons name={item.icon} size={21} color="#fff"/>
     {!compact?<Text numberOfLines={2} style={{color:"#fff",fontSize:11,fontWeight:chosen?"800":"600",textAlign:"center"}}>{item.label}</Text>:null}
    </Pressable>;
   })}
  </ScrollView>
  {hasHistory?<><View pointerEvents="none" style={{width:1,height:24,backgroundColor:"rgba(255,255,255,.24)",marginHorizontal:3}}/>
  <View style={{flexDirection:rtl?"row-reverse":"row"}}>
   {history(undo,"arrow-undo-outline","hoopcam-history-undo")}
   {history(redo,"arrow-redo-outline","hoopcam-history-redo")}
  </View></>:null}
  </View>
 </GlassSurface>;
}
