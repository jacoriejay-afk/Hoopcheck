import {formatNativeNumber} from "../src/native/languageFormat";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {useCallback,useRef,useState} from "react";
import {View,Text,Pressable,type GestureResponderEvent,useWindowDimensions} from "react-native";
import Svg,{Polyline} from "react-native-svg";
import {FeedVideo} from "./FeedVideo";
import {useEntryTheme} from "../src/theme";
import {HOOPCAM_INK,HOOPCAM_MAX_POINTS,HOOPCAM_MAX_STROKES,hoopCamPoint,type HoopCamStroke} from "../src/native/hoopCamEdit";

export function HoopCamDrawingEditor({uri,busy,strokes,onChange}:{uri:string;busy:boolean;strokes:HoopCamStroke[];onChange:(value:HoopCamStroke[])=>void}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),{width:screen}=useWindowDimensions(),width=Math.min(240,Math.max(120,screen-100)),height=width*16/9;
 const [expanded,setExpanded]=useState(false),[drawing,setDrawing]=useState(false),[color,setColor]=useState<HoopCamStroke["color"]>("orange"),[active,setActive]=useState<HoopCamStroke|null>(null);
 const current=useRef<HoopCamStroke|null>(null);
 const [error,setError]=useState(false);
 const failure=useCallback(()=>setError(true),[]);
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
 return <View style={{gap:8}}>
  <Pressable accessibilityRole="button" accessibilityState={{expanded,disabled:busy}} disabled={busy} onPress={()=>{cancel();setExpanded(v=>!v);setDrawing(false);}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground,fontWeight:"800"}}>{ct(expanded?"closeDrawing":"draw")} · {ct("strokeCount").replace("{count}",formatNativeNumber(language,strokes.length))}</Text></Pressable>
  {expanded?<View style={{gap:8}}>
   <View style={{width,height,alignSelf:"center",backgroundColor:"#111",overflow:"hidden"}}>
    <FeedVideo uri={uri} enabled loop={false} editingOverlay onFailure={failure} height={height}/>
    <View pointerEvents="none" style={{position:"absolute",left:0,top:0,width,height}}><Svg width={width} height={height} viewBox="0 0 720 1280">
     {[...strokes,...(active?[active]:[])].map((stroke,i)=><Polyline key={i} points={stroke.points.map(p=>(p.x*.72)+","+(p.y*1.28)).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===stroke.color)?.hex??"#fff"} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" fill="none"/>)}
    </Svg></View>
    {drawing?<View accessibilityLabel={ct("drawingSurface")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onMoveShouldSetResponder={()=>!busy} onResponderGrant={e=>start(e)} onResponderMove={e=>move(e)} onResponderRelease={()=>finish()} onResponderTerminate={()=>cancel()} onResponderTerminationRequest={()=>false}/>:null}
   </View>
   {error?<Text style={{color:t.muted}}>{ct("previewError")}</Text>:null}
   <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{cancel();setDrawing(v=>!v);}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.accent}}><Text style={{color:t.foreground}}>{ct(drawing?"pauseDrawing":"enableDrawing")}</Text></Pressable>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_INK.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.id+" ink"} accessibilityState={{selected:color===c.id,disabled:busy}} disabled={busy} onPress={()=>setColor(c.id)} style={{width:42,height:42,borderRadius:21,backgroundColor:c.hex,borderWidth:color===c.id?4:1,borderColor:color===c.id?t.accent:t.border}}/>)}</View>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{[{label:"Undo",action:()=>onChange(strokes.slice(0,-1))},{label:"Clear drawing",action:()=>onChange([])}].map(item=><Pressable key={item.label} accessibilityRole="button" disabled={busy||!strokes.length} onPress={()=>{cancel();item.action();}} style={{padding:12,borderRadius:10,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{item.label==="Clear drawing"?ct("clearDrawing"):ct("undoDrawing")}</Text></Pressable>)}</View>
   <Text style={{color:t.muted}}>Up to {HOOPCAM_MAX_STROKES} strokes. Marks stay on the entire clip; branding is rendered above them. Render to preview the final result.</Text>
  </View>:null}
 </View>;
}
