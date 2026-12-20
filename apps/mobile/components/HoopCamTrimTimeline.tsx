import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {createFramePreview} from "../src/native/framePreview";
import {StyleSheet,View,type GestureResponderEvent} from "react-native";
import {cameraEditorText} from "../../../lib/mobile-copy/camera-editor-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {useHaptics} from "../src/native/haptics";
import {formatNativeNumber} from "../src/native/languageFormat";
import {nativeFeatureText} from "../src/native/featureCopy";
import {parseHoopCamTrim,type HoopCamTrim} from "../src/native/hoopCamEdit";
import {cameraTimelineDrag,cameraTimelineDuration,cameraTimelinePoint,type TimelineCursor} from "../src/native/hoopCamTimeline";
import {useEntryTheme} from "../src/theme";

type TimelineSnapshot={trim:HoopCamTrim;playhead:number};
type Drag={kind:TimelineCursor;x:number;initial:TimelineSnapshot;width:number;duration:number};
type Props={
 durationSeconds:number;currentSeconds:number;start:string;end:string;busy:boolean;
 onTrimChange:(start:string,end:string)=>void;onSeek:(seconds:number)=>void;
};
const TIME_PADDING=24;
export function HoopCamTrimTimeline({durationSeconds,currentSeconds,start,end,busy,onTrimChange,onSeek}:Props){
 const t=useEntryTheme(),haptic=useHaptics(),{language}=useNativeLanguage(),[layout,setLayout]=useState(0);
 const [preview,setPreview]=useState<TimelineSnapshot|null>(null),drag=useRef<Drag|null>(null);
 const previewFrame=useMemo(()=>createFramePreview<TimelineSnapshot>(requestAnimationFrame,cancelAnimationFrame,setPreview),[]);
 const duration=cameraTimelineDuration(durationSeconds),width=Math.max(0,layout-TIME_PADDING*2);
 let trim:HoopCamTrim={startMs:0,endMs:duration};
 try{const parsed=parseHoopCamTrim(start,end);if(parsed&&parsed.endMs<=duration)trim=parsed;}catch{/* Existing typed values are validated before export. */}
 const snap=preview??{trim,playhead:cameraTimelinePoint(currentSeconds*1000,duration)};
 const disabled=busy||duration<500||width<=0;
 useLayoutEffect(()=>{if(drag.current&&(disabled||drag.current.duration!==duration||drag.current.width!==width)){previewFrame.cancel();drag.current=null;setPreview(null);}},[previewFrame,disabled,duration,width]);
 useEffect(()=>()=>previewFrame.cancel(),[previewFrame]);
 const x=(value:number)=>TIME_PADDING+(duration>0?value/duration*width:0);
 const names={start:cameraEditorText(language,"trimStart"),end:cameraEditorText(language,"trimEnd"),playhead:nativeFeatureText(language,"Playback progress")};
 const cursors=["start","end","playhead"] as const;
 function apply(kind:TimelineCursor,next:TimelineSnapshot){
  haptic("tab");
  if(kind==="playhead")onSeek(next.playhead/1000);
  else{onTrimChange(String(next.trim.startMs/1000),String(next.trim.endMs/1000));onSeek(next.trim[kind==="start"?"startMs":"endMs"]/1000);}
 }
 function update(e:GestureResponderEvent,finish=false){
  const state=drag.current;
  if(!state)return;
  if(disabled||duration!==state.duration||width!==state.width){previewFrame.cancel();drag.current=null;setPreview(null);return;}
  const next=cameraTimelineDrag(state.kind,e.nativeEvent.pageX-state.x,state.width,state.duration,state.initial.trim,state.initial.playhead);
  if(finish){previewFrame.cancel();drag.current=null;setPreview(null);apply(state.kind,next);}else previewFrame.queue(next);
 }
 return <View onLayout={event=>setLayout(event.nativeEvent.layout.width)} style={styles.surface}>
  <View pointerEvents="none" style={[styles.rail,{left:TIME_PADDING,right:TIME_PADDING,backgroundColor:t.border}]}/>
  <View pointerEvents="none" style={[styles.range,{left:x(snap.trim.startMs),width:Math.max(0,x(snap.trim.endMs)-x(snap.trim.startMs)),backgroundColor:t.accentSurface}]}/>
  {cursors.map(kind=>{
   const value=kind==="start"?snap.trim.startMs:kind==="end"?snap.trim.endMs:snap.playhead;
   const limits=kind==="start"?[0,Math.max(0,snap.trim.endMs-500)]:kind==="end"?[Math.min(duration,snap.trim.startMs+500),duration]:[0,duration];
   return <View key={kind} accessible={!disabled} accessibilityRole="adjustable" accessibilityLabel={names[kind]}
    accessibilityValue={{min:Math.ceil(limits[0]),max:Math.floor(limits[1]),now:value,text:formatNativeNumber(language,value/1000,{maximumFractionDigits:2,style:"unit",unit:"second"})}}
    accessibilityActions={[{name:"increment"},{name:"decrement"}]}
    onAccessibilityAction={event=>{if(!disabled){const delta=event.nativeEvent.actionName==="increment"?250:-250;apply(kind,cameraTimelineDrag(kind,delta*width/duration,width,duration,snap.trim,snap.playhead));}}}
    onStartShouldSetResponder={()=>!disabled}
    onResponderGrant={event=>{previewFrame.cancel();drag.current={kind,x:event.nativeEvent.pageX,initial:snap,width,duration};}}
    onResponderMove={event=>update(event)} onResponderRelease={event=>update(event,true)}
    onResponderTerminate={()=>{previewFrame.cancel();drag.current=null;setPreview(null);}}
    style={[styles.touch,{left:x(value)-22,top:kind==="playhead"?44:0}]}>
    <View pointerEvents="none" style={{width:kind==="playhead"?12:8,height:kind==="playhead"?12:22,borderRadius:kind==="playhead"?6:4,backgroundColor:kind==="playhead"?t.foreground:t.accent}}/>
   </View>;
  })}
 </View>;
}
const styles=StyleSheet.create({
 surface:{height:88,direction:"ltr"},
 rail:{position:"absolute",top:19,height:6,borderRadius:3},
 range:{position:"absolute",top:16,height:12,borderRadius:5},
 touch:{position:"absolute",width:44,height:44,alignItems:"center",justifyContent:"center"},
});
