import {useState} from "react";
import {Pressable,TextInput,View} from "react-native";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";

type DraftCaption={value:string;onChange:(value:string)=>void;label:string;disabled:boolean};
export function ReelDraftPublishGate({draftId,draftCaption}:{draftId:string;draftCaption?:DraftCaption}){
 return <DraftPostControls key={draftId} draftCaption={draftCaption}/>;
}
function DraftPostControls({draftCaption}:{draftCaption?:DraftCaption}){
 const t=useEntryTheme(),[hasRights,setRights]=useState(false);
 return <View accessibilityLabel="Post to HoopReels" style={{gap:t.spacing.sm,padding:t.spacing.md,backgroundColor:t.surface,borderRadius:t.radius.card}}>
  {draftCaption?<TextInput accessibilityLabel={draftCaption.label} placeholder={draftCaption.label} placeholderTextColor={t.muted} value={draftCaption.value} onChangeText={draftCaption.onChange} editable={!draftCaption.disabled} maxLength={2000} multiline style={{minHeight:44,maxHeight:100,color:t.foreground,borderWidth:1,borderColor:t.border,borderRadius:12,padding:10}}/>:null}
  <Pressable accessibilityRole="checkbox" accessibilityState={{checked:hasRights}} onPress={()=>setRights(v=>!v)} style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:t.spacing.sm}}>
   <View accessible={false} style={{width:24,height:24,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:t.accentText,borderRadius:4}}><Text style={{color:t.foreground}}>{hasRights?"✓":""}</Text></View>
   <Text style={{color:t.foreground,flex:1}}>I own this video or have permission to post it.</Text>
  </Pressable>
  <Button disabled>Post</Button>
  <Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{hasRights?"Posting this draft to Reels isn’t open. Your draft stays on this device.":"Confirm rights to post · Reel posting for this draft is paused."}</Text>
 </View>;
}
