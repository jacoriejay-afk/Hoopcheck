import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {useState} from "react";
import {Text,TextInput,View,Pressable} from "react-native";
import {useEntryTheme} from "../src/theme";
import {formatHoopCamScore,formatHoopCamStats} from "../src/native/hoopCamEdit";

const periods=["","Q1","Q2","Q3","Q4","H1","H2","OT","FINAL"];
export function HoopCamBasketballOverlay({kind,busy,onApply}:{kind:"scoreboard"|"stats";busy:boolean;onApply:(caption:string)=>void}){
 const {language}=useNativeLanguage(),ct=(key:CameraEditorKey)=>cameraEditorText(language,key);
 const t=useEntryTheme(),[values,setValues]=useState<Record<string,string>>({}),[period,setPeriod]=useState(""),[message,setMessage]=useState("");
 const fields=kind==="scoreboard"?[{id:"home",label:ct("home"),numeric:false},{id:"away",label:ct("away"),numeric:false},{id:"homeScore",label:ct("homeScore"),numeric:true},{id:"awayScore",label:ct("awayScore"),numeric:true}]:[{id:"points",label:"PTS",numeric:true},{id:"rebounds",label:"REB",numeric:true},{id:"assists",label:"AST",numeric:true},{id:"steals",label:"STL",numeric:true},{id:"blocks",label:"BLK",numeric:true}];
 function apply(){
  try{const get=(id:string)=>values[id]??"";
   const result=kind==="scoreboard"?formatHoopCamScore(get("home"),get("away"),get("homeScore"),get("awayScore"),period):formatHoopCamStats(get("points"),get("rebounds"),get("assists"),get("steals"),get("blocks"));
   onApply(result);setMessage("applied");
  }catch(error){setMessage(error instanceof Error?error.message:"Invalid overlay.");}
 }
 return <View style={{gap:10,padding:12,borderRadius:14,borderWidth:1,borderColor:t.border}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>{ct(kind==="scoreboard"?"scoreboard":"stats")}</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
   {fields.map(f=><View key={f.id} style={{minWidth:100,flex:1,gap:4}}><Text style={{color:t.foreground}}>{f.label}</Text><TextInput accessibilityLabel={f.label} editable={!busy} value={values[f.id]??""} keyboardType={f.numeric?"number-pad":"default"} autoCapitalize="characters" maxLength={f.numeric?3:5} onChangeText={v=>setValues(old=>({...old,[f.id]:f.numeric?v.replace(/[^0-9]/g,""):v.toUpperCase().replace(/[^A-Z0-9]/g,"")}))} style={{borderColor:t.border,borderWidth:1,borderRadius:10,padding:10,color:t.foreground}}/></View>)}
  </View>
  {kind==="scoreboard"?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{periods.map(p=><Pressable key={p||"none"} accessibilityRole="button" accessibilityState={{selected:p===period,disabled:busy}} disabled={busy} onPress={()=>setPeriod(p)} style={{padding:10,borderWidth:1,borderRadius:14,borderColor:p===period?t.accent:t.border}}><Text style={{color:t.foreground}}>{p||ct("noPeriod")}</Text></Pressable>)}</View>:null}
  <Pressable accessibilityRole="button" disabled={busy} onPress={apply} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:t.accent,alignItems:"center"}}><Text style={{color:t.accent,fontWeight:"800"}}>{ct("applyCaption")}</Text></Pressable>
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message==="applied"?ct("applied"):message}</Text>:null}
 </View>;
}
