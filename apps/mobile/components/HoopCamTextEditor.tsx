import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {hoopCamStudioText} from "../../../lib/mobile-copy/hoopcam-studio-copy";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {hoopCamUnicodeAvailable,hoopCamRotationAvailable,hoopCamAdvancedOverlayAvailable} from "../src/native/highlightExport";
import {useRef,useState,type ReactNode} from "react";
import {View,Text,TextInput,Pressable,type GestureResponderEvent} from "react-native";
import {hoopCamTwoFingerEdit} from "../src/native/hoopCamTextGesture";
import {useHaptics} from "../src/native/haptics";
import {useEntryTheme} from "../src/theme";
import {cleanHoopCamOverlayText,rotateHoopCamText,HOOPCAM_INK,HOOPCAM_TEXT_SIZES,clampHoopCamTextPoint,type HoopCamFloatingText} from "../src/native/hoopCamEdit";

export function HoopCamTextEditor({width,height,busy,active=false,value,onChange,renderStudio}:{width:number;height:number;busy:boolean;active?:boolean;value:HoopCamFloatingText|undefined;onChange:(v:HoopCamFloatingText|undefined)=>void;renderStudio:(overlay:ReactNode,controls:ReactNode)=>ReactNode}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),haptic=useHaptics();
 const [moving,setMoving]=useState(true);
 const input=useRef<TextInput>(null);
 const editOnCanvas=()=>{if(!busy&&active)input.current?.focus();};
 const unicode=hoopCamUnicodeAvailable(),rotationAvailable=hoopCamRotationAvailable();
 const current:HoopCamFloatingText=value??{text:"",x:500,y:500,color:"white" as const,size:32 as const};
 function update(next:Partial<HoopCamFloatingText>){const v={...current,...next};onChange(v.text.trim()?v:undefined);}
 const gesture=useRef<{x:number;y:number;origin:HoopCamFloatingText;pair?:[{x:number;y:number},{x:number;y:number}]}|null>(null);
 function start(e:GestureResponderEvent){
  if(busy||!value||width<=0||height<=0)return;
  gesture.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY,origin:value};
 }
 function move(e:GestureResponderEvent){
  const active=gesture.current;
  if(busy||!moving||!value||!active||width<=0||height<=0)return;
  const touches=e.nativeEvent.touches;
  if(touches.length>=2){
   const pair=touches.slice(0,2).sort((a,b)=>Number(a.identifier)-Number(b.identifier))
    .map(point=>({x:point.pageX,y:point.pageY})) as [{x:number;y:number},{x:number;y:number}];
   if(!active.pair){
    gesture.current={...active,origin:value,pair};
    return;
   }
   const next=hoopCamTwoFingerEdit(active.pair,pair,active.origin.size,active.origin.rotation??0,rotationAvailable);
   if(next&&(next.size!==value.size||(next.rotation??value.rotation)!==value.rotation))update(next);
   return;
  }
  if(touches.length!==1)return;
  if(active.pair){
   gesture.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY,origin:value};
   return;
  }
  const x=active.origin.x+(e.nativeEvent.pageX-active.x)/width*1000;
  const y=active.origin.y+(e.nativeEvent.pageY-active.y)/height*1000;
  if(!Number.isFinite(x)||!Number.isFinite(y))return;
  const next=clampHoopCamTextPoint(x,y);
  if(next.x!==value.x||next.y!==value.y)update(next);
 }
 function finish(e:GestureResponderEvent){
  const active=gesture.current;
  gesture.current=null;
  if(!active||!value||busy)return;
  const changed=value.x!==active.origin.x||value.y!==active.origin.y||value.size!==active.origin.size||value.rotation!==active.origin.rotation;
  if(changed)haptic("tab");
  else if(!active.pair&&Math.hypot(e.nativeEvent.pageX-active.x,e.nativeEvent.pageY-active.y)<8)editOnCanvas();
 }
 return renderStudio(<>    {moving&&value?<View accessibilityLabel={ct("placement")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onMoveShouldSetResponder={()=>!busy} onResponderGrant={start} onResponderMove={move} onResponderRelease={finish} onResponderTerminate={()=>{gesture.current=null;}} onResponderTerminationRequest={()=>false}/>:<Pressable accessibilityRole="button" accessibilityLabel={ct("textLabel")} disabled={busy} onPress={editOnCanvas} style={{position:"absolute",left:0,top:0,width,height}}/>}</>,<View style={{gap:8}}><Text style={{color:t.muted}}>{ct(unicode?"unicodeNotice":"asciiNotice")}</Text>   <TextInput ref={input} autoFocus={active&&!value} accessibilityLabel={ct("textLabel")} editable={!busy} value={current.text} onChangeText={text=>update({text:cleanHoopCamOverlayText(text,unicode)})} maxLength={24} placeholder={ct("textLabel")} placeholderTextColor={t.muted} style={{padding:12,borderWidth:1,borderColor:t.border,borderRadius:10,color:t.foreground}}/>
   <Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>{gesture.current=null;setMoving(v=>!v);}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.accent}}><Text style={{color:t.foreground}}>{ct(moving?"donePosition":"dragPosition")}</Text></Pressable>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_INK.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.id+" text"} accessibilityState={{selected:current.color===c.id,disabled:busy||!value}} disabled={busy||!value} onPress={()=>update({color:c.id})} style={{width:42,height:42,borderRadius:21,backgroundColor:c.hex,borderWidth:current.color===c.id?4:1,borderColor:t.border}}/>)}</View>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_TEXT_SIZES.map((size,i)=><Pressable key={size} accessibilityRole="button" accessibilityState={{selected:current.size===size,disabled:busy||!value}} disabled={busy||!value} onPress={()=>update({size})} style={{padding:10,borderRadius:12,borderWidth:1,borderColor:current.size===size?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct((["small","medium","large"] as const)[i])}</Text></Pressable>)}</View>
   <View style={{flexDirection:"row",gap:6,flexWrap:"wrap"}}>{([{label:"left",dx:-50,dy:0},{label:"right",dx:50,dy:0},{label:"up",dx:0,dy:-50},{label:"down",dx:0,dy:50}] as const).map(d=><Pressable key={d.label} accessibilityRole="button" disabled={busy||!value} onPress={()=>update(clampHoopCamTextPoint(current.x+d.dx,current.y+d.dy))} style={{padding:10,borderWidth:1,borderRadius:10,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct(d.label)}</Text></Pressable>)}</View>
   {hoopCamAdvancedOverlayAvailable()?<View style={{flexDirection:"row",gap:6,flexWrap:"wrap"}}>{(["left","center","right"] as const).map(alignment=><Pressable key={alignment} accessibilityRole="button" accessibilityLabel={alignment==="center"?hoopCamStudioText(language,"center"):ct(alignment)} accessibilityState={{selected:(current.alignment??"center")===alignment}} disabled={busy||!value} onPress={()=>{update({alignment});haptic("tab");}} style={{minHeight:44,padding:10,borderRadius:10,borderWidth:1,borderColor:(current.alignment??"center")===alignment?t.accent:t.border}}><Text style={{color:t.foreground}}>{alignment==="center"?hoopCamStudioText(language,"center"):ct(alignment)}</Text></Pressable>)}</View>:null}
   {rotationAvailable?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{([-1,1] as const).map(step=><Pressable key={step} accessibilityRole="button" disabled={busy||!value} onPress={()=>update({rotation:rotateHoopCamText(current.rotation,step)})} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct(step===-1?"rotateLeft":"rotateRight")}</Text></Pressable>)}<Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>update({rotation:0})} style={{minHeight:44,padding:10,borderWidth:1,borderColor:t.border,borderRadius:10}}><Text style={{color:t.foreground}}>{ct("resetRotation")}</Text></Pressable></View>:null}
   <Pressable accessibilityRole="button" disabled={busy||!value} onPress={()=>{onChange(undefined);setMoving(false);}} style={{padding:10,borderRadius:12,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct("removeText")}</Text></Pressable>
</View>);
}
