import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {useState,type ReactNode} from "react";
import {View,Text,Pressable,type GestureResponderEvent} from "react-native";
import {useEntryTheme} from "../src/theme";
import {hoopCamPoint,type HoopCamPoint} from "../src/native/hoopCamEdit";
const labels=["spotlightStart","middle","spotlightEnd"] as const;
const defaultPoint={x:500,y:500};
export function HoopCamSpotlightEditor({width,height,duration,seek,busy,value,onChange,renderStudio}:{width:number;height:number;duration:number;seek:(seconds:number)=>void;busy:boolean;value:HoopCamPoint[]|undefined;onChange:(value:HoopCamPoint[]|undefined)=>void;renderStudio:(overlay:ReactNode,controls:ReactNode)=>ReactNode}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme();
 const [index,setIndex]=useState(0),[points,setPoints]=useState<(HoopCamPoint|null)[]>(()=>value??[null,null,null]);
 function select(i:number){setIndex(i);if(duration>0)seek(Math.min(Math.max(0,duration-.05),duration*i/2));}
 function mark(e:GestureResponderEvent){if(busy||duration<=0)return;const raw=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height);const p={x:Math.max(100,Math.min(900,raw.x)),y:Math.max(100,Math.min(900,raw.y))};setPoints(old=>old.map((v,i)=>i===index?p:v));}
 const p=points[index]??defaultPoint;
 return renderStudio(<>   {points[index]?<View pointerEvents="none" style={{position:"absolute",width:width*.2,height:width*.2,borderRadius:width*.1,borderWidth:3,borderColor:"#FF6B21",left:p.x/1000*width-width*.1,top:p.y/1000*height-width*.1}}/>:null}
   <View accessibilityLabel={ct("markPlayer")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onResponderGrant={mark}/></>,<View style={{gap:8}}>
  <Text style={{color:t.muted}}>{ct("spotlightGuide")}</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{labels.map((label,i)=><Pressable key={label} accessibilityRole="button" disabled={busy} accessibilityState={{selected:index===i}} onPress={()=>select(i)} style={{padding:10,borderWidth:1,borderRadius:12,borderColor:index===i?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct(label)}{points[i]?" ✓":""}</Text></Pressable>)}</View>
  <Pressable accessibilityRole="button" disabled={busy||points.some(v=>!v)} onPress={()=>onChange(points.filter((v):v is HoopCamPoint=>v!==null))} style={{padding:12,borderWidth:1,borderColor:t.accent,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"800"}}>{ct("applySpotlight")}</Text></Pressable>
  <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setPoints([null,null,null]);onChange(undefined);}} style={{padding:10,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground}}>{ct("removeSpotlight")}</Text></Pressable>
  {value?<Text style={{color:t.muted}}>{ct("spotlightApplied")}</Text>:null}</View>);
}
