import Animated, { FadeIn } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { useHaptics } from "../src/native/haptics";
import { HoopStoryRing } from "./HoopStoryRing";
import { firstPartyMediaFetch } from "../src/native/firstPartyJsonFetch";
import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import { Alert,AppState,Image,Modal,PanResponder,Platform,Pressable,ScrollView,Text,TextInput,View,useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { choosePhoto,capturePhoto,chooseVideo,captureVideo,uploadVideoFile,expoPhotoBody,type Photo,type Video } from "../src/native/mediaSelection";
import { deleteOwnedFeedPost } from "../src/native/feedClient";
import { PublicationUnconfirmed } from "../src/native/mediaClient";
import { readPhotoStories,publishPhotoStory,storyVisible,adjacentStoryId,communityPhotoStoriesEnabled,type StoryAudience,type Story,type StoryCursor } from "../src/native/photoStories";
import { randomUUID } from "expo-crypto";
import {publishReviewedVideoStory,readVideoStoryStatus,readMyVideoStoryJobs,videoStoryPhaseLabel,type VideoStoryJob,type VideoStoryPhase} from "../src/native/storyVideoReview";
import { uploadStoryDraft } from "../src/native/storyVideoStaging";
import { FeedVideo } from "./FeedVideo";
import { FeedMedia } from "./FeedMedia";
import { FeedReport } from "./FeedReport";
const reviewStatusEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_REVIEW_LIFECYCLE_ENABLED==="true";
const reviewedPublicationEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED==="true";
const stagingEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_STAGING_ENABLED==="true";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Props={uid:string;initialStoryId?:string;canWrite:boolean;blockedIds:string[];onClose:()=>void;onBlock:(author:string)=>Promise<void>};
export function PhotoStories({uid,initialStoryId,canWrite,blockedIds,onClose,onBlock}:Props){
 const t=useEntryTheme();
 const {height}=useWindowDimensions();
 const initialEntry=useRef(initialStoryId);
 const [readyId,setReadyId]=useState<string|null>(null),[paused,setPaused]=useState(false);
 const reduced = useMotionSetting();
 const haptic=useHaptics();
 const [rows,setRows]=useState<Story[]>([]),[next,setNext]=useState<StoryCursor|null>(null),[selected,setSelected]=useState<string|null>(null);
 const [photo,setPhoto]=useState<Photo|null>(null),[caption,setCaption]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(false),[now,setNow]=useState(()=>Date.now());
 const [audience,setAudience]=useState<StoryAudience>("followers");
 const [videoPhase,setVideoPhase]=useState<VideoStoryPhase|null>(null);
 const [videoDraft,setVideoDraft]=useState<Video|null>(null),[videoJobs,setVideoJobs]=useState<VideoStoryJob[]>([]);
 const [videoId,setVideoId]=useState<string|null>(null),[staged,setStaged]=useState(false),[transfer,setTransfer]=useState<number|null>(null);
 const previewFailure=useCallback(()=>setMessage("This clip could not be previewed. Choose another video."),[]);
 const alive=useRef(false),locked=useRef(false),controller=useRef<AbortController|null>(null),closeRef=useRef(onClose);
 useEffect(()=>{closeRef.current=onClose;},[onClose]);
 const close=useCallback(()=>{alive.current=false;controller.current?.abort();closeRef.current();},[]);
 const refresh=useCallback(async(cursor?:StoryCursor)=>{
  if(!alive.current||locked.current)return;
  locked.current=true;setBusy(true);setMessage("");
  if(!cursor){setRows([]);setSelected(null);setNext(null);}
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),12000);
  try{
   const page=await readPhotoStories(supabase,uid,abort.signal,cursor,new Date(),communityPhotoStoriesEnabled,reviewedPublicationEnabled);
   if(alive.current&&!abort.signal.aborted){setRows(previous=>cursor?[...new Map([...previous,...page.stories].map(row=>[row.id,row])).values()]:page.stories);setNext(page.next);setNow(Date.now());if(!cursor&&initialEntry.current){const id=initialEntry.current;initialEntry.current=undefined;if(page.stories.some(row=>row.id===id&&storyVisible(row)))setSelected(id);}}
  }catch(error){if(alive.current){setRows([]);setSelected(null);setNext(null);setMessage(error instanceof Error?error.message:"Stories unavailable.");}}
  finally{clearTimeout(deadline);locked.current=false;if(alive.current)setBusy(false);}
 },[uid]);
 useEffect(()=>{
  alive.current=true;void refresh();
  const timer=setInterval(()=>setNow(Date.now()),1000);
  const sub=AppState.addEventListener("change",state=>{if(state==="background")close();});
  return()=>{alive.current=false;controller.current?.abort();clearInterval(timer);sub.remove();};
 },[refresh,close]);
 async function pick(camera:boolean){
  if(!alive.current||locked.current||!canWrite||uncertain)return;
  locked.current=true;setBusy(true);setMessage("");
  try{const result=await(camera?capturePhoto():choosePhoto());if(alive.current&&result){setPhoto(result);setVideoDraft(null);}}
  catch(error){if(alive.current)setMessage(error instanceof Error?error.message:"Photo unavailable.");}
  finally{locked.current=false;if(alive.current)setBusy(false);}
 }
 // Private staging is independently gated; publication remains unavailable.
 async function pickVideo(camera:boolean){
  if(!alive.current||locked.current||!canWrite||uncertain)return;
  locked.current=true;setBusy(true);setMessage("");
  try{
   const result=await(camera?captureVideo():chooseVideo());
   if(alive.current&&result){if(!result.durationMs||result.durationMs>60000)throw Error("Choose a video with known duration up to 60 seconds.");setVideoDraft(result);setPhoto(null);setVideoId(randomUUID());setStaged(false);setVideoPhase(null);}
  }catch(error){if(alive.current)setMessage(error instanceof Error?error.message:"Video unavailable.");}
  finally{locked.current=false;if(alive.current)setBusy(false);}
 }
 async function stageVideo(){
  if(!stagingEnabled||!alive.current||locked.current||!canWrite||!videoDraft||!videoId||!videoDraft.durationMs||staged)return;
  locked.current=true;setBusy(true);setTransfer(0);setMessage("");
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),180000);
  try{
   const {data,error}=await supabase.auth.getSession();
   if(error||data.session?.user.id!==uid||abort.signal.aborted||!alive.current)throw Error("Verify your account.");
   const token=data.session.access_token,verified=await supabase.auth.getUser(token);
   if(verified.error||verified.data.user?.id!==uid||abort.signal.aborted||!alive.current)throw Error("Verify your account.");
   await uploadStoryDraft(origin,process.env.EXPO_PUBLIC_SUPABASE_URL||"",uid,token,{id:videoId,content_type:videoDraft.type,size:videoDraft.size,duration_ms:videoDraft.durationMs},abort.signal,(url,headers,signal)=>uploadVideoFile(url,headers,videoDraft,signal,fraction=>{if(!signal.aborted&&alive.current)setTransfer(fraction);}));
   const current=await supabase.auth.getSession();
   if(current.error||current.data.session?.user.id!==uid||current.data.session.access_token!==token||abort.signal.aborted||!alive.current)throw Error("Session changed.");
   setStaged(true);setMessage("Private video staged. Awaiting visual and audio moderation. Not published.");
  }catch{if(alive.current)setMessage("Private staging was not confirmed. Retry this same draft; it has not been published.");}
  finally{clearTimeout(deadline);locked.current=false;if(alive.current){setBusy(false);setTransfer(null);}}
 }
 async function refreshVideoStatus(){
  if(!reviewStatusEnabled||!videoId||!staged||locked.current||!alive.current)return;
  locked.current=true;setBusy(true);
  const abort=new AbortController();controller.current=abort;const timer=setTimeout(()=>abort.abort(),12000);
  try{
   const session=await supabase.auth.getSession();
   if(session.error||session.data.session?.user.id!==uid||abort.signal.aborted)throw Error("Verify account.");
   const token=session.data.session.access_token;
   const phase=await readVideoStoryStatus(origin,token,videoId,abort.signal);
   const latest=await supabase.auth.getSession();
   if(latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==token||!alive.current||abort.signal.aborted)throw Error("Account changed.");
   setVideoPhase(phase);setMessage(videoStoryPhaseLabel[phase]);
  }catch{if(alive.current){setVideoPhase(null);setMessage("Processing status could not be verified.");}}
  finally{clearTimeout(timer);locked.current=false;if(alive.current)setBusy(false);}
 }
 async function refreshVideoJobs(){
  if(!reviewStatusEnabled||!alive.current||locked.current)return;
  locked.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;const timeout=setTimeout(()=>abort.abort(),12000);
  try{
   const session=await supabase.auth.getSession(),token=session.data.session?.access_token;
   if(session.error||!token||session.data.session?.user.id!==uid||!alive.current||abort.signal.aborted)throw Error("Verify account.");
   const result=await readMyVideoStoryJobs(origin,token,abort.signal);
   const after=await supabase.auth.getSession();
   if(!alive.current||abort.signal.aborted||after.error||after.data.session?.user.id!==uid||after.data.session.access_token!==token)throw Error("Account changed.");
   setVideoJobs(result);
  }catch{if(alive.current){setVideoJobs([]);setMessage("Private video status unavailable.");}}
  finally{clearTimeout(timeout);locked.current=false;if(alive.current)setBusy(false);}
 }
 async function publishReviewed(job:string){
  if(!reviewedPublicationEnabled||!canWrite||locked.current||!alive.current)return;
  locked.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;const timer=setTimeout(()=>abort.abort(),15000);let success=false;
  try{await publishReviewedVideoStory(supabase,uid,job,abort.signal);if(alive.current&&!abort.signal.aborted){success=true;setVideoDraft(null);setVideoId(null);setStaged(false);setVideoPhase(null);setVideoJobs(previous=>previous.filter(j=>j.id!==job));}}
  catch(e){if(alive.current)setMessage(e instanceof Error?e.message:"Publication unavailable.");}
  finally{clearTimeout(timer);locked.current=false;if(alive.current)setBusy(false);}
  if(success&&alive.current){await refresh();if(alive.current)setMessage("Reviewed video published to followers for 24 hours.");}
 }
 async function publish(){
  if(!alive.current||locked.current||!canWrite||!photo||videoDraft||uncertain)return;
  locked.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),30000);let success=false;
  try{
   const {data,error}=await supabase.auth.getSession();
   if(error||data.session?.user.id!==uid||!alive.current||abort.signal.aborted)throw Error("Verify your account.");
   const verified=await supabase.auth.getUser(data.session.access_token);
   if(verified.error||verified.data.user?.id!==uid||!alive.current||abort.signal.aborted)throw Error("Verify your account.");
   const currentSession=await supabase.auth.getSession();
   if(currentSession.error||currentSession.data.session?.user.id!==uid||currentSession.data.session.access_token!==data.session.access_token||!alive.current||abort.signal.aborted)throw Error("Account changed.");
   await publishPhotoStory(origin,uid,data.session.access_token,caption,photo,abort.signal,expoPhotoBody,firstPartyMediaFetch,audience);
   if(alive.current&&!abort.signal.aborted){setPhoto(null);setCaption("");setUncertain(false);success=true;}
  }catch(error){if(alive.current){setMessage(error instanceof Error?error.message:"Story unavailable.");setUncertain(error instanceof PublicationUnconfirmed);}}
  finally{clearTimeout(deadline);locked.current=false;if(alive.current)setBusy(false);}
  if(success&&alive.current){await refresh();if(alive.current)setMessage("Story published for the selected audience for 24 hours.");}
 }
 async function remove(post:Story){
  if(locked.current||post.author_id!==uid||!alive.current)return;
  locked.current=true;setBusy(true);
  try{const {data,error}=await supabase.auth.getSession();if(error||data.session?.user.id!==uid||!alive.current)throw Error("Verify your account.");await deleteOwnedFeedPost(supabase,uid,post.id);if(alive.current){setRows(previous=>previous.filter(row=>row.id!==post.id));setSelected(null);setMessage("Story removed.");}}
  catch{if(alive.current)setMessage("Removal could not be confirmed. Refresh before retrying.");}
  finally{locked.current=false;if(alive.current)setBusy(false);}
 }
 const visible=rows.filter(row=>storyVisible(row,now)&&!blockedIds.includes(row.author_id));
 const current=visible.find(row=>row.id===selected);
 const storyIndex=current?visible.findIndex(row=>row.id===current.id):-1;
 const currentId=current?.id;
 const previousId=currentId?adjacentStoryId(visible,currentId,-1,now):null;
 const nextId=currentId?adjacentStoryId(visible,currentId,1,now):null;
 const move=useCallback((direction:-1|1)=>{haptic("tab");setReadyId(null);setPaused(false);setSelected(direction===1?nextId:previousId);},[haptic,nextId,previousId]);
 const swipe=useMemo(()=>PanResponder.create({onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>24&&Math.abs(g.dx)>Math.abs(g.dy)*1.5,onPanResponderRelease:(_,g)=>{if(g.dx<-45&&nextId)move(1);else if(g.dx>45&&previousId)move(-1);}}),[move,nextId,previousId]);
 const mediaReady=useCallback(()=>{if(currentId)setReadyId(currentId);},[currentId]);
 useEffect(()=>{if(!currentId||current?.video_url||readyId!==currentId||paused||busy||reduced)return;const timer=setTimeout(()=>{setReadyId(null);setSelected(nextId);},6000);return()=>clearTimeout(timer);},[currentId,current?.video_url,readyId,paused,busy,reduced,nextId]);
 useEffect(()=>{if(selected&&!currentId){setSelected(null);setReadyId(null);setPaused(false);}},[selected,currentId]);
 if(current)return <Modal visible presentationStyle="fullScreen" animationType={reduced?"none":"fade"} onRequestClose={()=>{setSelected(null);setReadyId(null);setPaused(false);}}><SafeAreaView accessibilityViewIsModal style={{flex:1,backgroundColor:t.background}}>
  <View style={{paddingHorizontal:12,paddingTop:6,gap:7}}><View accessibilityLabel={`Story ${storyIndex+1} of ${visible.length}`} style={{flexDirection:"row",gap:3}}>{visible.map((row,index)=><View key={row.id} style={{flex:1,height:3,borderRadius:2,backgroundColor:index<=storyIndex?t.accent:t.border}}/>)}</View>
   <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><Text numberOfLines={1} style={{flex:1,color:t.foreground,fontWeight:"800",fontSize:16}}>{current.author_id===uid?"Your Story":current.profiles?.display_name||"HoopCheck member"}</Text><Button secondary onPress={()=>{setSelected(null);setReadyId(null);setPaused(false);}}>Close</Button></View>
   <Text style={{color:t.muted,fontSize:12}}>{current.audience==="community"?"Community":"Followers"} · Expires {new Date(current.expires_at).toLocaleString()}</Text>
  </View>
  <ScrollView contentContainerStyle={{flexGrow:1,padding:8,gap:8}}>
   <View {...swipe.panHandlers} style={{flex:1,justifyContent:"center"}}><FeedMedia key={current.id} userId={uid} postId={current.id} reference={current.video_url||current.image_url} video={!!current.video_url} enabled={true} story height={Math.max(220,height*.56)} onStoryReady={mediaReady}/></View>
   {current.body?<Text style={{color:t.foreground,paddingHorizontal:8}}>{current.body}</Text>:null}
   <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:6}}><Button secondary disabled={!previousId||busy} onPress={()=>move(-1)}>Previous</Button>{!current.video_url&&!reduced?<Button secondary onPress={()=>setPaused(value=>!value)}>{paused?"Resume":"Pause"}</Button>:null}<Button secondary disabled={busy} onPress={()=>move(1)}>{nextId?"Next":"Done"}</Button></View>
   <View onTouchStart={()=>setPaused(true)} style={{gap:5}}>{current.author_id===uid?<Button secondary disabled={busy} onPress={()=>Alert.alert("Remove your Story?","This removes the Story from HoopCheck.",[{text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:()=>void remove(current)}])}>Remove Story</Button>:<><FeedReport uid={uid} postId={current.id} authorId={current.author_id} active={()=>alive.current&&storyVisible(current)}/><Button secondary disabled={busy} onPress={()=>{setSelected(null);void onBlock(current.author_id);}}>Block account</Button></>}</View>
   {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
  </ScrollView>
 </SafeAreaView></Modal>;
 return <Modal visible presentationStyle="fullScreen" animationType={reduced?"none":"slide"} onRequestClose={close}><SafeAreaView style={{flex:1,backgroundColor:t.background}}>
  <View style={{padding:12,flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><Text accessibilityRole="header" style={{color:t.foreground,fontSize:22,fontWeight:"800"}}>HoopStories</Text><Button secondary onPress={close}>Close</Button></View>
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:14,gap:12}}>
   <Text style={{color:t.muted}}>Photos are visible to the selected eligible audience for 24 hours. Expiration is not a promise that downloaded copies are erased.</Text>
   {visible.length?<View style={{gap:8}}><Text accessibilityRole="header" style={{color:t.foreground,fontSize:16,fontWeight:"800"}}>Stories from your network</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:14,paddingVertical:4}}>{visible.map((row,index)=>{const name=row.author_id===uid?"Your Story":row.profiles?.display_name||"HoopCheck member";const active=current?.id===row.id;return <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`View Story by ${name}`} accessibilityState={{selected:active}} onPress={()=>{haptic("tab");setReadyId(null);setPaused(false);setSelected(row.id);}} style={({pressed})=>({width:80,alignItems:"center",gap:5,minHeight:90,opacity:pressed?.72:1})}><HoopStoryRing selected={active} animate={index<8}><View style={{flex:1,width:"100%",borderRadius:26,backgroundColor:t.elevatedSurface,alignItems:"center",justifyContent:"center"}}><Text accessible={false} style={{color:t.foreground,fontWeight:"800",fontSize:18}}>{Array.from(name.trim())[0]?.toUpperCase()||"H"}</Text></View></HoopStoryRing><Text numberOfLines={2} style={{color:t.foreground,textAlign:"center",fontSize:12}}>{name}</Text></Pressable>;})}</ScrollView></View>:null}
   {!visible.length?<Text style={{color:t.muted}}>No accessible Stories on this page.</Text>:null}
   {canWrite?<View style={{gap:8,borderTopWidth:1,borderColor:t.border,paddingTop:12}}>
    <Text style={{color:t.foreground,fontWeight:"700"}}>Create a Story</Text>
    {photo?<Image accessibilityLabel="Selected Story photo" source={{uri:photo.uri}} resizeMode="contain" style={{height:220,width:"100%"}}/>:null}
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}><Button secondary disabled={busy||uncertain} onPress={()=>void pick(false)}>{photo?"Replace photo":"Choose photo"}</Button>{Platform.OS!=="web"?<Button secondary disabled={busy||uncertain} onPress={()=>void pick(true)}>{photo?"Retake":"Take photo"}</Button>:null}{photo&&!uncertain?<Button secondary disabled={busy} onPress={()=>setPhoto(null)}>Remove photo</Button>:null}</View>
    {videoDraft?<View style={{gap:8}}>
      <FeedVideo key={videoDraft.uri} uri={videoDraft.uri} enabled={false} loop={false} height={220} onFailure={previewFailure}/>
      <Text style={{color:t.muted}}>Private device preview · {(videoDraft.size/1024/1024).toFixed(1)} MB. {staged?"Staged privately; awaiting moderation.":"This clip has not been confirmed as uploaded or moderated."}</Text>
      {reviewStatusEnabled&&staged?<View style={{gap:6}}><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{videoPhase?videoStoryPhaseLabel[videoPhase]:"Processing status not checked."}</Text><Button secondary disabled={busy} onPress={()=>void refreshVideoStatus()}>Check video processing status</Button></View>:null}
      {stagingEnabled&&!staged?<Button disabled={busy} onPress={()=>void stageVideo()}>Stage privately for moderation</Button>:null}
      {transfer!==null?<><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{transfer === 1 ? "Private transfer complete · checking receipt…" : "Uploading privately…"}</Text><Button secondary onPress={()=>controller.current?.abort()}>Cancel upload</Button></>:null}
      <Button secondary disabled={busy} onPress={()=>{setVideoDraft(null);setVideoId(null);setStaged(false);setVideoPhase(null);}}>Discard local preview</Button>
    </View>:null}
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      <Button secondary disabled={busy||uncertain} onPress={()=>void pickVideo(false)}>{videoDraft?"Replace video preview":"Choose video to preview"}</Button>
      {Platform.OS!=="web"?<Button secondary disabled={busy||uncertain} onPress={()=>void pickVideo(true)}>Record video to preview</Button>:null}
    </View>
    {videoDraft?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{reviewedPublicationEnabled?"Video publication requires explicit visual and audio approval. Check your video jobs to publish a reviewed clip.":"Video Stories cannot be published until both visual and audio safety checks are available. Only photo publishing is available."}</Text>:null}
    <TextInput accessibilityLabel="Story caption" value={caption} maxLength={2000} editable={!busy&&!uncertain} onChangeText={setCaption} placeholder="Add a caption (optional)" placeholderTextColor={t.muted} style={{color:t.foreground,borderWidth:1,borderColor:t.border,minHeight:48,padding:12,borderRadius:12}}/>
    {communityPhotoStoriesEnabled?<View style={{gap:6}}><Text style={{color:t.foreground}}>Story audience</Text><Button secondary disabled={busy||uncertain} onPress={()=>setAudience("followers")}>{audience==="followers"?"✓ ":""}Followers</Button><Button secondary disabled={busy||uncertain} onPress={()=>setAudience("community")}>{audience==="community"?"✓ ":""}Eligible HoopCheck community</Button></View>:null}
    <Button disabled={!photo||Boolean(videoDraft)||busy||uncertain} onPress={()=>void publish()}>{audience==="community"?"Post to eligible community":"Post to followers"} · 24h</Button>
    {uncertain?<Text style={{color:t.muted}}>Publication was uncertain. Refresh and review before closing this draft. Do not repost automatically.</Text>:null}
   </View>:null}
   {reviewStatusEnabled?<View style={{gap:6}}><Button secondary disabled={busy} onPress={()=>void refreshVideoJobs()}>Check my previous video jobs</Button>{videoJobs.map(j=><View key={j.id} style={{gap:4}}><Text style={{color:t.muted}}>{new Date(j.created_at).toLocaleString()} · {videoStoryPhaseLabel[j.phase]}</Text>{reviewedPublicationEnabled&&canWrite&&j.phase==="review_approved"?<Button secondary disabled={busy} onPress={()=>Alert.alert("Publish reviewed video?","Followers only, for 24 hours. No custom caption.",[{text:"Cancel",style:"cancel"},{text:"Publish",onPress:()=>void publishReviewed(j.id)}])}>Publish reviewed video</Button>:null}</View>)}</View>:null}
   <Button secondary disabled={busy} onPress={()=>void refresh()}>{busy?"Working…":"Refresh Stories"}</Button>
   {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
   {next?<Button secondary disabled={busy} onPress={()=>void refresh(next)}>Load more Stories</Button>:null}
  </ScrollView>
 </SafeAreaView></Modal>;
}
