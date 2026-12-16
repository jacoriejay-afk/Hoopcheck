import {Image} from "expo-image";
import {Pressable,Text,View} from "react-native";
import {useMotionSetting} from "../src/motion/Provider";
import {findReplyGif as findBundledReplyGif,replyGifs} from "../src/native/replyGifs";
const replyGifsEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_REPLY_GIFS === "true";
export const findReplyGif = (body:string) => replyGifsEnabled ? findBundledReplyGif(body) : undefined;
export function ReplyGif({body}:{body:string}) {
 const reduced=useMotionSetting();
 const gif=findReplyGif(body);
 return gif?<View accessible accessibilityRole="image" accessibilityLabel={gif.label+" GIF"} style={{width:144,maxWidth:"100%",height:104,backgroundColor:"#131316",borderRadius:12,overflow:"hidden",alignItems:"center",justifyContent:"center"}}>
   {reduced?<Text style={{color:"#ff5a1f",fontSize:36}}>{gif.symbol}</Text>:<Image source={{uri:gif.uri}} style={{width:144,height:104}} contentFit="contain"/>}
 </View>:null;
}
export function ReplyGifPicker({value,onSelect,disabled,color}:{value:string;onSelect:(value:string)=>void;disabled?:boolean;color:string}) {
 if(!replyGifsEnabled || (value.trim()&&!findReplyGif(value)))return null;
 return <View accessibilityLabel="GIF replies" style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{replyGifs.map(gif=><Pressable key={gif.token} accessibilityRole="button" accessibilityState={{disabled,selected:value===gif.token}} disabled={disabled} onPress={()=>onSelect(value===gif.token?"":gif.token)} style={{justifyContent:"center",minHeight:44,paddingHorizontal:10}}><Text style={{color}}>{gif.symbol} {gif.label} GIF</Text></Pressable>)}</View>;
}
