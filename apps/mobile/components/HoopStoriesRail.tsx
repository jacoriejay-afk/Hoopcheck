import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from "react";
import {AppState,FlatList,Pressable,Text,View} from "react-native";
import {useFocusEffect} from "expo-router";
import {Ionicons} from "@expo/vector-icons";
import {HoopStoryRing} from "./HoopStoryRing";
import {ProfileAvatar} from "./ProfileAvatar";
import {useEntryTheme} from "../src/theme";
import {useHaptics} from "../src/native/haptics";
import {useStoryRingViewport} from "../src/native/useStoryRingViewport";
import {supabase} from "../src/lib/supabase";
import {readPhotoStories,storyVisible,type Story} from "../src/native/photoStories";
import {storyRailSnapshot} from "../src/native/storyRailSnapshot";
import {getStoryRailViews,subscribeStoryRailViews,syncStoryRailViewAccount} from "../src/native/storyRailViews";
// One listener for the app runtime: a sign-out must clear hints even when this rail is not mounted.
supabase.auth.onAuthStateChange((_event,session)=>syncStoryRailViewAccount(session?.user.id??null));
const reviewedVideo=process.env.EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED==="true";
/** Each focus reauthorizes the rail; no media grants or cross-account cache. */
export function HoopStoriesRail({uid,ownerName,canWrite,onOpen,onCreate,refreshVersion=0,blockedIds=[]}:{uid:string;ownerName:string;canWrite:boolean;onOpen:(id?:string)=>void;onCreate:()=>void;refreshVersion?:number;blockedIds?:readonly string[]}){
 const t=useEntryTheme(),haptic=useHaptics();
 const [page,setPage]=useState<{owner:string;rows:Story[]}|null>(null);
 const [now,setNow]=useState(Date.now);
 const [failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 const readViews=useCallback(()=>getStoryRailViews(uid),[uid]);
 const viewed=useSyncExternalStore(subscribeStoryRailViews,readViews,readViews);
 const inFlight=useRef<AbortController|null>(null);
 const [appActive,setAppActive]=useState(()=>AppState.currentState!=="background"&&AppState.currentState!=="inactive");
 useEffect(()=>{
  const listener=AppState.addEventListener("change",state=>{
   if(state!=="active"){inFlight.current?.abort();setPage(null);setFailed(false);}
   setAppActive(state==="active");
  });
  return ()=>listener.remove();
 },[]);
 useFocusEffect(useCallback(()=>{
  if(!appActive)return;
  let active=true;const abort=new AbortController();inFlight.current=abort;
  setPage(null);setFailed(false);setNow(Date.now());
  const deadline=setTimeout(()=>abort.abort(),12000);
  const date=new Date();
  void Promise.all([
   readPhotoStories(supabase,uid,abort.signal,undefined,date,undefined,reviewedVideo),
   readPhotoStories(supabase,uid,abort.signal,undefined,date,undefined,reviewedVideo,{own:true}),
  ]).then(([network,own])=>{
   const rows=[...new Map([...own.stories,...network.stories].map(story=>[story.id,story])).values()];
   if(active&&!abort.signal.aborted){setNow(Date.now());setPage({owner:uid,rows});}
  }).catch(()=>{if(active)setFailed(true);}).finally(()=>clearTimeout(deadline));
  return ()=>{active=false;abort.abort();if(inFlight.current===abort)inFlight.current=null;clearTimeout(deadline);setPage(null);};
 },[appActive,uid,refreshVersion,retry]));
 const storyPage=page?.owner===uid&&appActive?page.rows:null;
 const {authors,nextExpiry,storyCounts,firstUnseen}=storyRailSnapshot(storyPage??[],now,blockedIds,viewed);
 useEffect(()=>{
  if(nextExpiry===null)return;
  const timer=setTimeout(()=>setNow(Date.now()),Math.max(1,nextExpiry-Date.now()));
  return ()=>clearTimeout(timer);
 },[nextExpiry,now]);
 const open=useCallback((id?:string)=>{haptic("tab");onOpen(id);},[haptic,onOpen]);
 const openStory=useCallback((row:Story)=>{
  const time=Date.now();
  if(!storyVisible(row,time)||blockedIds.includes(row.author_id)){setNow(time);return;}
  open(row.id);
 },[blockedIds,open]);
 const create=useCallback(()=>{haptic("tab");onCreate();},[haptic,onCreate]);
 const ringViewport=useStoryRingViewport(authors.length>0);
 const hasOwnStory=authors.some(row=>row.author_id===uid);
 return <View testID="hoopstories-rail" style={{gap:6}}>
  <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
   <Pressable accessibilityRole="button" onPress={()=>open()} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{color:t.foreground,fontSize:16,fontWeight:"700"}}>HoopStories</Text><Ionicons name="chevron-forward" size={19} color={t.accent}/></Pressable>
   {canWrite&&(hasOwnStory||!storyPage)?<Pressable testID="hoopstories-create-more" accessibilityRole="button" accessibilityLabel="Create a Story" onPress={create} style={{minWidth:44,minHeight:44,justifyContent:"center",alignItems:"center"}}><Ionicons name="add" size={24} color={t.accent}/></Pressable>:null}
  </View>
  {appActive&&failed?<Pressable testID="hoopstories-rail-retry" accessibilityRole="button" onPress={()=>setRetry(value=>value+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.muted}}>Stories couldn’t load. Tap to retry.</Text></Pressable>:null}
  <FlatList horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12,paddingBottom:4}} data={authors} keyExtractor={row=>row.id} onViewableItemsChanged={ringViewport.onViewableItemsChanged} ListHeaderComponent={
   storyPage&&!hasOwnStory?<Pressable testID="hoopstories-your-story" accessibilityRole="button" accessibilityLabel={canWrite?"Create a Story":"Open Stories"} onPress={canWrite?create:()=>open()} style={{width:76,alignItems:"center",gap:5,minHeight:86}}><HoopStoryRing animate={false} selected={false}><View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
     {canWrite?<><ProfileAvatar name={ownerName||"HoopCheck member"} size={50}/><View style={{position:"absolute",end:-1,bottom:-1,width:21,height:21,borderRadius:11,borderWidth:2,borderColor:t.background,backgroundColor:t.button,alignItems:"center",justifyContent:"center"}}><Ionicons name="add" size={13} color={t.onButton}/></View></>:<View style={{width:50,height:50,borderRadius:25,backgroundColor:t.elevatedSurface,alignItems:"center",justifyContent:"center"}}><Ionicons name="images-outline" size={25} color={t.accent}/></View>}
   </View></HoopStoryRing><Text style={{color:t.foreground,fontSize:12,textAlign:"center"}}>{canWrite?"Your Story":"Stories"}</Text></Pressable>:null}
   renderItem={({item:row})=>{const name=row.author_id===uid?"Your Story":row.profiles?.display_name||"HoopCheck member",count=storyCounts.get(row.author_id)??1,unseen=firstUnseen.get(row.author_id);return <Pressable key={row.author_id} accessibilityRole="button" accessibilityLabel={"View Story by "+name} accessibilityHint={`${unseen?"Unseen Story":"Viewed Stories"}${count>1?`; ${count} Stories loaded`:""}`} onPress={()=>openStory(row.author_id===uid?row:unseen??row)} style={{width:76,minHeight:86,alignItems:"center",gap:5}}><HoopStoryRing selected={false} viewed={!unseen} animate={ringViewport.animate(row.id)}><View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><ProfileAvatar name={row.profiles?.display_name||"HoopCheck member"} size={50} url={row.profiles?.avatar_url}/></View></HoopStoryRing><Text numberOfLines={2} style={{color:t.foreground,fontSize:12,textAlign:"center"}}>{name}</Text></Pressable>;}} />
 </View>;
}
