import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, FlatList, Image, Pressable, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import {ReelEngagement} from "./ReelEngagement";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { nativeCuratedReelsEnabled, readNativeReelCatalog, type CuratedNativeReel } from "../src/native/nativeReelCatalog";
import { eligibleCuratedReels, reelCatalogDeadline, shouldPlaySignedReel, shouldRenewReelCatalog, reelPageIndex, reelPageMode } from "../src/native/nativeReelViewer";

type Props = { owner: string; origin: string; hiddenIds: readonly string[]; excludedAuthors: readonly string[];
  canWrite:boolean; canBrowseProfiles:boolean; onComments:(id:string)=>void;onShare:(id:string)=>void;onProfile:(id:string)=>void;
  onHide: (id: string) => void; onHideCreator: (id: string) => void; onBlock: (id: string) => void; onReport: (id: string) => void; onBack: () => void };
type CatalogState = { kind: "loading" | "unavailable" | "error" } | { kind: "ready"; posts: CuratedNativeReel[]; deadline: number };

/** Only the selected page and its next neighbour allocate a signed player.
 * A preloaded neighbour remains paused and muted; no persistent video cache. */
function SignedReelPlayer({reel,active,scrolling,onFailure}:{reel:CuratedNativeReel;active:boolean;scrolling:boolean;onFailure:()=>void}){
 const player=useVideoPlayer({ uri: reel.source.hlsUrl, contentType: "hls", useCaching: false },p=>{p.loop=true;p.muted = true;});
 const [playing,setPlaying]=useState(true),[muted,setMuted]=useState(true),[playbackStatus,setPlaybackStatus]=useState<string>("loading");
 const [firstFrame,setFirstFrame]=useState(false);
 useEffect(()=>{
  const observe=(value:string)=>{setPlaybackStatus(value);if(value==="error"&&active)onFailure();};
  const status=player.addListener("statusChange",event=>observe(event.status));
  observe(player.status);
  const synchronize=()=>{
   // expo-video exposes mutable native playback properties by design; use its imperative API.
   Reflect.set(player,"muted",!active||scrolling||muted||AppState.currentState!=="active");
   if(shouldPlaySignedReel(active&&playing&&!scrolling,AppState.currentState,reel.source.expiresAt,Date.now()))player.play();
   else player.pause();
  };
  synchronize();const app=AppState.addEventListener("change",synchronize);
  return()=>{app.remove();status.remove();try{player.pause();}catch{/* native release may already have completed */}};
 },[player,active,playing,scrolling,muted,reel.source.expiresAt,onFailure]);
 return <View style={{flex:1,backgroundColor:"#080808"}}>
  <VideoView accessibilityLabel="HoopReels signed video" player={player} style={{width:"100%",height:"100%"}} contentFit="contain" nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false} onFirstFrameRender={()=>setFirstFrame(true)}/>
  {!firstFrame?<Image accessible={false} source={{uri:reel.source.posterUrl}} resizeMode="contain" style={{position:"absolute",top:0,left:0,right:0,bottom:0,width:"100%",height:"100%"}}/>:null}
  {active?<><Pressable accessibilityRole="button" accessibilityLabel={playing?"Pause Reel":"Play Reel"} onPress={()=>setPlaying(value=>!value)} style={{position:"absolute",top:0,left:0,right:0,bottom:0,alignItems:"center",justifyContent:"center"}}>{!playing?<View style={{padding:18,borderRadius:48,backgroundColor:"rgba(0,0,0,.65)"}}><Ionicons name="play" size={32} color="#fff"/></View>:null}</Pressable>
  {playbackStatus==="loading"||playbackStatus==="idle"?<View pointerEvents="none" accessibilityLiveRegion="polite" style={{position:"absolute",top:"45%",left:0,right:0,alignItems:"center",gap:6}}><ActivityIndicator color="#fff"/><Text style={{color:"#fff",backgroundColor:"#171717",padding:8,borderRadius:8}}>Loading video…</Text></View>:null}
  <Pressable accessibilityRole="button" accessibilityLabel={muted?"Turn sound on":"Mute Reel"} onPress={()=>setMuted(v=>!v)} style={{position:"absolute",right:12,top:12,backgroundColor:"rgba(0,0,0,.7)",minWidth:48,minHeight:48,borderRadius:24,alignItems:"center",justifyContent:"center"}}><Ionicons name={muted?"volume-mute-outline":"volume-high-outline"} size={24} color="#fff"/></Pressable></>:null}
 </View>;
}

/** Mount only inside a foreground, verified, entitled owner scope in FeedScreen. */
export function CuratedReels({ owner, origin, hiddenIds, excludedAuthors, canWrite,canBrowseProfiles,onComments,onShare,onProfile,onHide, onHideCreator, onBlock, onReport, onBack }: Props) {
  const theme = useEntryTheme();
  const [state, setState] = useState<CatalogState>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [now,setNow]=useState(()=>Date.now());
  const [selected, setSelected] = useState<string | null>(null);
  const [pageHeight,setPageHeight]=useState(0),[scrolling,setScrolling]=useState(false),[menu,setMenu]=useState<string|null>(null);
  const list=useRef<FlatList<CuratedNativeReel>>(null);
  const settleTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(settleTimer.current),[]);
  const currentController = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    currentController.current?.abort();
    clearTimeout(settleTimer.current);setScrolling(false);setMenu(null);
    setState({ kind: "loading" }); setSelected(null); setRevision(value => value + 1);
  }, []);
  const fail = useCallback(() => {
    currentController.current?.abort();
    setState({ kind: "error" }); setSelected(null);
  }, []);

  useEffect(() => {
    if (!nativeCuratedReelsEnabled) { setState({ kind: "unavailable" }); return; }
    let live = true;
    const controller = new AbortController();
    currentController.current = controller;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const invalidate = () => {
      controller.abort(); clearTimeout(expiry);
      if (live) { setSelected(null); setState({ kind: "error" }); }
    };
    // Discard signed sources before reauthorization. Keep only the selected ID,
    // never the expired playback URL; a fresh catalog must independently allow it.
    const renew = (reason: "deadline" | "token-refresh") => {
      if (!shouldRenewReelCatalog(reason, live, controller.signal.aborted, AppState.currentState)) return;
      controller.abort(); clearTimeout(expiry);
      setState({ kind: "loading" });
      setRevision(value => value + 1);
    };
    // Auth callbacks remain synchronous; signed URLs never enter persistent state.
    const auth = supabase.auth.onAuthStateChange(event => {
      if (event === "INITIAL_SESSION") return;
      if (event === "TOKEN_REFRESHED" && shouldRenewReelCatalog("token-refresh", live, controller.signal.aborted, AppState.currentState)) {
        renew("token-refresh");
      } else invalidate();
    });
    const app = AppState.addEventListener("change", value => { if (value !== "active") invalidate(); });
    const active = () => live && !controller.signal.aborted && AppState.currentState === "active";
    setState({ kind: "loading" });
    void readNativeReelCatalog(supabase, origin, owner, controller.signal, active, firstPartyJsonFetch).then(catalog => {
      if (!active()) return;
      if (!catalog.configured) { setState({ kind: "unavailable" }); return; }
      const now = Date.now(), deadline = reelCatalogDeadline(catalog.posts, now);
      if (deadline <= now) { invalidate(); return; }
      setNow(now);
      setState({ kind: "ready", posts: catalog.posts, deadline });
      expiry = setTimeout(() => renew("deadline"), deadline - now);
    }).catch(() => { if (active()) invalidate(); });
    return () => { live = false; controller.abort(); clearTimeout(expiry); auth.data.subscription.unsubscribe(); app.remove(); };
  }, [owner, origin, revision]);

  const posts = state.kind === "ready" && state.deadline > now && AppState.currentState === "active" ? eligibleCuratedReels(state.posts, hiddenIds, excludedAuthors, now) : [];
  const index = Math.max(0, posts.findIndex(post => post.id === selected));
  const reel = posts[index];
  const identity=posts.map(post=>post.id).join(":");
  const lastLayout=useRef("");
  useEffect(()=>{
    if(!reel||!pageHeight)return;
    const signature=identity+":"+pageHeight;
    if(lastLayout.current!==signature){lastLayout.current=signature;list.current?.scrollToOffset({offset:index*pageHeight,animated:false});setScrolling(false);setMenu(null);}
  },[identity,pageHeight,index,reel]);
  function settle(event:NativeSyntheticEvent<NativeScrollEvent>){
    clearTimeout(settleTimer.current);
    setNow(Date.now());
    const next=reelPageIndex(event.nativeEvent.contentOffset.y,pageHeight,posts.length);
    setSelected(posts[next]?.id??null);setScrolling(false);setMenu(null);
  }
  function move(next:number){
    if(next<0||next>=posts.length||!pageHeight)return;
    setNow(Date.now());
    clearTimeout(settleTimer.current);setMenu(null);setScrolling(true);
    list.current?.scrollToOffset({offset:next*pageHeight,animated:true});
    settleTimer.current=setTimeout(()=>{setSelected(posts[next]?.id??null);setScrolling(false);},600);
  }
  return <View testID="hoopreels-curated-viewer" style={{flex:1,backgroundColor:"#080808"}}>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:14,paddingVertical:8,backgroundColor:theme.surface}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,fontWeight:"800",fontSize:20}}>HoopReels</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh Reels" disabled={state.kind==="loading"} onPress={refresh} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="refresh" size={22} color={theme.foreground}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to HoopFeed" onPress={onBack} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={24} color={theme.foreground}/></Pressable>
    </View>
    <View style={{flex:1}} onLayout={event=>setPageHeight(Math.round(event.nativeEvent.layout.height))}>
    {reel&&pageHeight>0?<FlatList ref={list} data={posts} keyExtractor={item=>item.id+":"+item.source.expiresAt}
      extraData={JSON.stringify([selected,index,scrolling,menu,pageHeight])} pagingEnabled snapToInterval={pageHeight} snapToAlignment="start" decelerationRate="fast" disableIntervalMomentum
      showsVerticalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3} removeClippedSubviews={false}
      getItemLayout={(_items,i)=>({length:pageHeight,offset:pageHeight*i,index:i})}
      onScrollBeginDrag={()=>{clearTimeout(settleTimer.current);setScrolling(true);setMenu(null);}}
      onScrollEndDrag={event=>{const offset=event.nativeEvent.contentOffset.y;clearTimeout(settleTimer.current);settleTimer.current=setTimeout(()=>{setSelected(posts[reelPageIndex(offset,pageHeight,posts.length)]?.id??null);setScrolling(false);},650);}}
      onMomentumScrollBegin={()=>{clearTimeout(settleTimer.current);setScrolling(true);}}
      onMomentumScrollEnd={settle}
      renderItem={({item,index:page})=>{
        const mode=reelPageMode(page,index,posts.length,AppState.currentState==="active",state.kind==="ready"?state.deadline:0,now);
        const active=mode==="play",mounted=mode!=="poster";
        return <View style={{height:pageHeight,backgroundColor:"#080808",overflow:"hidden"}}>
          {mounted?<SignedReelPlayer reel={item} active={active} scrolling={scrolling||menu!==null} onFailure={fail}/>:<View style={{flex:1,alignItems:"center",justifyContent:"center"}}><Ionicons name="film-outline" size={32} color="#666"/></View>}
          {active?<View pointerEvents="box-none" style={{position:"absolute",left:0,right:0,bottom:0}}>
            <View style={{backgroundColor:"rgba(0,0,0,.78)",padding:14,gap:8}}>
              <Text style={{color:"#fff",fontWeight:"700"}}>{page+1} of {posts.length} · Swipe up for next</Text>
              {item.caption?<Text numberOfLines={3} style={{color:"#fff",fontSize:15,lineHeight:21}}>{item.caption}</Text>:null}
              {!scrolling&&!menu?<ReelEngagement key={item.id+":"+item.source.expiresAt} owner={owner} origin={origin} reel={item} enabled={active} canWrite={canWrite} onComments={()=>onComments(item.id)} onShare={()=>onShare(item.id)} onProfile={canBrowseProfiles&&item.creator?.player?()=>onProfile(item.authorId):undefined}/>:null}
              <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
                <Pressable accessibilityRole="button" accessibilityLabel="Previous Reel" disabled={index===0||scrolling} onPress={()=>move(index-1)} style={{minHeight:44,minWidth:44,justifyContent:"center",alignItems:"center",opacity:index===0?.4:1}}><Ionicons name="chevron-up" size={24} color="#fff"/></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Reel options" onPress={()=>setMenu(menu===item.id?null:item.id)} style={{minHeight:44,minWidth:44,justifyContent:"center",alignItems:"center"}}><Ionicons name="ellipsis-horizontal" size={24} color="#fff"/></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Next Reel" disabled={index>=posts.length-1||scrolling} onPress={()=>move(index+1)} style={{minHeight:44,minWidth:44,justifyContent:"center",alignItems:"center",opacity:index>=posts.length-1?.4:1}}><Ionicons name="chevron-down" size={24} color="#fff"/></Pressable>
              </View>
              {menu===item.id?<View style={{gap:6}}><Button secondary onPress={()=>{setMenu(null);onReport(item.id);}}>Report</Button><Button secondary onPress={()=>{setMenu(null);onHide(item.id);}}>Hide Reel</Button>{item.authorId!==owner?<><Button secondary onPress={()=>{setMenu(null);onHideCreator(item.authorId);}}>Hide creator</Button><Button secondary onPress={()=>{setMenu(null);onBlock(item.authorId);}}>Block account</Button></>:null}</View>:null}
            </View>
          </View>:null}
        </View>;
      }}/>:<View style={{flex:1,padding:24,justifyContent:"center",gap:16,backgroundColor:theme.surface}}>{state.kind==="loading"?<ActivityIndicator color={theme.accent}/>:null}<Text accessibilityLiveRegion="polite" style={{color:theme.muted,textAlign:"center"}}>{state.kind==="loading"?"Checking approved Reels…":state.kind==="unavailable"?"HoopReels is not available yet.":state.kind==="error"||state.kind==="ready"&&state.deadline<=now?"Playback access needs to be verified again.":"No approved Reels are available."}</Text><Button secondary disabled={state.kind==="loading"} onPress={refresh}>Refresh Reels</Button><Button secondary onPress={onBack}>Back to HoopFeed</Button></View>}
    </View>
  </View>;
}
