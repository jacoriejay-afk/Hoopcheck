import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {hoopCamUnicodeAvailable,hoopCamRotationAvailable} from "../src/native/highlightExport";
import {useState,type ReactNode} from "react";
import {View,Text,TextInput,Pressable,type GestureResponderEvent} from "react-native";
import {useEntryTheme} from "../src/theme";
import {cleanHoopCamOverlayText,rotateHoopCamText,HOOPCAM_INK,HOOPCAM_TEXT_SIZES,clampHoopCamTextPoint,hoopCamPoint,type HoopCamFloatingText} from "../src/native/hoopCamEdit";

export function HoopCamTextEditor({width,height,busy,value,onChange,renderStudio}:{width:number;height:number;busy:boolean;value:HoopCamFloatingText|undefined;onChange:(v:HoopCamFloatingText|undefined)=>void;renderStudio:(overlay:ReactNode,controls:ReactNode)=>ReactNode}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme();
 const [moving,setMoving]=useState(true);
 const unicode=hoopCamUnicodeAvailable(),rotationAvailable=hoopCamRotationAvailable();
 const current:HoopCamFloatingText=value??{text:"",x:500,y:500,color:"white" as const,size:32 as const};
 function update(next:Partial<HoopCamFloatingText>){const v={...current,...next};onChange(v.text.trim()?v:undefined);}
 function move(e:GestureResponderEvent){if(busy||!moving||!value)return;const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height);update(clampHoopCamTextPoint(p.x,p.y));}
 return renderStudio(<>    {moving&&value?<View accessibilityLabel={ct("placement")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onMoveShouldSetResponder={()=>!busy} onResponderGrant={e=>move(e)} onResponderMove={e=>move(e)} onResponderTerminationRequest={()=>false}/>:null}</>,<View style={{gap:8}}><Text style={{color:t.muted}}>{ct(unicode?"unicodeNotice":"asciiNotice")}</Text>   <TextInput accessibilityLabel={ct("textLabel")} editable={!busy} value={current.text} onChangeText={text=>update({text:cleanHoopCamOverlayText(text,unicode)})} maxLength={24} placeholder={ct("textLabel")} placeholderTextColor={t.muted} style={{padding:12,borderWidth:1,borderColor:t.border,borderRadius:10,color:t.foreground}}/>
   <Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>setMoving(v=>!v)} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.accent}}><Text style={{color:t.foreground}}>{ct(moving?"donePosition":"dragPosition")}</Text></Pressable>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_INK.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.id+" text"} accessibilityState={{selected:current.color===c.id,disabled:busy||!value}} disabled={busy||!value} onPress={()=>update({color:c.id})} style={{width:42,height:42,borderRadius:21,backgroundColor:c.hex,borderWidth:current.color===c.id?4:1,borderColor:t.border}}/>)}</View>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_TEXT_SIZES.map((size,i)=><Pressable key={size} accessibilityRole="button" accessibilityState={{selected:current.size===size,disabled:busy||!value}} disabled={busy||!value} onPress={()=>update({size})} style={{padding:10,borderRadius:12,borderWidth:1,borderColor:current.size===size?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct((["small","medium","large"] as const)[i])}</Text></Pressable>)}</View>
   <View style={{flexDirection:"row",gap:6,flexWrap:"wrap"}}>{([{label:"left",dx:-50,dy:0},{label:"right",dx:50,dy:0},{label:"up",dx:0,dy:-50},{label:"down",dx:0,dy:50}] as const).map(d=><Pressable key={d.label} accessibilityRole="button" disabled={busy||!value} onPress={()=>update(clampHoopCamTextPoint(current.x+d.dx,current.y+d.dy))} style={{padding:10,borderWidth:1,borderRadius:10,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct(d.label)}</Text></Pressable>)}</View>
   {rotationAvailable?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{([-1,1] as const).map(step=><Pressable key={step} accessibilityRole="button" disabled={busy||!value} onPress={()=>update({rotation:rotateHoopCamText(current.rotation,step)})} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct(step===-1?"rotateLeft":"rotateRight")}</Text></Pressable>)}<Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>update({rotation:0})} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct("resetRotation")}</Text></Pressable></View>:null}
   <Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>{onChange(undefined);setMoving(false);}} style={{padding:10,borderRadius:12,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct("removeText")}</Text></Pressable>
</View>);
}
