import {useCallback,useState} from "react";
import {Pressable,ScrollView,Text,View} from "react-native";
import {useFocusEffect} from "expo-router";
import {Ionicons} from "@expo/vector-icons";
import {HoopStoryRing} from "./HoopStoryRing";
import {useEntryTheme} from "../src/theme";
import {useHaptics} from "../src/native/haptics";
import {supabase} from "../src/lib/supabase";
import {readPhotoStories,storyVisible,type Story} from "../src/native/photoStories";
const reviewedVideo=process.env.EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED==="true";
/** Each focus reauthorizes the rail; no media grants or cross-account cache. */
export function HoopStoriesRail({uid,canWrite,onOpen,refreshVersion=0,blockedIds=[]}:{uid:string;canWrite:boolean;onOpen:(id?:string)=>void;refreshVersion?:number;blockedIds?:readonly string[]}){
 const t=useEntryTheme(),haptic=useHaptics();
 const [page,setPage]=useState<{owner:string;rows:Story[]}|null>(null);
 const [now,setNow]=useState(Date.now);
 useFocusEffect(useCallback(()=>{
  let active=true;const abort=new AbortController();
  setPage(null);setNow(Date.now());
  const deadline=setTimeout(()=>abort.abort(),12000);
  const timer=setInterval(()=>setNow(Date.now()),1000);
  void readPhotoStories(supabase,uid,abort.signal,undefined,new Date(),undefined,reviewedVideo).then(result=>{
   if(active&&!abort.signal.aborted)setPage({owner:uid,rows:result.stories});
  }).catch(()=>{}).finally(()=>clearTimeout(deadline));
  return ()=>{active=false;abort.abort();clearTimeout(deadline);clearInterval(timer);setPage(null);};
 },[uid,refreshVersion]));
 const rows=page?.owner===uid?page.rows.filter(row=>storyVisible(row,now)&&!blockedIds.includes(row.author_id)):[];
 const authors=rows.filter((row,index)=>rows.findIndex(other=>other.author_id===row.author_id)===index);
 const open=(id?:string)=>{haptic("tab");onOpen(id);};
 return <View testID="hoopstories-rail" style={{gap:6}}>
  <Pressable accessibilityRole="button" onPress={()=>open()} style={{minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{color:t.foreground,fontSize:16,fontWeight:"700"}}>HoopStories</Text><Ionicons name="chevron-forward" size={19} color={t.accent}/></Pressable>
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12,paddingBottom:4}}>
   <Pressable accessibilityRole="button" accessibilityLabel={canWrite?"Create a Story":"Open Stories"} onPress={()=>open()} style={{width:76,alignItems:"center",gap:5,minHeight:86}}><HoopStoryRing animate={false} selected={false}><View style={{flex:1,width:"100%",borderRadius:26,backgroundColor:t.elevatedSurface,alignItems:"center",justifyContent:"center"}}><Ionicons name={canWrite?"add":"images-outline"} size={25} color={t.accent}/></View></HoopStoryRing><Text style={{color:t.foreground,fontSize:12,textAlign:"center"}}>{canWrite?"Your Story":"Stories"}</Text></Pressable>
   {authors.map((row,index)=>{const name=row.author_id===uid?"Your Story":row.profiles?.display_name||"HoopCheck member";return <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={"View Story by "+name} onPress={()=>open(row.id)} style={{width:76,minHeight:86,alignItems:"center",gap:5}}><HoopStoryRing selected={false} animate={index<8}><View style={{flex:1,width:"100%",borderRadius:26,backgroundColor:t.elevatedSurface,alignItems:"center",justifyContent:"center"}}><Text style={{color:t.foreground,fontWeight:"800",fontSize:18}}>{Array.from(name.trim())[0]?.toUpperCase()||"H"}</Text></View></HoopStoryRing><Text numberOfLines={2} style={{color:t.foreground,fontSize:12,textAlign:"center"}}>{name}</Text></Pressable>;})}
  </ScrollView>
 </View>;
}
