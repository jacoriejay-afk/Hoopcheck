import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {useEffect,useState} from "react";
import {AppState,View,Text,Pressable,useWindowDimensions,type GestureResponderEvent} from "react-native";
import {VideoView,useVideoPlayer} from "expo-video";
import {useEntryTheme} from "../src/theme";
import {hoopCamPoint,type HoopCamPoint} from "../src/native/hoopCamEdit";
const labels=["spotlightStart","middle","spotlightEnd"] as const;
const defaultPoint={x:500,y:500};
function SpotlightCanvas({uri,busy,value,onChange}:{uri:string;busy:boolean;value:HoopCamPoint[]|undefined;onChange:(value:HoopCamPoint[]|undefined)=>void}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),{width:screen}=useWindowDimensions(),width=Math.min(240,Math.max(120,screen-100)),height=width*16/9;
 const [index,setIndex]=useState(0),[points,setPoints]=useState<(HoopCamPoint|null)[]>(()=>value??[null,null,null]),[duration,setDuration]=useState(0);
 const player=useVideoPlayer(uri,p=>{p.muted=true;});
 useEffect(()=>{if(Number.isFinite(player.duration)&&player.duration>0)setDuration(player.duration);const s=player.addListener("sourceLoad",event=>{setDuration(event.duration);player.pause();});const a=AppState.addEventListener("change",state=>{if(state!=="active")player.pause();});return()=>{s.remove();a.remove();player.pause();};},[player]);
 function select(i:number){setIndex(i);player.pause();if(duration>0){ // Imperative native player.
 // eslint-disable-next-line react-hooks/immutability
 player.currentTime=Math.min(Math.max(0,duration-.05),duration*i/2);
 }}
 function mark(e:GestureResponderEvent){if(busy||duration<=0)return;const raw=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height);const p={x:Math.max(100,Math.min(900,raw.x)),y:Math.max(100,Math.min(900,raw.y))};setPoints(old=>old.map((v,i)=>i===index?p:v));}
 const p=points[index]??defaultPoint;
 return <View style={{gap:8}}>
  <Text style={{color:t.muted}}>{ct("spotlightGuide")}</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{labels.map((label,i)=><Pressable key={label} accessibilityRole="button" disabled={busy} accessibilityState={{selected:index===i}} onPress={()=>select(i)} style={{padding:10,borderWidth:1,borderRadius:12,borderColor:index===i?t.accent:t.border}}><Text style={{color:t.foreground}}>{ct(label)}{points[i]?" ✓":""}</Text></Pressable>)}</View>
  <View style={{width,height,alignSelf:"center",backgroundColor:"#111",overflow:"hidden"}}>
   <VideoView player={player} style={{width,height}} contentFit="contain" surfaceType="textureView" nativeControls={false} />
   {points[index]?<View pointerEvents="none" style={{position:"absolute",width:width*.2,height:width*.2,borderRadius:width*.1,borderWidth:3,borderColor:"#FF6B21",left:p.x/1000*width-width*.1,top:p.y/1000*height-width*.1}}/>:null}
   <View accessibilityLabel={ct("markPlayer")} style={{position:"absolute",left:0,top:0,width,height}} onStartShouldSetResponder={()=>!busy} onResponderGrant={mark}/>
  </View>
  <Pressable accessibilityRole="button" disabled={busy||points.some(v=>!v)} onPress={()=>onChange(points.filter((v):v is HoopCamPoint=>v!==null))} style={{padding:12,borderWidth:1,borderColor:t.accent,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"800"}}>{ct("applySpotlight")}</Text></Pressable>
  <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setPoints([null,null,null]);onChange(undefined);}} style={{padding:10,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground}}>{ct("removeSpotlight")}</Text></Pressable>
  {value?<Text style={{color:t.muted}}>{ct("spotlightApplied")}</Text>:null}
 </View>;
}
export function HoopCamSpotlightEditor(props:{uri:string;busy:boolean;value:HoopCamPoint[]|undefined;onChange:(value:HoopCamPoint[]|undefined)=>void}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),[expanded,setExpanded]=useState(false);
 return <View style={{gap:8}}><Pressable accessibilityRole="button" disabled={props.busy} accessibilityState={{expanded}} onPress={()=>setExpanded(v=>!v)} style={{padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"800"}}>{ct(expanded?"closeSpotlight":"playerSpotlight")}{props.value?" ✓":""}</Text></Pressable>{expanded?<SpotlightCanvas {...props}/>:null}</View>;
}
