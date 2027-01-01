import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import {socialFeedbackText,type SocialFeedbackKey} from "../../../lib/mobile-copy/social-feedback-copy";
import {cameraEditorText} from "../../../lib/mobile-copy/camera-editor-copy";
import {reelEditorText} from "../../../lib/mobile-copy/reel-editor-copy";
import {nativeFeatureText} from "../src/native/featureCopy";
import {nativeDirection} from "../src/native/languageCopy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {composerText,type FeedComposerKey} from "../../../lib/mobile-copy/feed-composer-copy";
import { firstPartyJsonFetch, firstPartyTextFormFetch } from "../src/native/firstPartyJsonFetch";
import { useEffect, useRef, useState } from "react";
import Animated,{FadeInDown} from "react-native-reanimated";
import {useMotionSetting} from "../src/motion/Provider";
import {useHaptics} from "../src/native/haptics";
import { Pressable, Share, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {useEditorialType} from "../src/editorialType";
import { useEntryTheme } from "../src/theme";
import { ProfileAvatar } from "./ProfileAvatar";
import { supabase } from "../src/lib/supabase";
import { visibleConnections, type PublicConnection } from "../src/native/connectionPresentation";
import { repostFeedPost, sendFeedShare } from "../src/native/feedClient";
type Props={canRepost:boolean;onReposted:(id:string)=>void;userId:string;role:string;postId:string;author:string;preview:string;origin:string;token:()=>Promise<string>;onClose:()=>void;active:()=>boolean};
export function FeedSharePanel({canRepost,onReposted,userId,role,postId,author,preview,origin,token,onClose,active}:Props){
  const {language}=useNativeLanguage();const ct=(key:FeedComposerKey)=>composerText(language,key);
  const feedback=(key:SocialFeedbackKey)=>socialFeedbackText(language,key);
  const theme=useEntryTheme(),type=useEditorialType();
  const reduced=useMotionSetting(),haptic=useHaptics();
  const [people,setPeople]=useState<PublicConnection[]>([]);
  const [loading,setLoading]=useState(true);
  const [quote, setQuote] = useState("");
  const [query,setQuery]=useState("");
  const [error,setError]=useState<"connectionsError"|"shareUnconfirmed"|"repost"|"link"|null>(null);
  const [sent,setSent]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const live=useRef(false),sending=useRef(false);
  const delivery=useRef<AbortController|null>(null);
  useEffect(()=>{
    live.current=true;
    let valid=true;
    const controller=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),15000);
    setLoading(true);setError(null);setPeople([]);
    async function load(){
      try{
        const bearer=await token();
        if(controller.signal.aborted||!active())return;
        const result=await supabase.rpc("get_public_follow_list",{p_mode:"following",p_target_type:null,p_target_id:null,p_user_id:userId}).setHeader("Authorization","Bearer "+bearer).limit(100).abortSignal(controller.signal);
        await token();
        if(result.error||controller.signal.aborted)throw Error("Connections could not be loaded.");
        const connections=process.env.EXPO_PUBLIC_HOOPCHECK_FOLLOW_REQUESTS_ENABLED==="true"?visibleConnections(result.data,role,true):visibleConnections(result.data,role);
        const rows=connections.filter(row=>row.target_type!=="team"&&row.target_id!==userId&&row.id===row.target_id);
        if(valid&&active())setPeople([...new Map(rows.map(row=>[row.target_id,row])).values()]);
      }catch{if(valid&&active())setError("connectionsError");}
      finally{clearTimeout(deadline);if(valid&&active())setLoading(false);}
    }
    void load();
    return()=>{valid=false;live.current=false;clearTimeout(deadline);controller.abort();delivery.current?.abort();};
    // Parent keys this panel by the current account/post, callbacks may change on renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[userId,role,postId,revision]);
  async function send(recipient:string){
    if(sending.current||!active()||sent.includes(recipient)||!people.some(row=>row.target_id===recipient))return;
    sending.current=true;setBusy(true);setError(null);
    const controller=new AbortController();delivery.current=controller;
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const bearer=await token();
      if(!live.current||!active())return;
      await sendFeedShare(origin,bearer,postId,recipient,controller.signal,firstPartyJsonFetch);
      await token();
      if(!controller.signal.aborted&&live.current&&active()){setSent(old=>[...old,recipient]);haptic("check");}
    }catch{if(live.current&&active())setError("shareUnconfirmed");}
    finally{clearTimeout(timer);delivery.current=null;sending.current=false;if(live.current&&active())setBusy(false);}
  }
  async function repost() {
    if (!canRepost || sending.current || !active()) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const bearer = await token();
      if (!live.current || !active()) return;
      const id = await repostFeedPost(origin, bearer, postId, quote, firstPartyTextFormFetch);
      if (live.current && active()) onReposted(id);
    } catch {
      if (live.current && active()) setError("repost");
    } finally {
      sending.current = false;
      if (live.current && active()) setBusy(false);
    }
  }
  async function shareLink(){
    if(!active())return;
    try{await guardNativeExternalAction(()=>Share.share({title:"HoopFeed™",message:"Shared via HoopFeed™ · HoopCheck\nhttps://hoopcheck.online/feed#post-"+postId}));}
    catch{if(live.current&&active())setError("link");}
  }
  const matches=people.filter(row=>(row.display_name||"").toLowerCase().includes(query.trim().toLowerCase())).slice(0,30);
  return <View style={{direction:nativeDirection(language),gap:12,padding:8,backgroundColor:theme.surface}}>
    <View accessible={false} style={{alignSelf:"center",width:36,height:4,borderRadius:2,backgroundColor:theme.border}}/>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text accessibilityRole="header" style={{color:theme.foreground,...type("name",ct("sharePost")),flex:1,minWidth:0}}>{ct("sharePost")}</Text><Pressable accessibilityRole="button" accessibilityLabel={ct("closeShare")} onPress={onClose} style={{minWidth:44,minHeight:44,flexShrink:0,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={22} color={theme.muted}/></Pressable></View>
    <View style={{padding:9,borderRadius:10,backgroundColor:theme.background,gap:3}}><Text style={{color:theme.foreground,fontWeight:"800"}} numberOfLines={1}>{author}</Text><Text style={{color:theme.muted,fontSize:12}} numberOfLines={2}>{preview||"HoopFeed post"}</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel={ct("shareLink")} onPress={()=>void shareLink()} style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:8}}><Ionicons name="share-outline" size={20} color={theme.accent}/><Text style={{color:theme.accent,fontWeight:"700"}}>{ct("shareLink")}</Text></Pressable>
    {canRepost && <View style={{gap: 6}}>
      <TextInput accessibilityLabel={ct("quote")} placeholder={ct("quote")} value={quote} onChangeText={setQuote}
        editable={!busy} multiline maxLength={2000} placeholderTextColor={theme.muted}
        style={{minHeight:44,color:theme.foreground,borderWidth:1,borderColor:theme.border,borderRadius:10,padding:10}} />
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void repost()} style={{minHeight:44,justifyContent:"center"}}>
        <Text style={{color:theme.accent,fontWeight:"700"}}>{ct(quote.trim()?"publishQuote":"repost")}</Text>
      </Pressable>
    </View>}
    <Text style={{color:theme.foreground,fontWeight:"700"}}>{ct("send")}</Text>
    <Text style={{color:theme.muted,fontSize:12}}>{feedback("shareEligible")}</Text>
    <View style={{flexDirection:"row",alignItems:"center",gap:8,backgroundColor:theme.input,borderRadius:14,paddingHorizontal:12}}><Ionicons name="search-outline" size={20} color={theme.muted}/><TextInput accessibilityLabel={ct("searchConnections")} placeholder={ct("searchConnections")} placeholderTextColor={theme.muted} value={query} maxLength={100} onChangeText={setQuery} style={{flex:1,minHeight:48,color:theme.foreground,fontSize:16}}/></View>
    {loading?<Text style={{color:theme.muted}}>{feedback("connectionsLoading")}</Text>:!matches.length?<Text style={{color:theme.muted}}>{feedback("connectionsEmpty")}</Text>:matches.map(row=><Pressable key={row.target_id} accessibilityRole="button" accessibilityLabel={(row.display_name||"HoopCheck")+" · "+ct(sent.includes(row.target_id)?"sent":"send")} accessibilityState={{disabled:busy||sent.includes(row.target_id)}} disabled={busy||sent.includes(row.target_id)} onPress={()=>void send(row.target_id)} style={{minHeight:60,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,borderBottomWidth:1,borderBottomColor:theme.border,paddingVertical:6}}><ProfileAvatar name={row.display_name||"HoopCheck member"} size={42}/><Text style={{color:theme.foreground,flex:1,minWidth:0,fontSize:16,fontWeight:"600"}} numberOfLines={2}>{row.display_name||"HoopCheck member"}</Text><View style={{width:44,height:44,borderRadius:14,backgroundColor:theme.chip,alignItems:"center",justifyContent:"center"}}><Animated.View key={sent.includes(row.target_id)?"sent":"ready"} entering={sent.includes(row.target_id)&&!reduced?FadeInDown.duration(160):undefined}><Ionicons name={sent.includes(row.target_id)?"checkmark":"paper-plane-outline"} size={22} color={theme.accentText}/></Animated.View></View></Pressable>)}
    {error?<><Text accessibilityRole="alert" style={{color:theme.foreground}}>{error==="link"?reelEditorText(language,"shareUnavailable"):error==="repost"?cameraEditorText(language,"publishFailed"):feedback(error)}</Text>{!people.length?<Pressable accessibilityRole="button" onPress={()=>setRevision(v=>v+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent}}>{nativeFeatureText(language,"Try again")}</Text></Pressable>:null}</>:null}
  </View>;
}
