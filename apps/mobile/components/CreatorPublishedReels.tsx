import {useLayoutEffect,useEffect,useRef,useState} from "react";
import {Platform,Pressable,View,useWindowDimensions} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {Image} from "expo-image";
import {useRouter} from "expo-router";
import * as SecureStore from "../src/lib/scopedSecureStore";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {creatorMixedText,creatorGridWidth} from "../src/native/creatorMixedCopy";
import {formatNativeNumber} from "../src/native/languageFormat";
import {BrandHeading} from "./BrandHeading";
import {AppText as Text} from "./AppText";
import {awaitAbortable} from "../src/native/awaitAbortable";
import {useEntryTheme} from "../src/theme";
import {Button} from "../src/primitives";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {canEnterNativeReels,readNativeReelCatalog} from "../src/native/nativeReelCatalog";
import {nativeReelSubmissionsEnabled,requestReelSubmissions} from "../src/native/reelSubmissions";
import {reelSubmissionId} from "../src/native/reelSubmissionReceipts";
import {readFeedChecks} from "../src/native/feedClient";
import {studioPublishedReels,studioReelReadOutcome} from "../src/native/studioPublishedReels";
import {reelViewerText} from "../../../lib/mobile-copy/reel-viewer-copy";
import {cameraEditorText} from "../../../lib/mobile-copy/camera-editor-copy";
import {studioCachedRows,studioReceipt,studioStatusLimit,type StudioReceipt,type StudioStatus} from "../src/native/studioGrid";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
type Tile=StudioReceipt&{caption?:string|null;poster?:string;posterExpiresAt?:number;checks?:number|null};
type Shelf={owner:string;rows:Tile[];sources?:{id:string;caption:string}[]};
const statusKey=(owner:string)=>"creator_studio_status_1."+owner;
// Translate presentation only; persisted and server status values remain canonical.
const statusLabels:Record<StudioStatus,Parameters<typeof creatorMixedText>[1]>={Published:"published",Review:"review",Processing:"processing",Paused:"paused",Rejected:"rejected",Withdrawn:"withdrawn",Unavailable:"unavailable"};

export function CreatorPublishedReels({owner,active,offline,canRead,canManage,pilot,onDetails}:{
 owner:string|null;active:boolean;offline:boolean;canRead:boolean;canManage:boolean;pilot:boolean;onDetails:(id:string)=>void;
}){
 const t=useEntryTheme(),router=useRouter();
 const {language}=useNativeLanguage();
 const {width,fontScale}=useWindowDimensions(),tileWidth=creatorGridWidth(width,fontScale);
 const copy=(key:Parameters<typeof creatorMixedText>[1])=>creatorMixedText(language,key);
 const [expandedFor,setExpandedFor]=useState<string|null>(null);
 const expanded=Boolean(owner&&expandedFor===owner);
 const [cache,setCache]=useState<Shelf|null>(null),[shelf,setShelf]=useState<Shelf|null>(null);
 const [notice,setNotice]=useState<""|"partialReelRefresh"|"reelRefreshFailed">(""),[refresh,setRefresh]=useState(0);
 const [settledScope,setSettledScope]=useState<string|null>(null);
 const [pausedScope,setPausedScope]=useState<string|null>(null);
 const pending=useRef<AbortController|null>(null);
 const latestOwner=useRef(owner);useLayoutEffect(()=>{latestOwner.current=owner;},[owner]);
 const [now,setNow]=useState(()=>Date.now());
 const nextExpiry=Math.min(...(shelf?.rows??[]).map(r=>r.posterExpiresAt??0).filter(v=>v>now));
 useEffect(()=>{
  if(!active||offline||!shelf)return;
  const stamp=Date.now();
  setNow(stamp);
  const next=Math.min(...shelf.rows.map(row=>row.posterExpiresAt??0).filter(expiry=>expiry>stamp));
  if(!Number.isFinite(next))return;
  const timer=setTimeout(()=>setNow(Date.now()),Math.max(1,next-stamp+1));
  return()=>clearTimeout(timer);
 },[active,offline,shelf,nextExpiry]);
 const allowed=active&&!offline&&canEnterNativeReels(canRead);
 const readScope=JSON.stringify([owner,active,allowed,canManage,pilot,refresh]);
 useEffect(()=>{
  setCache(null);setShelf(null);setNotice("");setSettledScope(null);setPausedScope(null);
  if(!owner||!active)return;
  let live=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="INITIAL_SESSION")return;
   if(session?.user.id!==owner||event==="USER_UPDATED"){
    live=false;pending.current?.abort();setShelf(null);setCache(null);setSettledScope(null);setPausedScope(null);
   }else if(event==="TOKEN_REFRESHED"){pending.current?.abort();setShelf(null);setRefresh(v=>v+1);}
  });
  if(Platform.OS!=="web"&&reelSubmissionId(owner)){
   void SecureStore.getItemAsync(statusKey(owner)).then(raw=>{
    if(live&&latestOwner.current===owner&&raw){
     try{setCache({owner,rows:studioCachedRows(JSON.parse(raw),owner)});}
     catch{console.warn("Creator Studio could not read saved Reel status.");}
    }
   },()=>{if(live)console.warn("Creator Studio could not open saved Reel status.");});
  }
  return()=>{live=false;subscription.unsubscribe();pending.current?.abort();pending.current=null;};
 },[owner,active]);
 useEffect(()=>{
  if(!owner||!active||(!allowed&&!canManage))return;
  const controller=new AbortController();
  pending.current=controller;
  setNotice("");setSettledScope(null);setPausedScope(null);
  const current=()=>pending.current===controller&&!controller.signal.aborted&&latestOwner.current===owner;
  const deadline=setTimeout(()=>controller.abort(),12000);
  void (async()=>{
   try{
    const bound=()=>awaitAbortable(()=>supabase.auth.getSession(),controller.signal,"Reels unavailable.");
    const initial=await bound();
    const token=initial.data.session?.access_token;
    if(initial.error||!current()||initial.data.session?.user.id!==owner||!token)throw Error("Session changed");
    const [catalogRead,receiptRead]=await Promise.allSettled([
     allowed?readNativeReelCatalog(supabase,origin,owner,controller.signal,current,firstPartyJsonFetch):Promise.resolve(null),
     canManage?requestReelSubmissions(supabase,owner,{action:"list"},controller.signal,nativeReelSubmissionsEnabled||pilot,pilot):Promise.resolve([]),
    ]);
    const catalog=catalogRead.status==="fulfilled"?catalogRead.value:null;
    const own=catalog?studioPublishedReels(catalog,owner):[];
    const checks=own.length?await readFeedChecks(supabase,own.map(row=>row.id),owner,controller.signal).catch(()=>[]):[];
    const latest=await bound();
    if(!current())return;
    if(latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token)throw Error("Session changed");
    const receiptRows:StudioReceipt[]=receiptRead.status==="fulfilled"?receiptRead.value.flatMap(r=>{const item=studioReceipt(r);return item?[item]:[]}):[];
    const posters=new Map(catalog?.posts.filter(r=>r.authorId===owner).map(r=>[r.id,r.source]));
    const published:Tile[]=catalog?studioPublishedReels(catalog,owner,checks).map(r=>({id:r.id,status:"Published",caption:r.caption,poster:posters.get(r.id)?.posterUrl,posterExpiresAt:posters.get(r.id)?.expiresAt,checks:r.checks})):[];
    if(catalogRead.status==="rejected"||receiptRead.status==="rejected")setNotice("partialReelRefresh");
    if(published.length||receiptRead.status==="fulfilled")setShelf({owner,sources:receiptRead.status==="fulfilled"?receiptRead.value.filter(r=>r.state==="eligible"&&!posters.has(r.post_id)).map(r=>({id:r.post_id,caption:r.caption||""})):[],rows:[...published,...receiptRows.filter(r=>!posters.has(r.id))]});
    const outcome=studioReelReadOutcome(allowed,catalogRead,receiptRead.status);
    if(outcome.playbackPaused)setPausedScope(readScope);
    if(outcome.complete)setSettledScope(readScope);
    if(Platform.OS!=="web"&&reelSubmissionId(owner)&&catalogRead.status==="fulfilled"&&receiptRead.status==="fulfilled"){
     const rows=[...published,...receiptRows.filter(r=>!posters.has(r.id))].slice(0,studioStatusLimit).map(({id,status})=>({id,status}));
     try{await SecureStore.setItemAsync(statusKey(owner),JSON.stringify({owner,time:Date.now(),rows}),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});}
     catch{if(current())console.warn("Creator Studio could not save Reel status for offline use.");}
    }
   }catch{if(pending.current===controller)setNotice("reelRefreshFailed");}
   finally{clearTimeout(deadline);if(pending.current===controller){if(controller.signal.aborted)setNotice("reelRefreshFailed");pending.current=null;}}
  })();
  return()=>{controller.abort();clearTimeout(deadline);if(pending.current===controller)pending.current=null;};
 },[owner,active,allowed,canManage,pilot,refresh,readScope]);
 const playbackPaused=pausedScope===readScope;
 const fresh=shelf?.owner===owner&&!offline;
 const visible=active&&owner?(fresh?shelf.rows:cache?.owner===owner?cache.rows:[]).filter(r=>offline||(r.status==="Published"?allowed&&!playbackPaused:canManage)):[];
 const trueEmpty=visible.length===0&&!offline&&(allowed||canManage)&&settledScope===readScope&&!notice&&!playbackPaused;
 return <View style={{gap:t.spacing.sm}}>
  <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}>
   <BrandHeading accessibilityRole="header" size="section">{copy("yourReels")}</BrandHeading>
   {visible.length>6?<Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpandedFor(expanded?null:owner)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accentText,fontWeight:"700"}}>{copy(expanded?"less":"seeAll")}</Text></Pressable>:null}
  </View>
  {notice&&!offline&&(allowed||canManage)?<View style={{gap:t.spacing.xs}}><Text accessibilityRole="alert" style={{color:t.muted}}>{copy(notice)}</Text><Button secondary onPress={()=>setRefresh(v=>v+1)}>{nativeFeatureText(language,"Try again")}</Button></View>:null}
  {playbackPaused&&!offline?<View style={{gap:t.spacing.xs}}><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{reelViewerText(language,"unavailable")}</Text>{!notice?<Button secondary onPress={()=>setRefresh(v=>v+1)}>{nativeFeatureText(language,"Try again")}</Button>:null}</View>:null}
  {active&&fresh&&canManage&&shelf.sources?.map(source=><Button key={source.id} secondary onPress={()=>onDetails(source.id)}>{copy("submitReels")+" · "+(source.caption||cameraEditorText(language,"video"))}</Button>)}
  {trueEmpty?<View style={{width:tileWidth,aspectRatio:.73,borderRadius:16,borderStyle:"dashed",borderWidth:1,borderColor:t.border,alignItems:"center",justifyContent:"center",gap:8,padding:9}}><Ionicons accessible={false} name="film-outline" color={t.muted} size={26}/><Text style={{...t.type.caption,color:t.foreground,textAlign:"center"}}>{copy("firstReel")}</Text></View>:visible.length===0&&!playbackPaused?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{copy(offline?"noSavedReels":!(allowed||canManage)?"reelStatusesUnavailable":settledScope===readScope?"noReels":notice?"reelStatusesUnchecked":"loadingReelStatuses")}</Text>:null}
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:t.spacing.sm}}>
   {(expanded?visible:visible.slice(0,6)).map(row=>{
    const playback=fresh&&row.status==="Published"&&allowed&&!playbackPaused;
    const inspect=fresh&&row.status!=="Published"&&canManage;
    const status=copy(statusLabels[row.status]);
    const open=()=>{if(playback)router.push({pathname:"/reels",params:{post:row.id}});else if(inspect)onDetails(row.id);};
    return <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={row.caption||"Reel, "+status} disabled={!playback&&!inspect} onPress={open}
      style={{width:tileWidth,flexGrow:0,aspectRatio:0.73,overflow:"hidden",justifyContent:"flex-end",backgroundColor:t.elevatedSurface,borderRadius:16}}>
      {row.poster&&!offline&&(row.posterExpiresAt??0)>now?<Image alt="" source={{uri:row.poster}} contentFit="cover" cachePolicy="none" style={{position:"absolute",width:"100%",height:"100%"}}/>:
       <View style={{flex:1,alignItems:"center",justifyContent:"center"}}><Ionicons name="film-outline" size={26} color={t.muted}/></View>}
      <View style={{backgroundColor:t.surface,padding:t.spacing.sm}}><Text style={{color:t.foreground,...t.type.caption,fontWeight:"700"}}>{status}</Text>
       {typeof row.checks==="number"?<Text style={{color:t.muted,...t.type.caption}}>{formatNativeNumber(language,row.checks)} {row.checks===1?"Check":"Checks"}</Text>:null}</View>
    </Pressable>;
   })}
  </View>
 </View>;
}
