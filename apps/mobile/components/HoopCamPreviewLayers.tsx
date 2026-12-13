import {View,Text,StyleSheet} from "react-native";
import Svg,{Polyline} from "react-native-svg";
import {HOOPCAM_INK,HOOPCAM_STICKERS,HOOPCAM_PREVIEW_TINTS,hoopCamStickerFrame,hoopCamTextFrame,type HoopCamFloatingText,type HoopCamFilter,type HoopCamSticker,type HoopCamStroke} from "../src/native/hoopCamEdit";
/** Layout preview only; final rendered media remains the authority for typography and timing. */
export function HoopCamTextLayer({value,width}:{value:HoopCamFloatingText;width:number}){
 const frame=hoopCamTextFrame(value),scale=width/720,ink=HOOPCAM_INK.find(c=>c.id===value.color)?.hex??"#fff";
 return <View pointerEvents="none" style={{position:"absolute",left:frame.x*scale,top:frame.y*scale,width:frame.width*scale,height:frame.height*scale,borderRadius:12*scale,backgroundColor:"rgba(0,0,0,0.82)",paddingHorizontal:12*scale,alignItems:"center",justifyContent:"center",transform:[{rotate:`${frame.rotation}deg`}]}}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.15} style={{width:"100%",color:ink,textAlign:"center",fontSize:frame.fontSize*scale}}>{value.text}</Text></View>;
}
export function HoopCamPreviewLayers({width,filter,sticker,drawing,floatingText}:{width:number;filter:HoopCamFilter;sticker?:HoopCamSticker;drawing:HoopCamStroke[];floatingText?:HoopCamFloatingText}){
 const scale=width/720,height=1280*scale,frame=sticker?hoopCamStickerFrame(sticker.position):null;
 return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
  {filter!=="original"?<View style={[StyleSheet.absoluteFill,{backgroundColor:HOOPCAM_PREVIEW_TINTS[filter]}]}/>:null}
  {drawing.length?<Svg width={width} height={height} viewBox="0 0 720 1280" style={StyleSheet.absoluteFill}>{drawing.map((stroke,i)=><Polyline key={i} points={stroke.points.map(p=>(p.x*.72)+","+(p.y*1.28)).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===stroke.color)?.hex??"#fff"} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" fill="none"/>)}</Svg>:null}
  {floatingText?<HoopCamTextLayer width={width} value={floatingText}/>:null}
  {sticker&&frame?<View style={{position:"absolute",left:frame.x*scale,top:frame.y*scale,width:frame.width*scale,height:frame.height*scale,borderRadius:20*scale,borderWidth:3*scale,borderColor:"#fff",backgroundColor:"#c84b12",alignItems:"center",justifyContent:"center"}}><Text numberOfLines={1} adjustsFontSizeToFit style={{color:"#fff",fontWeight:"900",fontSize:38*scale,textAlign:"center"}}>{HOOPCAM_STICKERS.find(s=>s.id===sticker.id)?.label}</Text></View>:null}
 </View>;
}
