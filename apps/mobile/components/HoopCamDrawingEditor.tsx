import {formatNativeNumber} from "../src/native/languageFormat";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {useRef,useState,type ReactNode} from "react";
import {View,Text,Pressable,type GestureResponderEvent} from "react-native";
import Svg,{Polyline} from "react-native-svg";
import {useEntryTheme} from "../src/theme";
import {HOOPCAM_INK,HOOPCAM_MAX_POINTS,HOOPCAM_MAX_STROKES,hoopCamPoint,type HoopCamStroke} from "../src/native/hoopCamEdit";

export function HoopCamDrawingEditor({width,height,busy,strokes,onChange,renderStudio}:{width:number;height:number;busy:boolean;strokes:HoopCamStroke[];onChange:(value:HoopCamStroke[])=>void;renderStudio:(overlay:ReactNode,controls:ReactNode)=>ReactNode}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme();
 const [drawing,setDrawing]=useState(true),[color,setColor]=useState<HoopCamStroke["color"]>("orange"),[active,setActive]=useState<HoopCamStroke|null>(null);
 const current=useRef<HoopCamStroke|null>(null);

 function start(e:GestureResponderEvent){
  if(busy||!drawing||strokes.length>=HOOPCAM_MAX_STROKES)return;
  const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height);
  const next={color,points:[p]};current.current=next;setActive(next);
 }
 function move(e:GestureResponderEvent){
  const stroke=current.current;if(!stroke||busy||stroke.points.length>=HOOPCAM_MAX_POINTS)return;
  const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height),last=stroke.points[stroke.points.length-1];
  if(Math.hypot(p.x-last.x,p.y-last.y)<4)return;
  const next={...stroke,points:[...stroke.points,p]};current.current=next;setActive(next);
 }
 function finish(){
  const stroke=current.current;current.current=null;setActive(null);
  if(!busy&&stroke&&stroke.points.length>=2&&strokes.length<HOOPCAM_MAX_STROKES)onChange([...strokes,stroke]);
 }
 function cancel(){current.current=null;setActive(null);}
 return renderStudio(<>    <View pointerEvents="none" style={{position:"absolute",left:0,top:0,width,height}}><Svg width={width} height={height} viewBox="0 0 720 1280">
     {[...strokes,...(active?[active]:[])].map((stroke,i)=><Polyline key={i} points={stroke.points.map(p=>(p.x*.72)+","+(p.y*1.28)).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===stroke.color)?.hex??"#fff"} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" fill="none"/>)}
    </Svg></View>
    {drawing?<View accessibilityLabel={ct("drawingSurface")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onMoveShouldSetResponder={()=>!busy} onResponderGrant={e=>start(e)} onResponderMove={e=>move(e)} onResponderRelease={()=>finish()} onResponderTerminate={()=>cancel()} onResponderTerminationRequest={()=>false}/>:null}</>,<View style={{gap:8}}>   <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{cancel();setDrawing(v=>!v);}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.accent}}><Text style={{color:t.foreground}}>{ct(drawing?"pauseDrawing":"enableDrawing")}</Text></Pressable>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_INK.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.id+" ink"} accessibilityState={{selected:color===c.id,disabled:busy}} disabled={busy} onPress={()=>setColor(c.id)} style={{width:42,height:42,borderRadius:21,backgroundColor:c.hex,borderWidth:color===c.id?4:1,borderColor:color===c.id?t.accent:t.border}}/>)}</View>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{[{label:"Undo",action:()=>onChange(strokes.slice(0,-1))},{label:"Clear drawing",action:()=>onChange([])}].map(item=><Pressable key={item.label} accessibilityRole="button" disabled={busy||!strokes.length} onPress={()=>{cancel();item.action();}} style={{padding:12,borderRadius:10,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{item.label==="Clear drawing"?ct("clearDrawing"):ct("undoDrawing")}</Text></Pressable>)}</View>
   <Text style={{color:t.muted}}>{ct("strokeCount").replace("{count}",formatNativeNumber(language,strokes.length))}</Text></View>);
}
