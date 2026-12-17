import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {AppState,I18nManager,PanResponder,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {Ionicons} from "@expo/vector-icons";
import {useMotionSetting} from "../src/motion/Provider";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {formatNativeRelativeTime} from "../src/native/languageFormat";
import {classifyStorySwipe,STORY_PHOTO_DURATION_MS,storyFraction} from "../src/native/storyPlayback";
import type {Story} from "../src/native/photoStories";
import {FeedMedia} from "./FeedMedia";

type Step=(direction:-1|1)=>void;
type Props={uid:string;current:Story;segments:readonly Story[];busy:boolean;now:number;canGoBack:boolean;move:Step;moveAccount:Step;onClose:()=>void;children:ReactNode};

export function HoopStoryViewer({uid,current,segments,busy,now,canGoBack,move,moveAccount,onClose,children}:Props) {
 const reduced=useMotionSetting(),theme=useEntryTheme(),{language}=useNativeLanguage(),{height}=useWindowDimensions();
 const [ready,setReady]=useState(false),[paused,setPaused]=useState(false),[held,setHeld]=useState(false),[tools,setTools]=useState(false),[progress,setProgress]=useState(0),[muted,setMuted]=useState(true);
 const [foreground,setForeground]=useState(()=>AppState.currentState==="active");
 useEffect(()=>{const sub=AppState.addEventListener("change",state=>setForeground(state==="active"));return ()=>sub.remove();},[]);
 const elapsed=useRef(0),sawHold=useRef(false),navigated=useRef(false);
 const playbackPaused=paused||held||tools||busy||!foreground;
 const playing=ready&&!playbackPaused;
 const activeIndex=segments.findIndex(row=>row.id===current.id);
 const markReady=useCallback(()=>setReady(true),[]);
 const markFailed=useCallback(()=>setReady(false),[]);
 const advance=useCallback((direction:-1|1)=>{
  if(navigated.current||busy||(direction===-1&&!canGoBack))return;
  navigated.current=true;
  move(direction);
 },[busy,canGoBack,move]);
 const finish=useCallback(()=>advance(1),[advance]);
 const video=Boolean(current.video_url);
 useEffect(()=>{
  if(video||!playing)return;
  const started=performance.now();
  const initial=elapsed.current;
  const tick=()=>{
   const fraction=storyFraction(initial+performance.now()-started,STORY_PHOTO_DURATION_MS);
   setProgress(fraction);
   if(fraction===1)finish();
  };
  const clock=setInterval(tick,reduced?250:100);
  return ()=>{clearInterval(clock);elapsed.current=Math.min(STORY_PHOTO_DURATION_MS,initial+performance.now()-started);};
 },[finish,playing,reduced,video]);
 const swipe=useMemo(()=>PanResponder.create({
  onMoveShouldSetPanResponderCapture:(_,g)=>!busy&&!tools&&(Math.abs(g.dx)>18&&Math.abs(g.dx)>Math.abs(g.dy)*1.4||g.dy>22&&g.dy>Math.abs(g.dx)*1.4),
  onPanResponderRelease:(_,g)=>{
   setHeld(false);
   const intent=classifyStorySwipe(g.dx,g.dy,I18nManager.isRTL);
   if(intent==="close")onClose();else if(intent)moveAccount(intent==="next"?1:-1);
  },
  onPanResponderTerminate:()=>setHeld(false),
 }),[busy,moveAccount,onClose,tools]);
 const tap=(direction:-1|1)=> <Pressable accessible={false}
  onPressIn={()=>{sawHold.current=false;setHeld(true);}}
  onLongPress={()=>{sawHold.current=true;}} delayLongPress={190}
  onPressOut={()=>setHeld(false)} onPress={()=>{if(!sawHold.current)advance(direction);}}
  style={{flex:1}}/>;
 const age=formatNativeRelativeTime(language,current.created_at,now);
 const name=current.author_id===uid?"Your Story":current.profiles?.display_name||"HoopCheck member";
 const icon=(name:keyof typeof Ionicons.glyphMap,label:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{disabled}} onPress={action}
  style={{width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:"rgba(20,20,20,.78)",opacity:disabled ? .4 : 1}}><Ionicons name={name} size={23} color="#fff"/></Pressable>;
 return <View accessibilityViewIsModal testID="hoopstories-viewer" style={{flex:1,backgroundColor:"#090909"}}>
   <View style={StyleSheet.absoluteFill} {...swipe.panHandlers}>
    <FeedMedia userId={uid} postId={current.id} reference={current.video_url||current.image_url} video={video} enabled story height={height}
      onStoryReady={markReady} onStoryFailure={markFailed}
      storyVideoControls={video?{playing:!playbackPaused,muted,onReady:markReady,onProgress:setProgress,onEnd:finish}:undefined}/>
    {ready&&!tools?<View style={[StyleSheet.absoluteFill,{flexDirection:I18nManager.isRTL?"row-reverse":"row"}]}>{tap(-1)}{tap(1)}</View>:null}
   </View>
   <SafeAreaView pointerEvents="box-none" style={[StyleSheet.absoluteFill,{justifyContent:"space-between",paddingHorizontal:12}]}>
    <View pointerEvents="box-none" style={{gap:6}}>
     <View accessible accessibilityLabel={`Story ${activeIndex+1} of ${segments.length}`} style={{flexDirection:"row",gap:3,paddingTop:5}}>
      {segments.map((row,index)=><View key={row.id} style={{flex:1,height:3,borderRadius:2,backgroundColor:"rgba(255,255,255,.42)",overflow:"hidden"}}>
       <View style={{width:`${(index<activeIndex?1:index===activeIndex?progress:0)*100}%`,height:3,backgroundColor:theme.accent}}/>
      </View>)}
     </View>
     <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
      <View style={{flex:1,backgroundColor:"rgba(20,20,20,.78)",borderRadius:14,paddingHorizontal:10,paddingVertical:5}}>
       <Text numberOfLines={1} style={{color:"#fff",fontWeight:"800"}}>{name}</Text>
       <Text style={{color:"#ececec",fontSize:12}}>{age} · {current.audience==="community"?"Community":"Followers"}</Text>
      </View>
      {video?icon(muted?"volume-mute":"volume-high",muted?"Unmute Story":"Mute Story",()=>setMuted(value=>!value)):null}
      {icon(paused?"play":"pause",paused?"Resume Story":"Pause Story",()=>setPaused(value=>!value))}
      {icon("close","Close Story",onClose)}
     </View>
    </View>
    <View pointerEvents="box-none" style={{gap:8,paddingBottom:8}}>
     {current.body?<Text numberOfLines={5} style={{borderRadius:14,padding:10,backgroundColor:"rgba(20,20,20,.78)",color:"#fff"}}>{current.body}</Text>:null}
     {tools?<ScrollView style={{maxHeight:height*.40,backgroundColor:theme.background,borderRadius:16}} contentContainerStyle={{padding:10,gap:8}}>{children}</ScrollView>:null}
     <View pointerEvents="box-none" style={{flexDirection:"row",justifyContent:"space-between",gap:8}}>
      {icon("chevron-back","Previous Story",()=>advance(-1),!canGoBack||busy)}
      {icon(tools?"close":"ellipsis-horizontal",tools?"Close Story actions":"Story actions",()=>setTools(value=>!value))}
      {icon("chevron-forward","Next Story",()=>advance(1),busy)}
     </View>
    </View>
   </SafeAreaView>
 </View>;
}
