import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {reelEditorText,type ReelEditorKey} from "../../../lib/mobile-copy/reel-editor-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import {useEffect,useState} from "react";
import {AppState,Text,View,Pressable} from "react-native";
import {VideoView,useVideoPlayer} from "expo-video";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {reelCoverCandidates,validReelCover} from "../src/native/reelDraftPolicy";
type Props={uri:string;durationMs:number;value?:number;onChange:(ms?:number)=>void;disabled:boolean};
function FramePicker({uri,durationMs,value,onChange,disabled}:Props){
 const {language}=useNativeLanguage(),ct=(key:ReelEditorKey)=>reelEditorText(language,key);
 const seconds=(ms:number,digits:number)=>formatNativeNumber(language,ms/1000,{style:"unit",unit:"second",unitDisplay:"short",minimumFractionDigits:digits,maximumFractionDigits:digits});
 const t=useEntryTheme(),[ready,setReady]=useState(false),[failed,setFailed]=useState(false),[cursor,setCursor]=useState(value??0);
 const player=useVideoPlayer(null,p=>{p.muted=true;});
 useEffect(()=>{
  let alive=true;
  const status=player.addListener("statusChange",e=>{if(!alive)return;if(e.status==="error"){setFailed(true);setReady(false);}else if(e.status==="readyToPlay"){setReady(true);}});
  const app=AppState.addEventListener("change",state=>{if(state!=="active")player.pause();});
  void player.replaceAsync(uri).then(()=>{if(alive&&player.status==="readyToPlay")setReady(true);}).catch(()=>{if(alive)setFailed(true);});
  return()=>{alive=false;status.remove();app.remove();player.pause();};
 },[player,uri]);
 useEffect(()=>{
  if(!ready||failed||disabled)return;
  player.pause();
  // eslint-disable-next-line react-hooks/immutability -- native player seek.
  player.currentTime=cursor/1000;
 },[ready,failed,disabled,cursor,player]);
 function move(ms:number){if(!disabled&&ready&&!failed)setCursor(Math.max(0,Math.min(durationMs-1,Math.round(ms))));}
 return <View style={{gap:8}}>
  <VideoView player={player} style={{width:"100%",height:240,backgroundColor:"#111"}} contentFit="contain" nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false}/>
  {failed?<Text accessibilityRole="alert" style={{color:t.foreground}}>{ct("coverError")}</Text>:!ready?<Text style={{color:t.muted}}>{ct("coverLoading")}</Text>:null}
  <Text style={{color:t.foreground}}>{ct("frameAt").replace("{time}",seconds(cursor,2))}</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{reelCoverCandidates(durationMs).map(ms=><Pressable key={ms} accessibilityRole="button" accessibilityState={{selected:ms===cursor,disabled:disabled||!ready||failed}} disabled={disabled||!ready||failed} onPress={()=>move(ms)} style={{minHeight:44,padding:10,borderRadius:10,borderWidth:1,borderColor:ms===cursor?t.accent:t.border}}><Text style={{color:t.foreground}}>{seconds(ms,1)}</Text></Pressable>)}</View>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={disabled||!ready||failed||cursor===0} onPress={()=>move(cursor-250)}>{"− "+seconds(250,2)}</Button><Button secondary disabled={disabled||!ready||failed||cursor>=durationMs-1} onPress={()=>move(cursor+250)}>{"+ "+seconds(250,2)}</Button></View>
  <Button disabled={disabled||!ready||failed||!validReelCover(cursor,durationMs)} onPress={()=>onChange(cursor)}>{ct("useCover")}</Button>
  {value!==undefined?<Button secondary disabled={disabled} onPress={()=>onChange(undefined)}>{ct("resetCover")}</Button>:null}
 </View>;
}
export function ReelCoverPicker(props:Props){
 const {language}=useNativeLanguage(),ct=(key:ReelEditorKey)=>reelEditorText(language,key);
 const seconds=(ms:number,digits:number)=>formatNativeNumber(language,ms/1000,{style:"unit",unit:"second",unitDisplay:"short",minimumFractionDigits:digits,maximumFractionDigits:digits});
 const t=useEntryTheme(),[open,setOpen]=useState(false);
 if(!validReelCover(0,props.durationMs))return null;
 return <View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
 <Button secondary disabled={props.disabled} onPress={()=>setOpen(v=>!v)}>{ct(open?"closeCover":"chooseCover")}</Button>
 <Text style={{color:t.muted}}>{props.value===undefined?ct("noCover"):ct("selectedFrame").replace("{time}",seconds(props.value,2))} · {ct("coverNote")}</Text>
 {open?<FramePicker key={props.uri} {...props}/>:null}
 </View>;
}
