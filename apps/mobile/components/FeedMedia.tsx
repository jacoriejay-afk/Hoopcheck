import {Image} from "expo-image";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core";
import {readFeedPhotoInMemory} from "../src/native/feedPhotoMemory";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { memo,useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import {feedInlineVideoHeight} from "../src/native/feedPlaybackPolicy";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useMotionSetting } from "../src/motion/Provider";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { FeedVideo } from "./FeedVideo";
import { StoryVideo,type StoryVideoControls } from "./StoryVideo";
import { BrandMark } from "./BrandLockup";
import { supabase } from "../src/lib/supabase";
import { authorizedFeedMediaGrant } from "../src/native/feedClient";
import { useEntryTheme } from "../src/theme";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
const project = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
type StoryDisplayGrant={identity:string;token:string;expiresAt:number;uri:string};
type StoryDisplayAttempt={identity:string;grant:StoryDisplayGrant;status:"pending"|"recorded"};
export const FeedMedia=memo(function FeedMedia({ userId, postId, reference, video = false, enabled, preload = false, loop = false, inlineAutoplay = false, inlineTimeline = false, height = 300, immersive = false, story = false, onStoryReady, storyVideoControls, onStoryFailure, onStoryDisplayed }: { userId: string; height?: number; postId: string; reference: string; video?: boolean; enabled: boolean; preload?: boolean; loop?: boolean; inlineAutoplay?: boolean; inlineTimeline?: boolean; immersive?: boolean; story?: boolean; onStoryReady?:(postId:string)=>void;storyVideoControls?:StoryVideoControls;onStoryFailure?:()=>void;onStoryDisplayed?:(postId:string)=>void }) {
  const theme = useEntryTheme();
  const reduced=useMotionSetting();
  const {language}=useNativeLanguage();
  const label=(value:string)=>nativeFeatureText(language,value);
  const [viewerIdentity,setViewerIdentity]=useState<string|null>(null);
  const shouldAuthorize = enabled || (preload && video); // Only the next eligible Reel can preauthorize.
  const mediaIdentity=JSON.stringify([userId,postId,reference,video]);
  const {height:viewportHeight}=useWindowDimensions();
  const [measuredWidth,setMeasuredWidth]=useState(0);
  const [videoAspect,setVideoAspect]=useState<{identity:string;ratio:number}|null>(null);
  const aspectIdentity=useRef(mediaIdentity);
  useLayoutEffect(()=>{aspectIdentity.current=mediaIdentity;},[mediaIdentity]);
  // Retain dimensions for this exact row across signed URL refresh and visibility
  // changes; do not use a previous account, post or reference's dimensions.
  const aspect=videoAspect?.identity===mediaIdentity?videoAspect.ratio:undefined;
  const reportVideoAspect=useCallback((ratio:number)=>{if(aspectIdentity.current===mediaIdentity)setVideoAspect(previous=>aspectIdentity.current!==mediaIdentity||previous?.identity===mediaIdentity?previous:{identity:mediaIdentity,ratio});},[mediaIdentity]);
  const frameHeight=video&&inlineTimeline?feedInlineVideoHeight(measuredWidth,aspect,height,viewportHeight):height;
  const [source, setSource] = useState<{ identity:string; uri: string } | null>(null);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const storyPosition=useRef<{identity:string;seconds:number}|null>(null);
  useLayoutEffect(()=>{if(storyPosition.current?.identity!==mediaIdentity)storyPosition.current=null;},[mediaIdentity]);
  const storyGrant=useRef<StoryDisplayGrant|null>(null);
  const displayReceipt=useRef<StoryDisplayAttempt|null>(null);
  const expiryRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fail = useCallback(() => { storyGrant.current=null; clearTimeout(expiryRef.current); setError(true); setSource(null); }, []);
  const recordDisplay=useCallback(async()=>{
    if(!story||!enabled)return;
    const grant=storyGrant.current;
    if(!grant||grant.identity!==mediaIdentity||grant.expiresAt<=Date.now()||source?.identity!==mediaIdentity||source.uri!==grant.uri)return;
    // A real display callback also completes the photo loading state if the
    // native loader omitted its earlier onLoad callback.
    if(!video)setLoadedUri(source.uri);
    if(!onStoryDisplayed||Platform.OS==="web"||AppState.currentState!=="active")return;
    const prior=displayReceipt.current;
    if(prior?.identity===mediaIdentity&&(prior.status==="recorded"||prior.grant===grant))return;
    const attempt={identity:mediaIdentity,grant,status:"pending" as const};
    displayReceipt.current=attempt;
    const receiptController=new AbortController();
    const receiptDeadline=setTimeout(()=>receiptController.abort(),4000);
    try {
      const latest=await awaitAbortable(()=>supabase.auth.getSession(),receiptController.signal,"Story view verification timed out");
      if(displayReceipt.current!==attempt||storyGrant.current!==grant||latest.error||latest.data.session?.user.id!==userId||!sameAuthSessionToken(grant.token,latest.data.session.access_token)||grant.expiresAt<=Date.now()||AppState.currentState!=="active")return;
      onStoryDisplayed(postId);
      if(displayReceipt.current===attempt)displayReceipt.current={...attempt,status:"recorded"};
    } catch { /* Never infer a receipt when session recheck fails. */ }
    finally {
      clearTimeout(receiptDeadline);
      if(displayReceipt.current===attempt)displayReceipt.current=null;
    }
  },[story,enabled,onStoryDisplayed,mediaIdentity,userId,postId,video,source]);
  useEffect(() => {
    let active = true;
    storyGrant.current=null;
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let objectUrl:string|undefined;
    setError(false);setSource(null);setLoadedUri(null);
    if (!shouldAuthorize) { setSource(null); return () => { active = false; }; }
    const deadline = setTimeout(() => controller.abort(), story ? 12000 : 15000);
    const load = async () => {
      try {
        const { data, error: sessionError } = await awaitAbortable(()=>supabase.auth.getSession(),controller.signal,"Media authorization timed out");
        if (sessionError || !data.session || data.session.user.id !== userId) throw new Error("Missing session");
        const token=data.session.access_token;
        const {uri,expiresAt}=await authorizedFeedMediaGrant(origin,project,token,postId,reference,controller.signal,firstPartyJsonFetch);
        const image=Platform.OS==="web"&&!video?await awaitAbortable(()=>readFeedPhotoInMemory(uri,controller.signal),controller.signal,"Photo loading timed out"):null;
        const latest=await awaitAbortable(()=>supabase.auth.getSession(),controller.signal,"Media session check timed out");
        if(!active)return;
        if(controller.signal.aborted)throw Error("Media authorization timed out");
        if(latest.error||latest.data.session?.user.id!==userId||!sameAuthSessionToken(token,latest.data.session.access_token)||!expiresAt||expiresAt<=Date.now())throw Error("Account or access changed");
        objectUrl=image?URL.createObjectURL(image):undefined;
        if(story)storyGrant.current={identity:mediaIdentity,token,expiresAt,uri:objectUrl??uri};
        setSource({identity:mediaIdentity,uri:objectUrl??uri});
        if(!video||inlineTimeline){
          // The selected Feed video is short-lived too; reauthorize rather than replay an expired URL.
          const remaining=expiresAt-Date.now();
          expiry=setTimeout(()=>{
            setSource(null);
            if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=undefined;}
            setRevision(value=>value+1);
          },Math.max(1,video ? remaining : Math.min(50000,remaining)));
          expiryRef.current=expiry;
        } else if(story&&video){
          // Story playback can outlive its signed grant. Reauthorize before expiry.
          expiry=setTimeout(()=>{setSource(null);setRevision(value=>value+1);},Math.max(1,expiresAt-Date.now()-1500));
          expiryRef.current=expiry;
        }
      } catch { if (active) { storyGrant.current=null; setError(true); setSource(null); } }
      finally { clearTimeout(deadline); }
    };
    void load();
    return () => { active = false; storyGrant.current=null; controller.abort(); clearTimeout(deadline); clearTimeout(expiry); if(objectUrl)URL.revokeObjectURL(objectUrl); };
  }, [shouldAuthorize, userId, postId, reference, revision, video, mediaIdentity, story, inlineTimeline]);
  const uri=shouldAuthorize&&source?.identity===mediaIdentity?source.uri:null;
  // Native image decoding has no guaranteed callback. Never leave the Story on
  // an infinite spinner, and reauthorize on an explicit retry rather than
  // reusing a failed signed URL. Clean up on owner/Story change or unmount.
  useEffect(()=>{
    if(!story||video||!enabled||!uri||loadedUri===uri||error)return;
    const deadline=setTimeout(fail,8000);
    return ()=>clearTimeout(deadline);
  },[story,video,enabled,uri,loadedUri,error,fail]);
  const viewerOpen=immersive&&!video&&enabled&&viewerIdentity===mediaIdentity;
  useEffect(()=>{ if (viewerIdentity!==null && (!enabled || !immersive || video || viewerIdentity!==mediaIdentity)) setViewerIdentity(null); },[enabled,immersive,video,mediaIdentity,viewerIdentity]);
  const closeViewer=()=>setViewerIdentity(null);
  useEffect(()=>{if(story&&!video&&enabled&&uri&&loadedUri===uri&&!error)onStoryReady?.(postId);},[story,video,enabled,uri,loadedUri,error,onStoryReady,postId]);
  useEffect(()=>{if(story&&error)onStoryFailure?.();},[story,error,onStoryFailure]);
  // Photos, Stories and non-timeline videos keep their existing layout; the
  // one authorized active timeline player may report its own track aspect.
  // Native timeline photos fit this same bounded frame in full; never crop an image
  // merely to fill the viewport. The existing web treatment remains unchanged.
  return <View onLayout={video&&inlineTimeline?event=>{const next=event.nativeEvent.layout.width;setMeasuredWidth(previous=>previous===next?previous:next);}:undefined} style={{ ...(video||story?{height:frameHeight}:immersive?{width:"100%",aspectRatio:4/5,maxHeight:600,minHeight:120}:{width:"100%",aspectRatio:4/3,maxHeight:260,minHeight:120}), backgroundColor: story?"#090909":theme.elevatedSurface, borderRadius: immersive||story?0:16, overflow: "hidden", justifyContent: "center" }}>
    {!shouldAuthorize ? <Text style={{ color: theme.muted, padding: 16 }}>Media loads when visible.</Text> : error ? <Pressable accessibilityRole="button" testID={story?"story-media-retry":undefined} onPress={() => setRevision(value => value + 1)} style={{ minHeight: 48, padding: 16,alignItems:story?"center":undefined }}><Text style={{ color: story?"#fff":theme.accent }}>{story?"Story couldn’t load. Tap to retry.":"Media unavailable. Tap to retry."}</Text></Pressable> : !uri ? story?<View style={{alignItems:"center",gap:10}}><ActivityIndicator accessibilityLabel="Authorizing media" color="#fff"/><Text style={{color:"#fff"}}>Loading Story…</Text></View>:<ActivityIndicator accessibilityLabel="Authorizing media" color={theme.accent} /> : video ? story&&storyVideoControls?<StoryVideo key={uri} uri={uri} height={height} controls={{...storyVideoControls,initialPosition:storyPosition.current?.identity===mediaIdentity?storyPosition.current.seconds:storyVideoControls.initialPosition,onPosition:seconds=>{storyPosition.current={identity:mediaIdentity,seconds};storyVideoControls.onPosition?.(seconds);}}} onDisplay={recordDisplay} onFailure={fail}/>:<FeedVideo height={frameHeight} uri={uri} enabled={enabled} loop={loop} autoplay={inlineAutoplay} hoopFeedPlayer={inlineTimeline} onAspectRatio={inlineTimeline&&aspect===undefined?reportVideoAspect:undefined} onFailure={fail} /> : <><Image key={uri} accessibilityLabel="HoopFeed photo" accessible source={{ uri }} autoplay={!reduced&&!viewerOpen} cachePolicy="none" recyclingKey={mediaIdentity} style={{ width: "100%", height:"100%" }} contentFit={immersive&&!story&&Platform.OS==="web"?"cover":"contain"} transition={immersive&&!reduced?160:0} onLoad={()=>setLoadedUri(uri)} onDisplay={story?recordDisplay:undefined} onError={fail} />{loadedUri !== uri ? story?<View pointerEvents="none" style={{position:"absolute",alignSelf:"center",alignItems:"center",gap:10}}><ActivityIndicator accessibilityLabel="Loading photo" color="#fff"/><Text style={{color:"#fff"}}>Loading Story…</Text></View>:<ActivityIndicator accessibilityLabel="Loading photo" color={theme.accent} style={{position:"absolute",alignSelf:"center"}} /> : null}</>}
    {enabled && uri && !error && (video || loadedUri === uri) ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: story?122:8, right: 8, flexDirection: "row", gap: 4, alignItems: "center", borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, backgroundColor: "rgba(8,8,8,.78)" }}><BrandMark size={18} ink="#F4F4F4" /><Text style={{ color: "#F4F4F4", fontSize: 11, fontWeight: "700" }}>HoopCheck</Text></View> : null}
    {immersive && !video && enabled && uri && loadedUri===uri && !error ? <Pressable testID="feed-open-photo" accessibilityRole="button" accessibilityLabel={label("Open photo full screen")}
      onPress={()=>setViewerIdentity(mediaIdentity)} style={{position:"absolute",top:0,right:0,bottom:0,left:0,alignItems:"flex-end",justifyContent:"flex-end",padding:12}}>
      <View pointerEvents="none" style={{minWidth:44,minHeight:44,borderRadius:22,backgroundColor:"rgba(8,8,8,.78)",alignItems:"center",justifyContent:"center"}}>
        <Ionicons accessible={false} name="expand-outline" size={22} color="#fff" />
      </View>
    </Pressable> : null}
    {viewerOpen ? <Modal visible presentationStyle="fullScreen" animationType={reduced?"none":"fade"} onRequestClose={closeViewer}>
      <SafeAreaView testID="feed-fullscreen-photo" accessibilityViewIsModal style={{flex:1,backgroundColor:"#090909"}}>
        <View style={{padding:12,flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
          <BrandMark size={25} ink="#F4F4F4" />
          <Pressable accessibilityRole="button" accessibilityLabel={label("Close photo")} onPress={closeViewer}
            style={{minWidth:48,minHeight:48,justifyContent:"center",alignItems:"center",borderRadius:24,backgroundColor:"#242424"}}>
            <Ionicons accessible={false} name="close" size={26} color="#fff" />
          </Pressable>
        </View>
        <View style={{flex:1,justifyContent:"center",alignItems:"center"}}>
          {uri&&!error?<Image key={uri} accessibilityLabel="HoopFeed full-screen photo" accessible source={{uri}} autoplay={!reduced} cachePolicy="none"
            recyclingKey={mediaIdentity} style={{width:"100%",height:"100%"}} contentFit="contain" onError={fail}/> :
            error ? <Pressable accessibilityRole="button" onPress={()=>setRevision(value=>value+1)} style={{minHeight:48,padding:16}}><Text style={{color:"#fff"}}>{label("Try again")}</Text></Pressable> :
            <ActivityIndicator accessibilityLabel={label("Loading photo")} color="#fff"/>}
        </View>
      </SafeAreaView>
    </Modal> : null}
  </View>;
});
