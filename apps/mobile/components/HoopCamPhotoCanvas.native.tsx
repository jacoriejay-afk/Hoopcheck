import { guardNativeFileAccess } from "../src/native/reviewRawEffects";
import {nativeDirection} from "../src/native/languageCopy";
import {HoopCamEditorToolRail} from "./HoopCamEditorToolRail";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {AppState,Image,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,type GestureResponderEvent} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import type {ComponentProps} from "react";
import Svg,{Image as SvgImage,Rect,Polyline,Text as SvgText} from "react-native-svg";
import {File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {GlassSurface} from "./GlassSurface";
import {Button} from "../src/primitives";
import {useHaptics} from "../src/native/haptics";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {cameraEditorText,type CameraEditorKey} from "../../../lib/mobile-copy/camera-editor-copy";
import {hoopCamStudioText,type StudioCopyKey} from "../../../lib/mobile-copy/hoopcam-studio-copy";
import {preparePhoto,type Photo} from "../src/native/mediaSelection";
import {discardCameraFile} from "../src/native/cameraCapture";
import {readWithDeadline} from "../src/native/readDeadline";
import {createFramePreview} from "../src/native/framePreview";
import {HOOPCAM_FILTERS,HOOPCAM_INK,HOOPCAM_PREVIEW_TINTS,HOOPCAM_MAX_STROKES,HOOPCAM_MAX_POINTS,hoopCamPoint,cleanHoopCamOverlayText,type HoopCamStroke} from "../src/native/hoopCamEdit";
import {boundPhotoLabel,emptyPhotoEdit,photoEditChanged,photoExportSize,photoPngDimensions,PHOTO_EMOJIS,PHOTO_TEXT_FONTS,validPhotoEdit,type PhotoEdit,type PhotoLabel,type PhotoTextFont} from "../src/native/hoopCamPhotoEdit";
import type {HoopCamPhotoCanvasProps} from "./HoopCamPhotoCanvas.types";

type Tool="filter"|"draw"|"text"|"sticker"|"crop"|null;
const tools:{id:Exclude<Tool,null>;icon:ComponentProps<typeof Ionicons>["name"];label:string}[]=[{id:"filter",icon:"color-palette-outline",label:"Looks"},{id:"draw",icon:"brush-outline",label:"Draw"},{id:"text",icon:"text-outline",label:"Text"},{id:"sticker",icon:"happy-outline",label:"Stickers"},{id:"crop",icon:"crop-outline",label:"Crop"}];
export function HoopCamPhotoCanvas({photo,disabled,onBusy,onCrop,onRotate,onCommit}:HoopCamPhotoCanvasProps){
 const {language}=useNativeLanguage(),ct=(k:CameraEditorKey)=>cameraEditorText(language,k),st=(k:StudioCopyKey)=>hoopCamStudioText(language,k);
 const t=useEntryTheme(),insets=useSafeAreaInsets(),haptic=useHaptics();
 const [edit,setEdit]=useState<PhotoEdit>(emptyPhotoEdit),[tool,setTool]=useState<Tool>(null),[ink,setInk]=useState<HoopCamStroke["color"]>("orange");
 const [history,setHistory]=useState<PhotoEdit[]>([]),[redo,setRedo]=useState<PhotoEdit[]>([]),[active,setActive]=useState<HoopCamStroke|null>(null);
 const strokePreview=useMemo(()=>createFramePreview<HoopCamStroke>(requestAnimationFrame,cancelAnimationFrame,setActive),[]);
 const [layout,setLayout]=useState({width:0,height:0}),[ready,setReady]=useState(false),[previewAttempt,setPreviewAttempt]=useState(0),[previewTimedOut,setPreviewTimedOut]=useState(false),[exporting,setExporting]=useState(false),[error,setError]=useState("");
 const svg=useRef<Svg|null>(null),live=useRef(true),locked=useRef(false),revision=useRef(0),scope=useRef({disabled,photo:photo.uri});
 const editRef=useRef(edit);
 useLayoutEffect(()=>{editRef.current=edit;scope.current={disabled,photo:photo.uri};},[edit,disabled,photo.uri]);
 const stroke=useRef<HoopCamStroke|null>(null);
 const filterGesture=useRef<{x:number;y:number}|null>(null),swipedFilter=useRef(false);
 const previewEdit=(next:PhotoEdit)=>{editRef.current=next;setEdit(next);};
 const drag=useRef<{base:PhotoEdit;startX:number;startY:number;kind:"text"|"sticker";pair?:{distance:number;angle:number;label:PhotoLabel}}|null>(null);
 useEffect(()=>{live.current=true;return()=>{live.current=false;revision.current++;strokePreview.cancel();};},[strokePreview]);
 useEffect(()=>{const s=AppState.addEventListener("change",state=>{if(state!=="active"){revision.current++;strokePreview.cancel();stroke.current=null;drag.current=null;setActive(null);}});return()=>s.remove();},[strokePreview]);
 useEffect(()=>{if(ready)return;const timeout=setTimeout(()=>setPreviewTimedOut(true),12000);return()=>clearTimeout(timeout);},[ready,previewAttempt]);
 const [fit,setFit]=useState(true),[typing,setTyping]=useState(false);
 const typingInput=useRef<TextInput>(null),typingStart=useRef<string|null>(null);
 const photoFont=(font?:PhotoTextFont)=>font==="court"?"HoopCheckDisplay":font==="serif"?(Platform.OS==="ios"?"Georgia":"serif"):font==="mono"?(Platform.OS==="ios"?"Menlo":"monospace"):undefined;
 const ratio=photo.width/photo.height;
 const width=layout.width>0&&layout.height>0?(fit?Math.min:Math.max)(layout.width,layout.height*ratio):0;
 const height=width/ratio;
 const out=photoExportSize(photo.width,photo.height),viewW=out.width,viewH=out.height,short=Math.min(viewW,viewH);
 const blocked=disabled||exporting||!ready;
 const imageSource=useMemo(()=>({uri:photo.uri}),[photo.uri]);
 // Completed immutable strokes and the image source do not need to be rebuilt
 // while a new stroke, label or filter is being previewed.
 const completedStrokes=useMemo(()=>edit.strokes.map((s,i)=><Polyline key={i} points={s.points.map(p=>`${p.x*viewW/1000},${p.y*viewH/1000}`).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===s.color)?.hex??"#fff"} strokeWidth={short*.013} strokeLinecap="round" strokeLinejoin="round" fill="none"/>),[edit.strokes,viewW,viewH,short]);
 function commit(next:PhotoEdit,base=editRef.current){if(JSON.stringify(next)===JSON.stringify(base))return;setHistory(old=>[...old,base].slice(-24));setRedo([]);editRef.current=next;setEdit(next);haptic("tab");}
 function updateLabel(kind:"text"|"sticker",change:Partial<PhotoLabel>){const base=editRef.current;commit({...base,[kind]:boundPhotoLabel({...base[kind],...change})},base);}
 function undo(){if(!history.length||blocked)return;const old=history[history.length-1];setRedo(r=>[editRef.current,...r].slice(0,24));setHistory(h=>h.slice(0,-1));setEdit(old);haptic("tab");}
 function redoEdit(){if(!redo.length||blocked)return;setHistory(h=>[...h,editRef.current].slice(-24));setEdit(redo[0]);setRedo(r=>r.slice(1));haptic("tab");}
 function beginTyping(){
  if(blocked)return;
  cancel();if(typingStart.current===null)typingStart.current=editRef.current.text.text;setTool("text");setTyping(true);typingInput.current?.focus();
 }
 function endTyping(){
  const previous=typingStart.current;typingStart.current=null;
  const latest=editRef.current;
  if(previous!==null&&previous!==latest.text.text){setHistory(old=>[...old,{...latest,text:{...latest.text,text:previous}}].slice(-24));setRedo([]);}
  typingInput.current?.blur();setTyping(false);
 }
 function updateTypedText(text:string){
  const current=editRef.current,next={...current,text:boundPhotoLabel({...current.text,text:cleanHoopCamOverlayText(text,true)})};
  editRef.current=next;setEdit(next);
 }
 function start(e:GestureResponderEvent){if(blocked||width<=0||height<=0)return;
  if(tool==="draw"&&editRef.current.strokes.length<HOOPCAM_MAX_STROKES){const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height);strokePreview.cancel();stroke.current={color:ink,points:[p]};setActive(stroke.current);}
  else if((tool==="text"||tool==="sticker")&&editRef.current[tool].text)drag.current={base:editRef.current,startX:e.nativeEvent.pageX,startY:e.nativeEvent.pageY,kind:tool};
 }
 function move(e:GestureResponderEvent){if(blocked)return;
  if(stroke.current){const s=stroke.current;if(s.points.length>=HOOPCAM_MAX_POINTS)return;const p=hoopCamPoint(e.nativeEvent.locationX,e.nativeEvent.locationY,width,height),last=s.points[s.points.length-1];if(Math.hypot(p.x-last.x,p.y-last.y)<4)return;stroke.current={...s,points:[...s.points,p]};strokePreview.queue(stroke.current);return;}
  const g=drag.current;if(!g)return;const current=editRef.current,label=current[g.kind],touches=e.nativeEvent.touches;
  if(touches.length>=2){const a=touches[0],b=touches[1],distance=Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY),angle=Math.atan2(b.pageY-a.pageY,b.pageX-a.pageX);if(!g.pair){g.pair={distance,angle,label};return;}if(g.pair.distance<1)return;const rotation=((g.pair.label.rotation+(angle-g.pair.angle)*180/Math.PI+540)%360)-180;const next=boundPhotoLabel({...label,size:g.pair.label.size*distance/g.pair.distance,rotation});previewEdit({...current,[g.kind]:next});return;}
  if(g.pair)return;const original=g.base[g.kind];previewEdit({...current,[g.kind]:boundPhotoLabel({...label,x:original.x+(e.nativeEvent.pageX-g.startX)/width*1000,y:original.y+(e.nativeEvent.pageY-g.startY)/height*1000})});
 }
 function finish(e:GestureResponderEvent){const s=stroke.current,g=drag.current;strokePreview.cancel();stroke.current=null;drag.current=null;setActive(null);if(blocked)return;if(s&&s.points.length>=2)commit({...editRef.current,strokes:[...editRef.current.strokes,s]});else if(g){if(g.kind==="text"&&!g.pair&&Math.hypot(e.nativeEvent.pageX-g.startX,e.nativeEvent.pageY-g.startY)<8){setEdit(g.base);beginTyping();}else commit(editRef.current,g.base);}}
 function cancel(){strokePreview.cancel();stroke.current=null;setActive(null);const g=drag.current;drag.current=null;if(g)setEdit(g.base);}
 async function exportEdit(action:"next"|"draft"){
  if(blocked||locked.current||stroke.current||drag.current)return;
  endTyping();
  locked.current=true;setExporting(true);onBusy(true);setError("");const id=++revision.current;
  const current=()=>live.current&&revision.current===id&&!scope.current.disabled&&scope.current.photo===photo.uri&&AppState.currentState==="active";
  let temporary:string|undefined,result:Photo|undefined,accepted=false;
  try{
   guardNativeFileAccess(()=>undefined);
   const snapshot=editRef.current;if(!validPhotoEdit(snapshot))throw Error("Review your photo edits.");
   if(!photoEditChanged(snapshot)){if(!await onCommit(photo,action)&&current())throw Error("Photo action unavailable.");return;}
   const node=svg.current;if(!node)throw Error("The photo is still opening.");
   // react-native-svg 15.12.1 iOS allocates the requested bitmap bounds but
   // draws using its actual on-screen view bounds. Export the native bounds
   // instead, preserving the complete image and all overlay coordinates.
   const base64=await readWithDeadline(()=>new Promise<string>((resolve,reject)=>{try{node.toDataURL(value=>typeof value==="string"&&value.length>0&&value.length<16_000_000?resolve(value):reject(Error("Photo export unavailable")));}catch(e){reject(e);}}),12000);
   if(!current())return;
   const output=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcam-photo-"+randomUUID()+".png"));temporary=output.uri;output.create();output.write(base64.replace(/^data:image\/png;base64,/,"").replace(/\s/g,""),{encoding:"base64"});
   if(!output.exists||output.size<1)throw Error("Photo export unavailable.");
   const dimensions=photoPngDimensions(base64);if(Math.abs((dimensions.width/dimensions.height)/(photo.width/photo.height)-1)>.06)throw Error("Photo export framing could not be verified.");
   result={...await preparePhoto({uri:output.uri,...dimensions}),originHint:photo.originHint};
   if(!current())return;
   accepted=await onCommit(result,action);if(!accepted&&current())throw Error("Photo action unavailable. Your edits are retained.");
  }catch{if(current())setError(st("exportFailed"));}
  finally{if(temporary)discardCameraFile(temporary);if(result&&(!accepted||action==="draft"))discardCameraFile(result.uri);locked.current=false;if(live.current){setExporting(false);onBusy(false);}}
 }
 const renderLabel=(label:PhotoLabel)=>label.text?<SvgText x={label.x*viewW/1000} y={label.y*viewH/1000} fill={HOOPCAM_INK.find(c=>c.id===label.color)?.hex??"#fff"} fillOpacity={label.font==="glass"?.64:1} stroke={label.font==="glass"?"#FFFFFF":"#111"} strokeOpacity={label.font==="glass"?.72:1} strokeWidth={Math.max(.5,short*(label.font==="glass"?.001:.0015))} fontSize={label.size*short/1000} fontFamily={photoFont(label.font)} fontWeight={label.font&&label.font!=="system"?"normal":"bold"} textAnchor={label.align==="left"?"start":label.align==="right"?"end":"middle"} alignmentBaseline="middle" rotation={label.rotation} originX={label.x*viewW/1000} originY={label.y*viewH/1000}>{label.text}</SvgText>:null;
 const labelKind=tool==="text"||tool==="sticker"?tool:null;
 return <View style={{flex:1,backgroundColor:"#090909"}}>
  <View onLayout={e=>{const {width,height}=e.nativeEvent.layout;setLayout(previous=>previous.width===width&&previous.height===height?previous:{width,height});}}
    onTouchStart={e=>{swipedFilter.current=false;if(!blocked&&(tool===null||tool==="filter")&&e.nativeEvent.touches.length===1)filterGesture.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY};else filterGesture.current=null;}}
    onTouchEnd={e=>{const start=filterGesture.current;filterGesture.current=null;if(!start||blocked||(tool!==null&&tool!=="filter"))return;const dx=e.nativeEvent.pageX-start.x,dy=e.nativeEvent.pageY-start.y;if(Math.abs(dx)<50||Math.abs(dx)<Math.abs(dy)*1.5)return;swipedFilter.current=true;const index=HOOPCAM_FILTERS.findIndex(item=>item.id===editRef.current.filter);const next=HOOPCAM_FILTERS[(index+(dx<0?1:HOOPCAM_FILTERS.length-1))%HOOPCAM_FILTERS.length];if(next)commit({...editRef.current,filter:next.id});}}
    onTouchCancel={()=>{filterGesture.current=null;}}
    style={[StyleSheet.absoluteFill,{alignItems:"center",justifyContent:"center",overflow:"hidden"}]}>
   {fit?<Image accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" blurRadius={20} resizeMode="cover" source={imageSource} style={[StyleSheet.absoluteFill,{width:"100%",height:"100%"}]}/>:null}
   {width>0&&height>0?<View style={{width,height}}>
    {!ready?<Image accessible={false} source={imageSource} resizeMode="stretch" style={[StyleSheet.absoluteFill,{width,height}]}/>:null}
    <Svg key={previewAttempt} ref={svg} width={width} height={height} viewBox={`0 0 ${viewW} ${viewH}`}>
     <SvgImage href={imageSource} width={viewW} height={viewH} preserveAspectRatio="none" onLoad={()=>{setReady(true);setPreviewTimedOut(false);}}/>
     {edit.filter!=="original"?<Rect width={viewW} height={viewH} fill={HOOPCAM_PREVIEW_TINTS[edit.filter]}/>:null}
     {completedStrokes}
     {active?<Polyline points={active.points.map(p=>`${p.x*viewW/1000},${p.y*viewH/1000}`).join(" ")} stroke={HOOPCAM_INK.find(c=>c.id===active.color)?.hex??"#fff"} strokeWidth={short*.013} strokeLinecap="round" strokeLinejoin="round" fill="none"/>:null}
     {renderLabel(edit.sticker)}{renderLabel(edit.text)}
    </Svg>
    {tool===null||(tool==="text"&&!edit.text.text)?<Pressable testID="hoopcam-canvas-add-text" accessibilityRole="button" accessibilityLabel={ct("addText")} disabled={blocked} onPress={()=>{if(!swipedFilter.current)beginTyping();}} style={StyleSheet.absoluteFill}/>:null}
    {tool==="draw"||(tool==="text"&&!!edit.text.text)||tool==="sticker"?<View accessibilityLabel={st("editPhoto")} style={{position:"absolute",top:0,left:0,width,height}} onStartShouldSetResponder={()=>!blocked} onMoveShouldSetResponder={()=>!blocked} onResponderGrant={start} onResponderMove={move} onResponderRelease={finish} onResponderTerminate={cancel}/>:null}
   </View>:null}
   {!ready?<View style={{position:"absolute",bottom:12,backgroundColor:"#151515",padding:8,borderRadius:12}}><Text accessibilityLiveRegion="polite" style={{color:"#fff"}}>{previewTimedOut?st("previewUnavailable"):st("preparing")}</Text>{previewTimedOut?<Button secondary disabled={disabled} onPress={()=>{setPreviewTimedOut(false);setPreviewAttempt(v=>v+1);}}>{ct("captureRetry")}</Button>:null}</View>:null}
  </View>
  {tool==="text"&&typing?<View style={{position:"absolute",top:insets.top+60,left:12,right:12,flexDirection:"row",alignItems:"center",gap:6,padding:6,borderRadius:16,backgroundColor:"rgba(24,24,28,.72)"}}>
   <TextInput ref={typingInput} autoFocus testID="hoopcam-canvas-text-input" accessibilityLabel={ct("textLabel")} value={edit.text.text} editable={!blocked} maxLength={40}
    placeholder={ct("addText")} placeholderTextColor="#CCC" returnKeyType="done" onSubmitEditing={endTyping}
    onChangeText={updateTypedText} style={{flex:1,minHeight:44,color:"#FFF",paddingHorizontal:8,fontSize:20,fontFamily:photoFont(edit.text.font),fontWeight:"700"}}/>
   <Pressable accessibilityRole="button" accessibilityLabel={ct("closeText")} onPress={endTyping} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="checkmark" size={24} color="#FFF"/></Pressable>
  </View>:null}
  <View pointerEvents="box-none" style={{marginTop:"auto"}}>
  <HoopCamEditorToolRail tools={tools.map(item=>({...item,label:item.id==="crop"?st("crop"):ct(item.id==="filter"?"looks":item.id==="draw"?"drawingSurface":item.id==="text"?"textLabel":"stickers")}))}
   selected={tool} rtl={nativeDirection(language)==="rtl"} blocked={blocked} onTool={id=>{if(id==="text"){beginTyping();haptic("tab");return;}endTyping();cancel();setTool(old=>old===id?null:id);haptic("tab");}}
   undo={{label:ct("undoDrawing"),enabled:history.length>0,run:undo}}
   redo={{label:st("redo"),enabled:redo.length>0,run:redoEdit}}/>
  {tool?<GlassSurface navigation branded style={{padding:8,gap:6}}><ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight:130}} contentContainerStyle={{gap:6}}>
   {tool==="filter"?<ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:8}}>{HOOPCAM_FILTERS.map(f=><Pressable key={f.id} accessibilityRole="button" accessibilityState={{selected:edit.filter===f.id}} disabled={blocked} onPress={()=>commit({...editRef.current,filter:f.id})} style={{minHeight:44,padding:8,borderRadius:12,borderWidth:1,borderColor:edit.filter===f.id?t.accent:t.border}}><View style={{height:18,backgroundColor:f.swatch,borderRadius:6}}/><Text style={{color:t.foreground}}>{f.label}</Text></Pressable>)}</ScrollView>:null}
   {tool==="draw"||labelKind?<ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:8,alignItems:"center"}}>{HOOPCAM_INK.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.id+" ink"} disabled={blocked} onPress={()=>labelKind?updateLabel(labelKind,{color:c.id}):setInk(c.id)} style={{width:44,height:44,borderRadius:22,backgroundColor:c.hex,borderWidth:(labelKind?edit[labelKind].color:ink)===c.id?4:1,borderColor:t.accent}}/>)}</ScrollView>:null}

   {tool==="text"?<ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:6}}>{PHOTO_TEXT_FONTS.map((font)=><Pressable key={font} accessibilityRole="button" accessibilityState={{selected:(edit.text.font??"system")===font}} disabled={blocked} onPress={()=>updateLabel("text",{font})} style={{minHeight:44,padding:10,borderRadius:10,borderWidth:1,borderColor:(edit.text.font??"system")===font?t.accent:t.border}}><Text style={{color:t.foreground,fontFamily:photoFont(font)}}>{{system:"Classic",glass:"Glass",court:"HoopCheck",serif:"Editorial",mono:"Mono"}[font]}</Text></Pressable>)}</ScrollView>:null}
   {tool==="sticker"?<ScrollView horizontal contentContainerStyle={{gap:6}}>{PHOTO_EMOJIS.map(text=><Button key={text} secondary disabled={blocked} onPress={()=>updateLabel("sticker",{text})}>{text}</Button>)}</ScrollView>:null}
   {labelKind&&!typing?<ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:6}}>{(["left","center","right"] as const).map(align=><Button key={align} secondary disabled={blocked} onPress={()=>updateLabel(labelKind,{align})}>{align==="center"?st("center"):ct(align)}</Button>)}<Button secondary disabled={blocked} onPress={()=>updateLabel(labelKind,{size:edit[labelKind].size-10})}>A−</Button><Button secondary disabled={blocked} onPress={()=>updateLabel(labelKind,{size:edit[labelKind].size+10})}>A+</Button><Button secondary disabled={blocked} onPress={()=>updateLabel(labelKind,{rotation:((edit[labelKind].rotation+45+540)%360)-180})}>{ct("rotateRight")}</Button><Pressable accessibilityRole="button" accessibilityLabel={st("remove")} disabled={blocked} onPress={()=>updateLabel(labelKind,{text:""})} style={{minHeight:44,justifyContent:"center",paddingHorizontal:10}}><Text style={{color:t.muted}}>Clear</Text></Pressable></ScrollView>:null}
   {tool==="crop"?<><Button secondary onPress={()=>setFit(value=>!value)}>{fit?"Fill screen":"Fit entire photo"}</Button><Text style={{color:t.muted}}>{st("cropFirst")}</Text><ScrollView horizontal contentContainerStyle={{gap:6}}><Button secondary disabled={blocked||photoEditChanged(edit)} onPress={onRotate}>{ct("rotateRight")}</Button>{(["square","portrait","landscape"] as const).map((crop,i)=><Button key={crop} secondary disabled={blocked||photoEditChanged(edit)} onPress={()=>onCrop(crop)}>{["1:1","4:5","4:3"][i]}</Button>)}</ScrollView></>:null}
  </ScrollView></GlassSurface>:null}
  <GlassSurface navigation branded style={{paddingHorizontal:12,paddingTop:8,paddingBottom:Math.max(8,insets.bottom),gap:6}}>
   {error?<Text accessibilityRole="alert" style={{color:t.foreground}}>{error}</Text>:null}
   <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:8}}><View style={{flexGrow:1,flexBasis:96}}><Button disabled={blocked} onPress={()=>void exportEdit("next")}>{exporting?st("preparing"):st("next")}</Button></View></View>
  </GlassSurface>
  </View>
 </View>;
}
