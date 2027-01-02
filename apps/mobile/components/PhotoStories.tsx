import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { useMotionSetting } from "../src/motion/Provider";
import { useHaptics } from "../src/native/haptics";
import { HoopStoryRing } from "./HoopStoryRing";
import { ProfileAvatar } from "./ProfileAvatar";
import { firstPartyMediaFetch } from "../src/native/firstPartyJsonFetch";
import { useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore } from "react";
import { ActivityIndicator,Alert,AppState,FlatList,Image,Modal,Platform,Pressable,ScrollView,Text,TextInput,View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { choosePhoto,capturePhoto,chooseVideo,captureVideo,uploadVideoFile,expoPhotoBody,type Photo,type Video } from "../src/native/mediaSelection";
import { deleteOwnedFeedPost } from "../src/native/feedClient";
import { PublicationUnconfirmed } from "../src/native/mediaClient";
import { readPhotoStories,publishPhotoStory,storyVisible,adjacentStoryId,communityPhotoStoriesEnabled,type StoryAudience,type Story,type StoryCursor } from "../src/native/photoStories";
import { readOpenedStoryPage } from "../src/native/storyOpenPage";
import { randomUUID } from "expo-crypto";
import {publishReviewedVideoStory,readVideoStoryStatus,readMyVideoStoryJobs,videoStoryPhaseLabel,type VideoStoryJob,type VideoStoryPhase} from "../src/native/storyVideoReview";
import { stageVideoStoryDraft as uploadStoryDraft } from "../src/native/storyVideoStaging";
import { FeedVideo } from "./FeedVideo";
import { HoopStoryViewer } from "./HoopStoryViewer";
import { PrivateStoryReplyComposer,nativeStoryReplyReviewEnabled } from "./PrivateStoryReplyComposer";
import { StoryReactionBar } from "./StoryReactionBar";
import { createStoryReplyDraftCache } from "../src/native/storyReplyDraft";
import { storyPlaybackOrder } from "../src/native/storyPlayback";
import { useStoryRingViewport } from "../src/native/useStoryRingViewport";
import { getStoryRailViews, subscribeStoryRailViews } from "../src/native/storyRailViews";
import { ContentLoadingPlaceholder } from "./ContentLoadingPlaceholder";
import { FeedReport } from "./FeedReport";
import { hoopChatAttachmentsEnabled } from "../src/native/hoopChatAttachments";
import { ownStoryPhoto, storyPhotoHandoff, type OwnStoryPhoto } from "../src/native/storyPhotoHandoff";
import { prepareStoryPhoto, storyPhotoFile } from "../src/native/storyPhotoTransfer";
const reviewStatusEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_REVIEW_LIFECYCLE_ENABLED==="true";
const reviewedPublicationEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED==="true";
const stagingEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_STAGING_ENABLED==="true";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Props={uid:string;initialStoryId?:string;resumePaused?:boolean;resumeOffset?:number;onResumePosition?:(id:string,offset:number)=>void;onSelection?:(id:string)=>void;canWrite:boolean;blockedIds:string[];onClose:()=>void;onBlock:(author:string)=>Promise<void>};
export function PhotoStories({uid,initialStoryId,resumePaused=false,resumeOffset,onResumePosition,onSelection,canWrite,blockedIds,onClose,onBlock}:Props){
 const t=useEntryTheme(),router=useRouter(),screenInsets=useSafeAreaInsets();
 const initialEntry=useRef(initialStoryId),verifiedBlocks=useRef(blockedIds);
 const [pausedEntry]=useState(resumePaused?initialStoryId:undefined);
 const [pausedOffset]=useState(resumeOffset??0);
 useLayoutEffect(()=>{verifiedBlocks.current=blockedIds;},[blockedIds]);
 const [replyDrafts]=useState(createStoryReplyDraftCache);
 useEffect(()=>()=>replyDrafts.dropOwner(uid),[uid,replyDrafts]);
 const reduced = useMotionSetting();
 const haptic=useHaptics();
 const [rows,setRows]=useState<Story[]>([]),[next,setNext]=useState<StoryCursor|null>(null),[selected,setSelected]=useState<string|null>(null);
 const [photo,setPhoto]=useState<Photo|null>(null),[caption,setCaption]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(false),[now,setNow]=useState(()=>Date.now());
 const [railLoaded,setRailLoaded]=useState(false);
 const [removeTarget,setRemoveTarget]=useState<string|null>(null);
 const [chatTicket,setChatTicket]=useState<string|null>(null);
 const [audience,setAudience]=useState<StoryAudience>("followers");
 const [videoPhase,setVideoPhase]=useState<VideoStoryPhase|null>(null);
 const [videoDraft,setVideoDraft]=useState<Video|null>(null),[videoJobs,setVideoJobs]=useState<VideoStoryJob[]>([]);
 const [videoId,setVideoId]=useState<string|null>(null),[staged,setStaged]=useState(false),[transfer,setTransfer]=useState<number|null>(null);
 const previewFailure=useCallback(()=>setMessage("This clip could not be previewed. Choose another video."),[]);
 const alive=useRef(false),locked=useRef(false),controller=useRef<AbortController|null>(null),closeRef=useRef(onClose);
 useEffect(()=>{closeRef.current=onClose;},[onClose]);
 const close=useCallback(()=>{alive.current=false;controller.current?.abort();closeRef.current();},[]);
 const openChat = useCallback(() => {
  if (!chatTicket || !alive.current) return;
  close();
  router.push({pathname:"/messages",params:{storyPhoto:chatTicket}});
 },[chatTicket,close,router]);
 useEffect(() => {
  if (!chatTicket || Platform.OS === "ios") return;
  const frame = requestAnimationFrame(openChat);
  return () => cancelAnimationFrame(frame);
 },[chatTicket,openChat]);
 const refresh=useCallback(async(cursor?:StoryCursor)=>{
  if(!alive.current||locked.current)return;
  locked.current=true;setBusy(true);setMessage("");
  if(!cursor){setRailLoaded(false);setRows([]);setSelected(null);setNext(null);}
  const abort=new AbortController();controller.current=abort;const deadline=setTimeout(()=>abort.abort(),12000);
  try{
   const id=!cursor?initialEntry.current:undefined;
   const date=new Date();
   const page=await readOpenedStoryPage(
    ()=>readPhotoStories(supabase,uid,abort.signal,cursor,date,communityPhotoStoriesEnabled,reviewedPublicationEnabled),
    id?()=>readPhotoStories(supabase,uid,abort.signal,undefined,date,communityPhotoStoriesEnabled,reviewedPublicationEnabled,{id}):undefined,
    id,
    story=>{
     const openedAt=Date.now();
     if(!alive.current||abort.signal.aborted||!storyVisible(story,openedAt)||verifiedBlocks.current.includes(story.author_id))return;
     setRows([story]);setSelected(story.id);setNow(openedAt);setRailLoaded(true);setBusy(false);
    },
   );
   if(!alive.current||abort.signal.aborted)return;
   const stories=page.stories;
   setRows(previous=>cursor?[...new Map([...previous,...stories].map(row=>[row.id,row])).values()]:stories);
   setNext(page.next);setNow(Date.now());
   if(id){
    if(Platform.OS==="web")initialEntry.current=undefined;
    // A direct link may be retried, but it must never open another author's Story.
    if(stories.some(row=>row.id===id&&storyVisible(row)&&!verifiedBlocks.current.includes(row.author_id)))setSelected(id);
    else setMessage("This Story is no longer available.");
   }else if(Platform.OS!=="web"&&!cursor){
    const first=storyPlaybackOrder(stories.filter(row=>storyVisible(row)&&!verifiedBlocks.current.includes(row.author_id)))[0]?.[0];
    if(first)setSelected(first.id);
   }
  }catch(error){if(alive.current){setRows([]);setSelected(null);setNext(null);setMessage(error instanceof Error?error.message:"Stories unavailable.");}}
  finally{clearTimeout(deadline);locked.current=false;if(alive.current){if(!cursor)setRailLoaded(true);setBusy(false);}}
 },[uid]);
 useEffect(()=>{
  alive.current=true;void refresh();
  // The Feed releases this component on lost foreground, but retains only
  // the selected owner-scoped ID for a fresh signed read on return.
  const sub=AppState.addEventListener("change",state=>{if(state==="background")controller.current?.abort();});
  return()=>{alive.current=false;controller.current?.abort();sub.remove();};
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
   const receipt=await uploadStoryDraft(origin,process.env.EXPO_PUBLIC_SUPABASE_URL||"",uid,token,{id:videoId,content_type:videoDraft.type,size:videoDraft.size,duration_ms:videoDraft.durationMs},abort.signal,(url,headers,signal)=>uploadVideoFile(url,headers,videoDraft,signal,fraction=>{if(!signal.aborted&&alive.current)setTransfer(fraction);}),reviewStatusEnabled,firstPartyMediaFetch);
   const current=await supabase.auth.getSession();
   if(current.error||current.data.session?.user.id!==uid||current.data.session.access_token!==token||abort.signal.aborted||!alive.current)throw Error("Session changed.");
   setStaged(true);setVideoPhase(receipt.phase);
   setMessage(receipt.phase?videoStoryPhaseLabel[receipt.phase]:"Private video staged. Awaiting visual and audio moderation. Not published.");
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
   const phase=await readVideoStoryStatus(origin,token,videoId,abort.signal,firstPartyMediaFetch);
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
   const result=await readMyVideoStoryJobs(origin,token,abort.signal,firstPartyMediaFetch);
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
 async function savePhoto(story: OwnStoryPhoto) {
  if (locked.current || !alive.current) return;
  locked.current = true;setBusy(true);setMessage("");
  const request = new AbortController();controller.current=request;
  const deadline = setTimeout(() => request.abort(), 15000);
  let temporary: ReturnType<typeof storyPhotoFile> | undefined;
  try {
   if (!await Sharing.isAvailableAsync()) throw Error("Photo sharing is unavailable.");
   const active = () => alive.current && AppState.currentState === "active";
   const bytes = await prepareStoryPhoto(story, request.signal, active);
   if (!active() || request.signal.aborted) return;
   temporary = storyPhotoFile(bytes);
   clearTimeout(deadline);
   const shareUri=temporary.uri;await guardNativeExternalAction(()=>Sharing.shareAsync(shareUri,{mimeType:"image/jpeg",UTI:"public.jpeg",dialogTitle:"Save or share your Story photo"}));
  } catch {
   if (alive.current) setMessage("Couldn’t open the photo to save or share. Try again.");
  } finally {
   temporary?.dispose();clearTimeout(deadline);locked.current=false;
   if (alive.current) setBusy(false);
  }
 }
 function sendPhoto(story: OwnStoryPhoto) {
  if (locked.current || !alive.current || chatTicket || story.expiresAt <= Date.now()) return;
  const ticket = randomUUID();
  storyPhotoHandoff.stage(ticket,story);
  setChatTicket(ticket);
 }
 async function remove(post:Story){
  if(locked.current||removeTarget!==post.id||post.author_id!==uid||!alive.current)return;
  locked.current=true;setBusy(true);setMessage("");
  try{
   const {data,error}=await supabase.auth.getSession();
   if(error||data.session?.user.id!==uid||!alive.current)throw Error("Verify your account.");
   await deleteOwnedFeedPost(supabase,uid,post.id);
   if(!alive.current)return;
   if(initialEntry.current===post.id)initialEntry.current=undefined;
   setRows(previous=>previous.filter(row=>row.id!==post.id));
   setRemoveTarget(null);
   if(Platform.OS!=="web"){
    const removedAt=Date.now();
    const orderedRemaining=storyPlaybackOrder(rows.filter(row=>storyVisible(row,removedAt)&&!verifiedBlocks.current.includes(row.author_id))).flat();
    const index=orderedRemaining.findIndex(row=>row.id===post.id);
    const nextStory=(index>=0?orderedRemaining[index+1]??orderedRemaining[index-1]:orderedRemaining.find(row=>row.id!==post.id));
    // Confirmed deletion isn't an error or reason to reload a removed item.
    // Continue to an already verified visible Story, or return to the Feed rail.
    if(nextStory&&nextStory.id!==post.id){setSelected(nextStory.id);setNow(removedAt);setMessage("");}
    else close();
   }else{setSelected(null);setMessage("Story removed.");}
  }
  catch{if(alive.current)setMessage("Removal could not be confirmed. Refresh before retrying.");}
  finally{locked.current=false;if(alive.current)setBusy(false);}
 }
 const visible=rows.filter(row=>storyVisible(row,now)&&!blockedIds.includes(row.author_id));
 const groups=storyPlaybackOrder(visible);
 const ordered=groups.flat();
 const current=visible.find(row=>row.id===selected);
 const currentId=current?.id;
 useEffect(()=>{if(currentId)onSelection?.(currentId);},[currentId,onSelection]);
 const authorIndex=groups.findIndex(group=>group[0]?.author_id===current?.author_id);
 const previousId=currentId?adjacentStoryId(ordered,currentId,-1,now):null;
 const nextId=currentId?adjacentStoryId(ordered,currentId,1,now):null;
 const previousAuthorId=groups[authorIndex-1]?.[0]?.id??null;
 const nextAuthorId=groups[authorIndex+1]?.[0]?.id??null;
 const returnToRail=useCallback(()=>{
  if(Platform.OS!=="web"){close();return;}
  setSelected(null);
 },[close]);
 const move=(direction:-1|1)=>{
  haptic("tab");setNow(Date.now());
  const target=direction===1?nextId:previousId;
  if(!target&&Platform.OS!=="web"){close();return;}
  setSelected(target);
 };
 const moveAccount=(direction:-1|1)=>{
  const target=direction===1?nextAuthorId:previousAuthorId;
  if(!target)return false;
  haptic("tab");setSelected(target);
  return true;
 };
 useEffect(()=>{if(selected&&!currentId)setSelected(null);},[selected,currentId]);
 const ringViewport=useStoryRingViewport(!current&&groups.length>0);
 const readViews=useCallback(()=>getStoryRailViews(uid),[uid]);
 const viewed=useSyncExternalStore(subscribeStoryRailViews,readViews,readViews);
 const ownPhoto=current&&Platform.OS!=="web"?ownStoryPhoto(uid,current,now):null;
 const confirming=Boolean(current&&removeTarget===current.id);
 const cancelRemoval=()=>{setRemoveTarget(null);setMessage("");};
 if(current||chatTicket)return <Modal visible={!chatTicket} presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent
  animationType={reduced?"none":"fade"} onDismiss={chatTicket?openChat:undefined}
  onRequestClose={()=>{if(!chatTicket&&!busy){if(confirming)cancelRemoval();else returnToRail();}}}><SafeAreaProvider initialMetrics={initialWindowMetrics}>
  {current?<HoopStoryViewer key={`${uid}:${current.id}`} message={message} uid={uid} current={current} initialPaused={pausedEntry===current.id} initialPosition={pausedEntry===current.id?pausedOffset:0} onResumePosition={onResumePosition} segments={groups[authorIndex]} busy={busy} canGoBack={previousId!==null} move={move} moveAccount={moveAccount} onClose={returnToRail} screenInsets={screenInsets}
   removal={confirming?{cancel:cancelRemoval,confirm:()=>void remove(current)}:undefined}
   renderPrivateReply={nativeStoryReplyReviewEnabled&&current.author_id!==uid?active=><PrivateStoryReplyComposer active={active} cache={replyDrafts} scope={{owner:uid,author:current.author_id,story:current.id,expiresAt:current.expires_at}}/>:undefined}>
   {current.author_id===uid?<View style={{gap:8}}>
    {ownPhoto?<Button secondary disabled={busy} onPress={()=>void savePhoto(ownPhoto)}>Save or share photo</Button>:null}
    {ownPhoto&&hoopChatAttachmentsEnabled?<Button secondary disabled={busy} onPress={()=>sendPhoto(ownPhoto)}>Send in HoopChat</Button>:null}
    <Pressable accessibilityRole="button" accessibilityState={{disabled:busy}} disabled={busy}
      onPress={()=>{setMessage("");setRemoveTarget(current.id);}}
      style={({pressed})=>({minHeight:t.touch.prominent,flexDirection:"row",alignItems:"center",gap:9,paddingHorizontal:12,
        backgroundColor:t.errorSurface,borderRadius:t.radius.control,opacity:pressed?.7:1})}>
      <Ionicons accessible={false} name="trash-outline" size={19} color={t.error}/><Text style={{color:t.error,fontWeight:"700"}}>Remove Story</Text>
    </Pressable>
   </View>:<><StoryReactionBar scope={{owner:uid,author:current.author_id,story:current.id,expiresAt:current.expires_at}} active={!busy}/><FeedReport uid={uid} postId={current.id} authorId={current.author_id} active={()=>alive.current&&storyVisible(current)}/><Button secondary disabled={busy} onPress={()=>{if(Platform.OS==="web")setSelected(null);else close();void onBlock(current.author_id);}}>Block account</Button></>}
  </HoopStoryViewer>:null}
 </SafeAreaProvider></Modal>;
 // Keep the native entry in the viewer's presentation while access is checked.
 // Matching modal options avoids a second presentation or a light-screen flash.
 if(Platform.OS!=="web")return <Modal visible presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent animationType={reduced?"none":"fade"} onRequestClose={close}>
  <SafeAreaProvider initialMetrics={initialWindowMetrics}>
   <StatusBar style="light" />
   <SafeAreaView testID="story-native-entry-state" style={{flex:1,backgroundColor:"#090909",padding:14}}>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}>
     <Text accessibilityRole="header" style={{color:"#fff",fontSize:20,fontWeight:"700"}}>HoopStories</Text>
     <Pressable accessibilityRole="button" accessibilityLabel="Close Story" onPress={close}
       style={{width:44,height:44,borderRadius:22,backgroundColor:"#242424",alignItems:"center",justifyContent:"center"}}>
       <Ionicons accessible={false} name="close" size={23} color="#fff"/>
     </Pressable>
    </View>
    <View style={{flex:1,justifyContent:"center",alignItems:"center",gap:12}}>
     {!railLoaded?<View accessible accessibilityRole="progressbar" accessibilityLabel="Opening Story" accessibilityState={{busy:true}} style={{alignItems:"center",gap:10}}>
       <ActivityIndicator color="#fff"/><Text style={{color:"#fff"}}>Opening Story…</Text>
      </View>:<>
      <Text accessibilityLiveRegion="polite" style={{color:"#fff",textAlign:"center"}}>{message||"No Stories available right now."}</Text>
      {message?<Pressable accessibilityRole="button" disabled={busy} accessibilityState={{disabled:busy}} onPress={()=>void refresh()}
        style={{minHeight:44,paddingHorizontal:16,borderRadius:22,backgroundColor:"#242424",justifyContent:"center"}}>
        <Text style={{color:"#fff",fontWeight:"700"}}>Try again</Text>
      </Pressable>:null}
     </>}
    </View>
   </SafeAreaView>
  </SafeAreaProvider>
 </Modal>;
 return <Modal visible presentationStyle="fullScreen" animationType={reduced?"none":"slide"} onRequestClose={close}><SafeAreaProvider initialMetrics={initialWindowMetrics}><SafeAreaView style={{flex:1,backgroundColor:t.background}}>
  <View style={{padding:12,flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><Text accessibilityRole="header" style={{color:t.foreground,fontSize:22,fontWeight:"800"}}>HoopStories</Text><Button secondary onPress={close}>Close</Button></View>
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:14,gap:12}}>
   {!railLoaded?<ContentLoadingPlaceholder variant="feed" label="Loading HoopStories"/>:<>
   <Text style={{color:t.muted}}>Photos are visible to the selected eligible audience for 24 hours. Expiration is not a promise that downloaded copies are erased.</Text>
   {groups.length?<View style={{gap:8}}><Text accessibilityRole="header" style={{color:t.foreground,fontSize:16,fontWeight:"800"}}>Stories from your network</Text><FlatList horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:14,paddingVertical:4}} data={groups} keyExtractor={([row])=>row.id} onViewableItemsChanged={ringViewport.onViewableItemsChanged} renderItem={({item:[row,...rest]})=>{const name=row.author_id===uid?"Your Story":row.profiles?.display_name||"HoopCheck member";return <Pressable key={row.author_id} accessibilityRole="button" accessibilityLabel={`View Story by ${name}`} accessibilityHint={rest.length?`${rest.length+1} Stories loaded`:undefined} onPress={()=>{if(!storyVisible(row,Date.now())||blockedIds.includes(row.author_id)){setNow(Date.now());return;}haptic("tab");setSelected(row.id);}} style={({pressed})=>({width:80,alignItems:"center",gap:5,minHeight:90,opacity:pressed?.72:1})}><HoopStoryRing selected={false} animate={ringViewport.animate(row.id)} viewed={[row,...rest].every(story=>viewed.has(story.id))}><View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><ProfileAvatar name={row.profiles?.display_name||"HoopCheck member"} size={50} url={row.profiles?.avatar_url}/></View></HoopStoryRing><Text numberOfLines={2} style={{color:t.foreground,textAlign:"center",fontSize:12}}>{name}</Text></Pressable>;}} /></View>:null}
   {!visible.length&&!message?<Text style={{color:t.muted}}>No accessible Stories on this page.</Text>:null}
   {canWrite?<View style={{gap:8,borderTopWidth:1,borderColor:t.border,paddingTop:12}}>
    <Text style={{color:t.foreground,fontWeight:"700"}}>Create a Story</Text>
    {photo?<Image alt="Selected Story photo" accessibilityLabel="Selected Story photo" source={{uri:photo.uri}} resizeMode="contain" style={{height:220,width:"100%"}}/>:null}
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
   </>}
  </ScrollView>
 </SafeAreaView></SafeAreaProvider></Modal>;
}
