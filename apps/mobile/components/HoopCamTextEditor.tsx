import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/camera-editor-copy";
import {hoopCamUnicodeAvailable,hoopCamRotationAvailable} from "../src/native/highlightExport";
import {useCallback,useState} from "react";
import {View,Text,TextInput,Pressable,useWindowDimensions,type GestureResponderEvent} from "react-native";
import {FeedVideo} from "./FeedVideo";
import {useEntryTheme} from "../src/theme";
import {cleanHoopCamOverlayText,rotateHoopCamText,HOOPCAM_INK,HOOPCAM_TEXT_SIZES,clampHoopCamTextPoint,hoopCamPoint,type HoopCamFloatingText} from "../src/native/hoopCamEdit";

export function HoopCamTextEditor({uri,busy,value,onChange}:{uri:string;busy:boolean;value:HoopCamFloatingText|undefined;onChange:(v:HoopCamFloatingText|undefined)=>void}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),{width:screen}=useWindowDimensions(),width=Math.min(240,Math.max(120,screen-100)),height=width*16/9;
 const [expanded,setExpanded]=useState(false),[moving,setMoving]=useState(false),[error,setError]=useState(false);
 const failure=useCallback(()=>setError(true),[]);
 const unicode=hoopCamUnicodeAvailable(),rotationAvailable=hoopCamRotationAvailable();
 const current:HoopCamFloatingText=value??{text:"",x:500,y:500,color:"white" as const,size:32 as const};
 function update(next:Partial<HoopCamFloatingText>){const v={...current,...next};onChange(v.text.trim()?v:undefined);}
 function move(e:GestureResponderEvent){if(busy||!moving||!value)return;const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height);update(clampHoopCamTextPoint(p.x,p.y));}
 const ink=HOOPCAM_INK.find(c=>c.id===current.color)?.hex??"#fff";
 return <View style={{gap:8}}>
  <Pressable accessibilityRole="button" accessibilityState={{expanded,disabled:busy}} disabled={busy} onPress={()=>{setExpanded(v=>!v);setMoving(false);}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground,fontWeight:"800"}}>{ct(expanded?"closeText":"addText")}{value?" · "+ct("textAdded"):""}</Text></Pressable>
  {expanded?<View style={{gap:8}}>
   <Text style={{color:t.muted}}>{ct(unicode?"unicodeNotice":"asciiNotice")}</Text>
   <TextInput accessibilityLabel={ct("textLabel")} editable={!busy} value={current.text} onChangeText={text=>update({text:cleanHoopCamOverlayText(text,unicode)})} maxLength={24} placeholder={ct("textLabel")} placeholderTextColor={t.muted} style={{padding:12,borderWidth:1,borderColor:t.border,borderRadius:10,color:t.foreground}}/>
   <View style={{width,height,alignSelf:"center",overflow:"hidden",backgroundColor:"#111"}}>
    <FeedVideo uri={uri} enabled loop={false} onFailure={failure} height={height}/>
    {value?<View pointerEvents="none" style={{position:"absolute",left:(value.x/1000-.25)*width,top:value.y/1000*height-40*width/720,width:width/2,height:80*width/720,backgroundColor:"#000d",borderRadius:4,alignItems:"center",justifyContent:"center",transform:[{rotate:`${value.rotation??0}deg`}]}}><Text numberOfLines={1} style={{color:ink,textAlign:"center",fontSize:Math.min(value.size,332/Math.max(1,value.text.length))*width/720}}>{value.text}</Text></View>:null}
    {moving&&value?<View accessibilityLabel={ct("placement")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onMoveShouldSetResponder={()=>!busy} onResponderGrant={e=>move(e)} onResponderMove={e=>move(e)} onResponderTerminationRequest={()=>false}/>:null}
   </View>
   {error?<Text style={{color:t.muted}}>{ct("previewError")}</Text>:null}
   <Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>setMoving(v=>!v)} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.accent}}><Text style={{color:t.foreground}}>{ct(moving?"donePosition":"dragPosition")}</Text></Pressable>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_INK.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.id+" text"} accessibilityState={{selected:current.color===c.id,disabled:busy||!value}} disabled={busy||!value} onPress={()=>update({color:c.id})} style={{width:42,height:42,borderRadius:21,backgroundColor:c.hex,borderWidth:current.color===c.id?4:1,borderColor:t.border}}/>)}</View>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_TEXT_SIZES.map((size,i)=><Pressable key={size} accessibilityRole="button" accessibilityState={{selected:current.size===size,disabled:busy||!value}} disabled={busy||!value} onPress={()=>update({size})} style={{padding:10,borderRadius:12,borderWidth:1,borderColor:current.size===size?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct((["small","medium","large"] as const)[i])}</Text></Pressable>)}</View>
   <View style={{flexDirection:"row",gap:6,flexWrap:"wrap"}}>{([{label:"left",dx:-50,dy:0},{label:"right",dx:50,dy:0},{label:"up",dx:0,dy:-50},{label:"down",dx:0,dy:50}] as const).map(d=><Pressable key={d.label} accessibilityRole="button" disabled={busy||!value} onPress={()=>update(clampHoopCamTextPoint(current.x+d.dx,current.y+d.dy))} style={{padding:10,borderWidth:1,borderRadius:10,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct(d.label)}</Text></Pressable>)}</View>
   {rotationAvailable?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{([-1,1] as const).map(step=><Pressable key={step} accessibilityRole="button" disabled={busy||!value} onPress={()=>update({rotation:rotateHoopCamText(current.rotation,step)})} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct(step===-1?"rotateLeft":"rotateRight")}</Text></Pressable>)}<Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>update({rotation:0})} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct("resetRotation")}</Text></Pressable></View>:null}
   <Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>{onChange(undefined);setMoving(false);}} style={{padding:10,borderRadius:12,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct("removeText")}</Text></Pressable>
   <Text style={{color:t.muted}}>One text overlay, up to 24 characters. Text remains in place throughout the clip. Render to check the final placement.</Text>
  </View>:null}
 </View>;
}
