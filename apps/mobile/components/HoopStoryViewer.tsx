import {boundedResumePosition} from "../src/native/mediaResumePosition";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {AppState,PanResponder,Platform,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions,type PanResponderInstance} from "react-native";
import Animated,{cancelAnimation,Easing,useAnimatedStyle,useSharedValue,withTiming} from "react-native-reanimated";
import { useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { BrandHeading } from "./BrandHeading";
import { GlassSurface } from "./GlassSurface";
import { Button } from "../src/primitives";
import {Ionicons} from "@expo/vector-icons";
import {useMotionSetting} from "../src/motion/Provider";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {formatNativeRelativeTime} from "../src/native/languageFormat";
import {classifyStorySwipe,isStoryEdgeBack,storyDragAxis,storyExpiryRemaining,STORY_PHOTO_DURATION_MS,storyFraction} from "../src/native/storyPlayback";
import {nativeDirection} from "../src/native/languageCopy";
import {recordStoryRailView} from "../src/native/storyRailViews";
import type {Story} from "../src/native/photoStories";
import {FeedMedia} from "./FeedMedia";
import {ProfileAvatar} from "./ProfileAvatar";

type Step=(direction:-1|1)=>void;
function StoryTapZone({direction,onHold,onAdvance}:{direction:-1|1;onHold:(held:boolean)=>void;onAdvance:Step}) {
 const longPressed=useRef(false);
 return <Pressable accessible={false}
  onPressIn={()=>{longPressed.current=false;onHold(true);}}
  onLongPress={()=>{longPressed.current=true;}} delayLongPress={190}
  onPressOut={()=>onHold(false)} onPress={()=>{if(!longPressed.current)onAdvance(direction);}}
  style={{flex:1}}/>;
}
function StoryIcon({name,label,action,disabled=false}:{name:keyof typeof Ionicons.glyphMap;label:string;action:()=>void;disabled?:boolean}) {
 return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{disabled}} onPress={action}
  style={{width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:"rgba(20,20,20,.78)",opacity:disabled ? .4 : 1}}><Ionicons name={name} size={23} color="#fff"/></Pressable>;
}
type Props={message:string;uid:string;current:Story;initialPaused?:boolean;initialPosition?:number;onResumePosition?:(id:string,offset:number)=>void;segments:readonly Story[];busy:boolean;canGoBack:boolean;move:Step;moveAccount:(direction:-1|1)=>boolean;onClose:()=>void;children:ReactNode;screenInsets:EdgeInsets;removal?:{cancel:()=>void;confirm:()=>void};renderPrivateReply?:(active:boolean)=>ReactNode};

export function HoopStoryViewer({message,uid,current,initialPaused=false,initialPosition=0,onResumePosition,segments,busy:operationBusy,canGoBack,move,moveAccount,onClose,children,screenInsets,removal,renderPrivateReply}:Props) {
 const reduced=useMotionSetting(),theme=useEntryTheme(),{language}=useNativeLanguage(),{height,width}=useWindowDimensions();
 const rtl=nativeDirection(language)==="rtl";
 const insets = useSafeAreaInsets();
 const paddingTop = Math.max(insets.top, screenInsets.top) + 8;
 const paddingBottom = Math.max(insets.bottom, screenInsets.bottom) + 8;
 const busy = operationBusy || Boolean(removal);
 const [ready,setReady]=useState(false),[paused,setPaused]=useState(initialPaused),[held,setHeld]=useState(false),[dragging,setDragging]=useState(false),[tools,setTools]=useState(false),[muted,setMuted]=useState(true);
 const [replay,setReplay]=useState(0);
 const [foreground,setForeground]=useState(()=>AppState.currentState==="active"||Platform.OS==="web"&&AppState.currentState==null);
 const [expired,setExpired]=useState(()=>storyExpiryRemaining(current.expires_at,Date.now())===0);
 const initialPhoto=boundedResumePosition(initialPosition,STORY_PHOTO_DURATION_MS/1000)??0;
 const elapsed=useRef(initialPhoto*1000),videoPosition=useRef(initialPosition),navigated=useRef(false),holdRef=useRef(false),dragRef=useRef(false),backgrounded=useRef(false);
 const replayGeneration=useRef(0);
 const progress=useSharedValue(storyFraction(initialPhoto*1000,STORY_PHOTO_DURATION_MS)),travelX=useSharedValue(0),travelY=useSharedValue(0),reveal=useSharedValue(1);
 const progressStyle=useAnimatedStyle(()=>({width:`${progress.get()*100}%` as const}));
 const mediaStyle=useAnimatedStyle(()=>({opacity:reveal.get(),transform:[{translateX:travelX.get()},{translateY:travelY.get()}]}));
 useEffect(()=>{
  const sub=AppState.addEventListener("change",state=>{
   const active=state==="active";
   if(!active&&!backgrounded.current){
    const position=current.video_url?videoPosition.current:progress.get()*STORY_PHOTO_DURATION_MS/1000;
    if(Number.isFinite(position)&&position>=0)onResumePosition?.(current.id,position);
   }
   if(state==="background"){backgrounded.current=true;setPaused(true);}
   // Resume paused after a real background episode: the story stays on the
   // same segment and restarts only from the viewer's own play control.
   else if(active&&backgrounded.current){backgrounded.current=false;setPaused(true);}
   if(!active){
    setReady(false);setHeld(false);setDragging(false);holdRef.current=false;dragRef.current=false;
    cancelAnimation(travelX);cancelAnimation(travelY);travelX.set(0);travelY.set(0);
   }
   setForeground(active);
   if(!storyExpiryRemaining(current.expires_at,Date.now()))setExpired(true);
  });
  return ()=>sub.remove();
 },[current.expires_at,current.video_url,current.id,onResumePosition,progress,travelX,travelY]);
 useEffect(()=>{
  // Expiration is wall-clock based; a paused/background clip never gets extra time.
  const deadline=setTimeout(()=>setExpired(true),storyExpiryRemaining(current.expires_at,Date.now()));
  return ()=>clearTimeout(deadline);
 },[current.expires_at]);
 // The age label keeps its own clock inside the viewer — a single setTimeout
 // to the next label boundary — so the parent rail never re-renders on a timer.
 const [labelNow,setLabelNow]=useState(()=>Date.now());
 useEffect(()=>{
  const ageSeconds=(labelNow-Date.parse(current.created_at))/1000;
  if(!Number.isFinite(ageSeconds))return;
  const unit=ageSeconds>=86400?86400:ageSeconds>=3600?3600:60;
  const wait=Math.max(250,(unit-Math.abs(ageSeconds)%unit)*1000);
  const timer=setTimeout(()=>setLabelNow(Date.now()),wait);
  return ()=>clearTimeout(timer);
 },[current.created_at,labelNow]);
 const playbackPaused=paused||held||dragging||tools||busy||!foreground||expired;
 const playing=ready&&!playbackPaused;
 const activeIndex=segments.findIndex(row=>row.id===current.id);
 const markReady=useCallback(()=>setReady(true),[]);
 const markFailed=useCallback(()=>setReady(false),[]);
 const markDisplayed=useCallback((storyId:string)=>{
  if(storyId===current.id&&foreground&&Date.parse(current.expires_at)>Date.now())recordStoryRailView(uid,storyId,current.expires_at);
 },[current.id,current.expires_at,foreground,uid]);
 const navigation=useRef({busy,canGoBack,move,moveAccount,onClose,tools,paused});
 useEffect(()=>{navigation.current={busy,canGoBack,move,moveAccount,onClose,tools,paused};},[busy,canGoBack,move,moveAccount,onClose,tools,paused]);
 const mayNavigate=useCallback(()=>
  !navigated.current&&!navigation.current.busy&&storyExpiryRemaining(current.expires_at,Date.now())>0,
 [current.expires_at]);
 const video=Boolean(current.video_url);
 const replayPhoto=useCallback(()=>{
  if(video||!ready||!mayNavigate())return;
  replayGeneration.current+=1;
  elapsed.current=0;cancelAnimation(progress);progress.set(0);setReplay(replayGeneration.current);
 },[mayNavigate,progress,ready,video]);
 const advance=useCallback((direction:-1|1)=>{
  const {canGoBack,move}=navigation.current;
  if(!mayNavigate())return;
  if(direction===-1&&!canGoBack){replayPhoto();return;}
  navigated.current=true;
  move(direction);
 },[mayNavigate,replayPhoto]);
 const finish=useCallback(()=>{
  if(!holdRef.current&&!dragRef.current&&!navigation.current.paused&&!navigation.current.tools&&
    (AppState.currentState==="active"||Platform.OS==="web"&&AppState.currentState==null))advance(1);
 },[advance]);
 const onVideoProgress=useCallback((fraction:number)=>{progress.set(fraction);},[progress]);
 const onVideoPosition=useCallback((seconds:number)=>{videoPosition.current=seconds;},[]);
 useEffect(()=>{
  if(video||!playing)return;
  const started=performance.now(),initial=elapsed.current;
  // If a press wins the end-of-clip race, retain a small deterministic resume interval.
  const remaining=Math.max(40,STORY_PHOTO_DURATION_MS-initial);
  progress.set(storyFraction(initial,STORY_PHOTO_DURATION_MS));
  progress.set(withTiming(1,{duration:remaining,easing:Easing.linear}));
  const clock=setTimeout(()=>{if(replay===replayGeneration.current)finish();},remaining);
  return ()=>{
   clearTimeout(clock);cancelAnimation(progress);
   if(replay!==replayGeneration.current)return;
   elapsed.current=Math.min(STORY_PHOTO_DURATION_MS,initial+performance.now()-started);
   progress.set(storyFraction(elapsed.current,STORY_PHOTO_DURATION_MS));
  };
 },[finish,playing,progress,replay,video]);
 useEffect(()=>{
  cancelAnimation(reveal);
  if(!reduced&&ready){reveal.set(.72);reveal.set(withTiming(1,{duration:160}));}
  else reveal.set(1);
  return ()=>cancelAnimation(reveal);
 },[ready,reduced,reveal]);
 const hold=useCallback((value:boolean)=>{holdRef.current=value;setHeld(value);},[]);
 const resetDrag=useCallback(()=>{
  cancelAnimation(travelX);cancelAnimation(travelY);
  travelX.set(reduced?0:withTiming(0,{duration:140}));
  travelY.set(reduced?0:withTiming(0,{duration:140}));
  dragRef.current=false;setDragging(false);hold(false);
 },[hold,reduced,travelX,travelY]);
 const lockedAxis=useRef<ReturnType<typeof storyDragAxis>>(null);
 const [swipeHandlers,setSwipeHandlers]=useState<PanResponderInstance["panHandlers"]>();
 useEffect(()=>{
 const responder=PanResponder.create({
  onMoveShouldSetPanResponderCapture:(_,g)=>mayNavigate()&&!navigation.current.tools&&storyDragAxis(g.dx,g.dy)!==null,
  onPanResponderGrant:(_,g)=>{lockedAxis.current=storyDragAxis(g.dx,g.dy);dragRef.current=true;setDragging(true);},
  onPanResponderMove:(_,g)=>{
   if(reduced)return;
   const axis=lockedAxis.current??(lockedAxis.current=storyDragAxis(g.dx,g.dy));
   travelX.set(axis==="horizontal"?Math.max(-54,Math.min(54,g.dx*.36)):0);
   travelY.set(axis==="vertical"?Math.max(0,Math.min(64,g.dy*.42)):0);
  },
  onPanResponderRelease:(_,g)=>{
   if(mayNavigate()){
    const intent=classifyStorySwipe(g.dx,g.dy,rtl);
    const axis=lockedAxis.current??storyDragAxis(g.dx,g.dy);
    if(isStoryEdgeBack(g.x0,width,g.dx,g.dy,rtl)){navigated.current=true;navigation.current.onClose();}
    else if(axis==="vertical"&&intent==="close"){navigated.current=true;navigation.current.onClose();}
    else if(axis==="horizontal"&&(intent==="next"||intent==="previous")&&navigation.current.moveAccount(intent==="next"?1:-1))navigated.current=true;
   }
   lockedAxis.current=null;resetDrag();
  },
  onPanResponderTerminate:()=>{lockedAxis.current=null;resetDrag();},
 });
 // Register after mount; creating PanResponder during render captures mutable gesture state.
 const registration=requestAnimationFrame(()=>setSwipeHandlers(responder.panHandlers));
 return ()=>cancelAnimationFrame(registration);
 },[mayNavigate,reduced,resetDrag,rtl,travelX,travelY,width]);
 const videoControls=useMemo(()=>video?{playing:!playbackPaused,expiresAt:current.expires_at,muted,initialPosition,onPosition:onVideoPosition,onReady:markReady,onProgress:onVideoProgress,onEnd:finish}:undefined,
  [video,playbackPaused,current.expires_at,muted,initialPosition,onVideoPosition,markReady,onVideoProgress,finish]);
 const safeToMount=foreground&&!expired;
 const age=formatNativeRelativeTime(language,current.created_at,labelNow);
 const name=current.author_id===uid?"Your Story":current.profiles?.display_name||"HoopCheck member";
 if(expired)return <View accessibilityViewIsModal style={{flex:1,backgroundColor:"#090909",justifyContent:"center",alignItems:"center",gap:12}}><Text accessibilityLiveRegion="polite" style={{color:"#fff"}}>This Story has expired.</Text><StoryIcon name="close" label="Close Story" action={onClose}/></View>;
 return <View accessibilityViewIsModal testID="hoopstories-viewer" style={{flex:1,backgroundColor:"#090909"}}>
   <StatusBar style="light" />
   <View style={StyleSheet.absoluteFill} {...swipeHandlers}
     accessibilityElementsHidden={Boolean(removal)} importantForAccessibility={removal?"no-hide-descendants":"auto"}>
    {safeToMount?<Animated.View style={[StyleSheet.absoluteFill,mediaStyle]}>
     <FeedMedia userId={uid} postId={current.id} reference={current.video_url||current.image_url} video={video} enabled story height={height}
      onStoryReady={markReady} onStoryFailure={markFailed} onStoryDisplayed={markDisplayed} storyVideoControls={videoControls}/>
    </Animated.View>:null}
    {ready&&safeToMount&&!tools&&!busy?<View style={[StyleSheet.absoluteFill,{direction:rtl?"rtl":"ltr",flexDirection:"row"}]}><StoryTapZone direction={-1} onHold={hold} onAdvance={advance}/><StoryTapZone direction={1} onHold={hold} onAdvance={advance}/></View>:null}
   </View>
   <LinearGradient pointerEvents="none" colors={["#101013","rgba(16,16,19,0)"]}
     style={{position:"absolute",top:0,left:0,right:0,height:paddingTop+76}} />
   <View pointerEvents={removal?"none":"box-none"} accessibilityElementsHidden={Boolean(removal)}
     importantForAccessibility={removal?"no-hide-descendants":"auto"}
     style={[StyleSheet.absoluteFill,{justifyContent:"space-between",paddingTop,paddingBottom,paddingLeft:Math.max(insets.left,screenInsets.left)+12,paddingRight:Math.max(insets.right,screenInsets.right)+12}]}>
    <View pointerEvents="box-none" style={{gap:6}}>
     <View pointerEvents="none" accessible accessibilityLabel={`Story ${activeIndex+1} of ${segments.length}`} style={{direction:rtl?"rtl":"ltr",flexDirection:"row",gap:3,paddingTop:5}}>
      {segments.map((row,index)=><View key={row.id} style={{flex:1,height:3,borderRadius:2,backgroundColor:"rgba(255,255,255,.42)",overflow:"hidden"}}>
       {index===activeIndex?<Animated.View style={[{height:3,backgroundColor:theme.accent},progressStyle]}/>:index<activeIndex?<View style={{width:"100%",height:3,backgroundColor:theme.accent}}/>:null}
      </View>)}
     </View>
     <View pointerEvents="box-none" style={{flexDirection:"row",alignItems:"center",gap:7}}>
      <View pointerEvents="none" style={{flex:1,backgroundColor:"rgba(20,20,20,.78)",borderRadius:theme.radius.card,borderCurve:"continuous",paddingHorizontal:theme.spacing.md,paddingVertical:theme.spacing.xs,flexDirection:"row",alignItems:"center",gap:8}}>
       <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden={true}>
        <ProfileAvatar name={current.profiles?.display_name||"HoopCheck member"} size={32} url={current.profiles?.avatar_url}/>
       </View>
       <View style={{flex:1,minWidth:0}}>
        <Text numberOfLines={1} style={{color:"#fff",fontWeight:"800"}}>{name}</Text>
        <Text style={{color:"#ececec",fontSize:12}}>{age} · {current.audience==="community"?"Community":"Followers"}</Text>
       </View>
      </View>
      {video?<StoryIcon name={muted?"volume-mute":"volume-high"} label={muted?"Unmute Story":"Mute Story"} action={()=>setMuted(value=>!value)}/>:null}
      <StoryIcon name={paused?"play":"pause"} label={paused?"Resume Story":"Pause Story"} action={()=>setPaused(value=>!value)}/>
      <StoryIcon name="close" label="Close Story" action={onClose} disabled={busy}/>
     </View>
    </View>
    <View pointerEvents="box-none" style={{gap:8}}>
     {message?<Text accessibilityLiveRegion="polite" style={{borderRadius:14,padding:10,backgroundColor:"rgba(20,20,20,.78)",color:"#fff"}}>{message}</Text>:null}
     {current.body?<Text numberOfLines={5} style={{borderRadius:14,padding:10,backgroundColor:"rgba(20,20,20,.78)",color:"#fff"}}>{current.body}</Text>:null}
     {renderPrivateReply?.(tools&&safeToMount&&!busy)}
     {tools?<ScrollView style={{maxHeight:height*.40,backgroundColor:theme.background,borderRadius:theme.radius.card,borderCurve:"continuous"}} contentContainerStyle={{padding:theme.spacing.md,gap:theme.spacing.sm}}>{children}</ScrollView>:null}
     <View pointerEvents="box-none" style={{flexDirection:"row",justifyContent:"space-between",gap:8}}>
      <StoryIcon name="chevron-back" label={canGoBack?"Previous Story":"Replay Story"} action={()=>advance(-1)} disabled={busy||!canGoBack&&(video||!ready)}/>
      <StoryIcon name={tools?"close":"ellipsis-horizontal"} label={tools?"Close Story actions":"Story actions"} action={()=>setTools(value=>!value)}/>
      <StoryIcon name="chevron-forward" label="Next Story" action={()=>advance(1)} disabled={busy}/>
     </View>
    </View>
   </View>
   {removal?<View accessibilityViewIsModal testID="story-remove-confirmation" onAccessibilityEscape={operationBusy?undefined:removal.cancel}
     style={[StyleSheet.absoluteFill,{backgroundColor:"rgba(8,8,10,.70)",justifyContent:"flex-end",paddingHorizontal:16,paddingTop,paddingBottom}]}>
     <GlassSurface solid style={{borderRadius:theme.radius.hero,borderColor:theme.border,borderWidth:1,borderTopColor:theme.accent,borderTopWidth:2}}>
      <ScrollView style={{maxHeight:Math.max(160,height-paddingTop-paddingBottom)}} contentContainerStyle={{padding:theme.spacing.lg,gap:12}}>
       <View style={{alignSelf:"flex-start",padding:9,borderRadius:theme.radius.control,backgroundColor:theme.errorSurface}}>
        <Ionicons accessible={false} name="trash-outline" size={21} color={theme.error}/>
       </View>
       <BrandHeading accessibilityRole="header" size="page">Remove your Story?</BrandHeading>
       <Text style={{...theme.type.body,color:theme.muted}}>This removes it from HoopStories.</Text>
       {message?<Text accessibilityRole="alert" style={{color:theme.error}}>{message}</Text>:null}
       <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
        <Button secondary disabled={operationBusy} style={{flexGrow:1,minWidth:110}} onPress={removal.cancel}>Cancel</Button>
        <Pressable accessibilityRole="button" accessibilityState={{disabled:operationBusy,busy:operationBusy}} disabled={operationBusy}
          onPress={removal.confirm} style={({pressed})=>({flexGrow:1,minWidth:132,minHeight:theme.touch.prominent,justifyContent:"center",alignItems:"center",
            paddingHorizontal:12,borderRadius:theme.radius.control,backgroundColor:theme.errorSurface,borderWidth:1,borderColor:theme.error,opacity:pressed?.7:1})}>
         <Text style={{...theme.type.body,fontWeight:"700",color:theme.error,textAlign:"center"}}>{operationBusy?"Removing…":"Remove Story"}</Text>
        </Pressable>
       </View>
      </ScrollView>
     </GlassSurface>
   </View>:null}
 </View>;
}
