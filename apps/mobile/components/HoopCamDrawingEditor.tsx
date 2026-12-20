import {formatNativeNumber} from "../src/native/languageFormat";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {createFramePreview} from "../src/native/framePreview";
import {View,Text,Pressable,type GestureResponderEvent} from "react-native";
import Svg,{Polyline} from "react-native-svg";
import {useHaptics} from "../src/native/haptics";
import {nativeFeatureText} from "../src/native/featureCopy";
import {useEntryTheme} from "../src/theme";
import {HOOPCAM_INK,HOOPCAM_MAX_POINTS,HOOPCAM_MAX_STROKES,hoopCamPoint,type HoopCamStroke} from "../src/native/hoopCamEdit";

export function HoopCamDrawingEditor({width,height,busy,enabled=true,strokes,onChange,renderStudio}:{width:number;height:number;busy:boolean;enabled?:boolean;strokes:HoopCamStroke[];onChange:(value:HoopCamStroke[])=>void;renderStudio:(overlay:ReactNode,controls:ReactNode)=>ReactNode}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),haptic=useHaptics();
 const [redo,setRedo]=useState<HoopCamStroke[][]>([]);
 const [drawing,setDrawing]=useState(true),[color,setColor]=useState<HoopCamStroke["color"]>("orange"),[active,setActive]=useState<HoopCamStroke|null>(null);
 const current=useRef<HoopCamStroke|null>(null);
 const preview=useMemo(()=>createFramePreview<HoopCamStroke>(requestAnimationFrame,cancelAnimationFrame,setActive),[]);
 const completed=useMemo(()=>strokes.map((stroke,i)=><Polyline key={i} points={stroke.points.map(p=>(p.x*.72)+","+(p.y*1.28)).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===stroke.color)?.hex??"#fff"} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" fill="none"/>),[strokes]);
 useLayoutEffect(()=>{preview.cancel();current.current=null;setActive(null);},[preview,enabled,busy,width,height]);
 useEffect(()=>()=>preview.cancel(),[preview]);

 function start(e:GestureResponderEvent){
  if(busy||!enabled||!drawing||width<=0||height<=0||strokes.length>=HOOPCAM_MAX_STROKES)return;
  const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height);
  const next={color,points:[p]};preview.cancel();current.current=next;setActive(next);
 }
 function move(e:GestureResponderEvent){
  const stroke=current.current;if(!stroke||busy||!enabled||stroke.points.length>=HOOPCAM_MAX_POINTS)return;
  const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height),last=stroke.points[stroke.points.length-1];
  if(Math.hypot(p.x-last.x,p.y-last.y)<4)return;
  const next={...stroke,points:[...stroke.points,p]};current.current=next;preview.queue(next);
 }
 function finish(){
  const stroke=current.current;preview.cancel();current.current=null;setActive(null);
  if(enabled&&!busy&&stroke&&stroke.points.length>=2&&strokes.length<HOOPCAM_MAX_STROKES){setRedo([]);onChange([...strokes,stroke]);}
 }
 function cancel(){preview.cancel();current.current=null;setActive(null);}
 return renderStudio(<>    <View pointerEvents="none" style={{position:"absolute",left:0,top:0,width,height}}><Svg width={width} height={height} viewBox="0 0 720 1280">
     {completed}
     {active?<Polyline points={active.points.map(p=>(p.x*.72)+","+(p.y*1.28)).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===active.color)?.hex??"#fff"} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" fill="none"/>:null}
    </Svg></View>
    {drawing?<View accessibilityLabel={ct("drawingSurface")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onMoveShouldSetResponder={()=>!busy} onResponderGrant={e=>start(e)} onResponderMove={e=>move(e)} onResponderRelease={()=>finish()} onResponderTerminate={()=>cancel()} onResponderTerminationRequest={()=>false}/>:null}</>,<View style={{gap:8}}>   <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{cancel();setDrawing(v=>!v);}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.accent}}><Text style={{color:t.foreground}}>{ct(drawing?"pauseDrawing":"enableDrawing")}</Text></Pressable>
   <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{HOOPCAM_INK.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.id+" ink"} accessibilityState={{selected:color===c.id,disabled:busy}} disabled={busy} onPress={()=>setColor(c.id)} style={{width:42,height:42,borderRadius:21,backgroundColor:c.hex,borderWidth:color===c.id?4:1,borderColor:color===c.id?t.accent:t.border}}/>)}</View>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
    <Pressable accessibilityRole="button" disabled={busy||!strokes.length} onPress={()=>{
     cancel();haptic("tab");setRedo(old=>[strokes,...old].slice(0,HOOPCAM_MAX_STROKES));onChange(strokes.slice(0,-1));
    }} style={{minHeight:44,padding:12,borderRadius:10,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct("undoDrawing")}</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy||!redo.length} onPress={()=>{
     if(!redo[0])return;cancel();haptic("tab");onChange(redo[0]);setRedo(old=>old.slice(1));
    }} style={{minHeight:44,padding:12,borderRadius:10,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{nativeFeatureText(language,"Redo")}</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy||!strokes.length} onPress={()=>{
     cancel();haptic("tab");setRedo([strokes]);onChange([]);
    }} style={{minHeight:44,padding:12,borderRadius:10,borderWidth:1,borderColor:t.border}}><Text style={{color:t.foreground}}>{ct("clearDrawing")}</Text></Pressable>
   </View>
   <Text style={{color:t.muted}}>{ct("strokeCount").replace("{count}",formatNativeNumber(language,strokes.length))}</Text></View>);
}
