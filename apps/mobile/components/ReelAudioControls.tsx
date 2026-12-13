import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {composerText,type FeedComposerKey} from "../../../lib/feed-composer-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import {View,Text,Pressable} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
export function ReelAudioControls({volume,onVolume,disabled,onMute,onRestore}:{volume:number;onVolume:(v:number)=>void;disabled:boolean;onMute?:()=>void;onRestore?:()=>void}){
 const {language}=useNativeLanguage(),ct=(key:FeedComposerKey)=>composerText(language,key);
 const t=useEntryTheme();
 return <View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
 <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>{ct("audio")}</Text>
 <Text style={{color:t.muted}}>Preview volume only. To remove audio from the actual video, export a silent copy when available.</Text>
 <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{[0,.25,.5,.75,1].map(v=><Pressable key={v} disabled={disabled} accessibilityRole="radio" accessibilityState={{checked:volume===v,disabled}} onPress={()=>onVolume(v)} style={{minHeight:44,padding:10,borderRadius:10,borderWidth:1,borderColor:volume===v?t.accent:t.border}}><Text style={{color:t.foreground}}>{v===0?ct("mute"):formatNativeNumber(language,v,{style:"percent"})}</Text></Pressable>)}</View>
 {onMute?<Button secondary disabled={disabled} onPress={onMute}>{ct("silent")}</Button>:null}
 {onRestore?<Button secondary disabled={disabled} onPress={onRestore}>{ct("restore")}</Button>:null}
 <Text style={{color:t.muted,fontSize:12}}>Use only audio you have rights to share. No music catalog is included.</Text>
 </View>;
}
