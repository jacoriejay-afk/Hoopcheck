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
import {orderStoryRail,storyRailSnapshot} from "../src/native/storyRailSnapshot";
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
 const {own,network}=orderStoryRail(authors,uid,firstUnseen);
 const railRows=own?[own,...network]:network;
 const ringViewport=useStoryRingViewport(railRows.length>0);
 const renderOwner=(ownStory?:Story)=><View style={{width:76,minHeight:90,alignItems:"center",gap:5}}>
    <Pressable testID="hoopstories-your-story" accessibilityRole="button" accessibilityLabel={ownStory?"View your Story":"Create a Story"} onPress={ownStory?()=>openStory(ownStory):create} style={{minWidth:52,minHeight:52}}>
     <HoopStoryRing animate={ownStory?ringViewport.animate(ownStory.id):false} selected={false} viewed={!ownStory||!firstUnseen.has(uid)}><ProfileAvatar name={ownStory?.profiles?.display_name||ownerName||"HoopCheck member"} size={50} url={ownStory?.profiles?.avatar_url}/></HoopStoryRing>
    </Pressable>
    {ownStory&&canWrite?<Pressable testID="hoopstories-create-more" accessibilityRole="button" accessibilityLabel="Create another Story" onPress={create} hitSlop={4} style={{position:"absolute",end:-7,top:24,width:44,height:44,alignItems:"center",justifyContent:"center"}}><View pointerEvents="none" style={{width:23,height:23,borderRadius:12,borderWidth:2,borderColor:t.background,backgroundColor:t.button,alignItems:"center",justifyContent:"center"}}><Ionicons name="add" size={14} color={t.onButton}/></View></Pressable>:null}
    {!ownStory&&canWrite?<View accessible={false} pointerEvents="none" style={{position:"absolute",end:6,top:35,width:21,height:21,borderRadius:11,borderWidth:2,borderColor:t.background,backgroundColor:t.button,alignItems:"center",justifyContent:"center"}}><Ionicons name="add" size={13} color={t.onButton}/></View>:null}
    <Text style={{color:t.foreground,fontSize:12,textAlign:"center"}}>Your Story</Text>
   </View>;
 return <View testID="hoopstories-rail" style={{gap:6}}>
  <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
   <Pressable accessibilityRole="button" onPress={()=>open()} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{color:t.foreground,fontSize:16,fontWeight:"700"}}>HoopStories</Text><Ionicons name="chevron-forward" size={19} color={t.accent}/></Pressable>
  </View>
  {appActive&&failed?<Pressable testID="hoopstories-rail-retry" accessibilityRole="button" onPress={()=>setRetry(value=>value+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.muted}}>Stories couldn’t load. Tap to retry.</Text></Pressable>:null}
  <FlatList horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12,paddingBottom:4,minHeight:94}} data={railRows} keyExtractor={row=>row.id} onViewableItemsChanged={ringViewport.onViewableItemsChanged} ListHeaderComponent={!own&&canWrite?renderOwner():null} ListEmptyComponent={appActive&&!failed&&storyPage===null&&!canWrite?<View accessible={false} style={{flexDirection:"row",gap:12}}>{[0,1,2].map(index=><View key={index} style={{width:76,alignItems:"center",gap:5}}><View style={{width:56,height:56,borderRadius:28,backgroundColor:t.elevatedSurface}}/><View style={{width:48,height:10,borderRadius:5,backgroundColor:t.elevatedSurface}}/></View>)}</View>:null}
   renderItem={({item:row})=>{if(row.author_id===uid)return renderOwner(row);const name=row.profiles?.display_name||"HoopCheck member",count=storyCounts.get(row.author_id)??1,unseen=firstUnseen.get(row.author_id);return <Pressable accessibilityRole="button" accessibilityLabel={"View Story by "+name} accessibilityHint={`${unseen?"Unseen Story":"Viewed Stories"}${count>1?`; ${count} Stories loaded`:""}`} onPress={()=>openStory(unseen??row)} style={{width:76,minHeight:86,alignItems:"center",gap:5}}><HoopStoryRing selected={false} viewed={!unseen} animate={ringViewport.animate(row.id)}><View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><ProfileAvatar name={row.profiles?.display_name||"HoopCheck member"} size={50} url={row.profiles?.avatar_url}/></View></HoopStoryRing><Text numberOfLines={2} style={{color:t.foreground,fontSize:12,textAlign:"center"}}>{name}</Text></Pressable>;}} />
 </View>;
}
