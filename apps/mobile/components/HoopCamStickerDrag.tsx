import {useRef} from "react";
import {View,type GestureResponderEvent} from "react-native";
import {freeStickerPosition,hoopCamStickerFrame,type HoopCamSticker} from "../src/native/hoopCamEdit";
import {useHaptics} from "../src/native/haptics";
export function HoopCamStickerDrag({width,height,value,busy,onChange}:{width:number;height:number;value:HoopCamSticker;busy:boolean;onChange:(value:HoopCamSticker)=>void}){
 const haptic=useHaptics(),gesture=useRef<{x:number;y:number;px:number;py:number}|null>(null);
 function start(e:GestureResponderEvent){const f=hoopCamStickerFrame(value.position);gesture.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY,px:(f.x+168)*1000/720,py:(f.y+42)*1000/1280};}
 function move(e:GestureResponderEvent){const g=gesture.current;if(!g||busy||width<=0||height<=0)return;const position=freeStickerPosition(g.px+(e.nativeEvent.pageX-g.x)/width*1000,g.py+(e.nativeEvent.pageY-g.y)/height*1000);if(position!==value.position)onChange({...value,position});}
 return <View accessibilityLabel="Drag sticker" style={{position:"absolute",top:0,left:0,width,height}} onStartShouldSetResponder={()=>!busy} onMoveShouldSetResponder={()=>!busy} onResponderGrant={start} onResponderMove={move} onResponderRelease={()=>{gesture.current=null;haptic("tab");}} onResponderTerminate={()=>{gesture.current=null;}}/>;
}
