import {useMemo} from "react";
import {View,Text,StyleSheet} from "react-native";
import Svg,{Polyline} from "react-native-svg";
import {HOOPCAM_INK,HOOPCAM_STICKERS,HOOPCAM_EMOJI_STICKERS,HOOPCAM_PREVIEW_TINTS,hoopCamStickerFrame,hoopCamTextFrame,hoopCamTitle,type HoopCamPreset,type HoopCamFloatingText,type HoopCamFilter,type HoopCamSticker,type HoopCamStroke} from "../src/native/hoopCamEdit";
/** Layout preview only; final rendered media remains the authority for typography and timing. */
export function HoopCamTextLayer({value,width}:{value:HoopCamFloatingText;width:number}){
 const frame=hoopCamTextFrame(value),scale=width/720,ink=HOOPCAM_INK.find(c=>c.id===value.color)?.hex??"#fff";
 return <View pointerEvents="none" style={{position:"absolute",left:frame.x*scale,top:frame.y*scale,width:frame.width*scale,height:frame.height*scale,borderRadius:12*scale,backgroundColor:"rgba(0,0,0,0.82)",paddingHorizontal:12*scale,alignItems:"center",justifyContent:"center",transform:[{rotate:`${frame.rotation}deg`}]}}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.15} style={{width:"100%",color:ink,textAlign:value.alignment??"center",fontSize:frame.fontSize*scale}}>{value.text}</Text></View>;
}
export function HoopCamPreviewLayers({width,filter,sticker,drawing,floatingText,preset,caption}:{width:number;filter:HoopCamFilter;sticker?:HoopCamSticker;drawing:HoopCamStroke[];floatingText?:HoopCamFloatingText;preset:HoopCamPreset;caption:string}){
 const scale=width/720,height=1280*scale,frame=sticker?hoopCamStickerFrame(sticker.position):null;
 const completed=useMemo(()=>drawing.map((stroke,i)=><Polyline key={i} points={stroke.points.map(p=>(p.x*.72)+","+(p.y*1.28)).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===stroke.color)?.hex??"#fff"} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" fill="none"/>),[drawing]);
 return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
  {filter!=="original"?<View style={[StyleSheet.absoluteFill,{backgroundColor:HOOPCAM_PREVIEW_TINTS[filter]}]}/>:null}
  {drawing.length?<Svg width={width} height={height} viewBox="0 0 720 1280" style={StyleSheet.absoluteFill}>{completed}</Svg>:null}
  {floatingText?<HoopCamTextLayer width={width} value={floatingText}/>:null}
  {sticker&&frame?<View style={{position:"absolute",left:frame.x*scale,top:frame.y*scale,width:frame.width*scale,height:frame.height*scale,borderRadius:20*scale,borderWidth:3*scale,borderColor:"#fff",backgroundColor:"#c84b12",alignItems:"center",justifyContent:"center"}}><Text numberOfLines={1} adjustsFontSizeToFit style={{color:"#fff",fontWeight:"900",fontSize:38*scale,textAlign:"center"}}>{[...HOOPCAM_STICKERS,...HOOPCAM_EMOJI_STICKERS].find(s=>s.id===sticker.id)?.label}</Text></View>:null}
  {preset!=="none"||caption.trim()?<View style={{position:"absolute",left:32*scale,top:80*scale,width:656*scale,height:140*scale,borderRadius:12*scale,backgroundColor:"rgba(13,15,23,0.9)",borderLeftWidth:8*scale,borderLeftColor:"#FF6B21",paddingHorizontal:16*scale,justifyContent:"center",gap:8*scale}}><Text numberOfLines={1} adjustsFontSizeToFit style={{color:"#fff",fontWeight:"800",fontSize:34*scale,lineHeight:50*scale}}>{hoopCamTitle(preset)}</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{color:"#fff",fontSize:25*scale,lineHeight:50*scale}}>{caption.trim()}</Text></View>:null}
 </View>;
}
