import {Component,lazy,Suspense,useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {useLocalSearchParams,useRouter} from "expo-router";
import {Ionicons} from "@expo/vector-icons";
import {useNetwork} from "../../src/native/network";
import {privateCaptureAllowed} from "../../src/native/privateVideoCapture";
import {nativeCameraEnabled} from "../../src/native/cameraCapture";
import {highlightRendererAvailable} from "../../src/native/highlightExport";
import {nativeReelSubmissionsEnabled} from "../../src/native/reelSubmissions";
import {photoStoriesEnabled} from "../../src/native/photoStories";
import { Platform, Pressable, ScrollView, Switch, View } from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import { AppText as Text } from "../../components/AppText";
import {Button,Input} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {readWithDeadline} from "../../src/native/readDeadline";
import {awaitAbortable} from "../../src/native/awaitAbortable";
import {firstPartyJsonFetch} from "../../src/native/firstPartyJsonFetch";
import {HoopCheckLoading} from "../../components/HoopCheckLoading";
import {CreatorReelDraftShelf} from "../../components/CreatorReelDraftShelf";
import {CreatorPublishedReels} from "../../components/CreatorPublishedReels";
import {CreatorStudioIdentity} from "../../components/CreatorStudioIdentity";
import {sameAuthSessionToken} from "../../../../lib/auth/mfa-core";
import {creatorCategories,readCreatorStudio,saveCreatorStudio,validCreatorWebsite,validateCreatorDraft,type CreatorCategory,type CreatorDraft} from "../../src/native/creatorStudio";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
const categoryLabels:Record<CreatorCategory,string>={media:"Media / journalist",podcast:"Podcaster",trainer:"Trainer",photographer:"Photographer",analyst:"Basketball analyst",other:"Other basketball creator"};

// Only load the Reel editor when an eligible viewer opens its enabled section.
const ReelSubmissions = lazy(async () => ({ default: (await import("./reel-submissions")).ReelSubmissions }));

class StudioRenderBoundary extends Component<{children:ReactNode; fallback:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?this.props.fallback:this.props.children;}
}

export default function CreatorStudioScreen(){
  const t=useEntryTheme(),{account,loading,retry}=useNativeAccount(),active=useActiveScreen();
  const {offline}=useNetwork();
  const params=useLocalSearchParams<{section?:string}>(),router=useRouter();
  const [section,setSection]=useState<"studio"|"reels">(params.section==="reels"?"reels":"studio");
  const [renderAttempt,setRenderAttempt]=useState(0);
  useEffect(()=>{setSection(params.section==="reels"?"reels":"studio");},[params.section]);
  const goBack=()=>{if(router.canGoBack())router.back();else router.replace("/account");};
  const goBackInWorkspace=()=>{if(section==="reels")setSection("studio");else goBack();};
  const owner=account?.user.id, player=account?.user.accountType==="player";
  const [creatorReelOwner,setCreatorReelOwner]=useState<string|null>(null);
  const [pilotReelOwner,setPilotReelOwner]=useState<string|null>(null);
  const [accessRevision,setAccessRevision]=useState(0);
  const onShowcaseSaved=useCallback(()=>setAccessRevision(n=>n+1),[]);
  useEffect(()=>{
    setCreatorReelOwner(null);setPilotReelOwner(null);
    // Match the existing website: a signed owner-only pilot can be available
    // while the general Reel client rollout remains off.
    if(!owner||offline||!active||(player?nativeReelSubmissionsEnabled:!nativeReelSubmissionsEnabled))return;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    const sub=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED"||
        (event==="SIGNED_IN"&&session?.user.id!==owner)){
        controller.abort();setCreatorReelOwner(null);setPilotReelOwner(null);setAccessRevision(n=>n+1);
      }
    }).data.subscription;
    void (async()=>{
      try {
        const before=await readWithDeadline(()=>supabase.auth.getSession()), session=before.data.session;
        if(before.error||session?.user.id!==owner||!session.access_token||controller.signal.aborted)return;
        const result=player
          ?await supabase.rpc("my_reel_pilot_enabled").setHeader("Authorization","Bearer "+session.access_token).abortSignal(controller.signal)
          :await supabase.rpc("my_creator_reel_workspace_enabled").setHeader("Authorization","Bearer "+session.access_token).abortSignal(controller.signal);
        const latest=await readWithDeadline(()=>supabase.auth.getSession());
        if(!result.error&&result.data===true&&!latest.error&&latest.data.session?.user.id===owner&&
          latest.data.session.access_token===session.access_token&&!controller.signal.aborted){
          if(player)setPilotReelOwner(owner);else setCreatorReelOwner(owner);
        }
      }catch{
        if(!controller.signal.aborted){setCreatorReelOwner(null);setPilotReelOwner(null);}
      }finally{clearTimeout(timer);}
    })();
    return()=>{controller.abort();clearTimeout(timer);sub.unsubscribe();};
  },[owner,player,offline,active,accessRevision]);
  if(!account)return <SafeAreaView style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Button secondary onPress={goBack}>Go back</Button><Text style={{...t.type.ui,...t.type.body,color:t.foreground}}>{loading?"Checking your account…":"Verify access first."}</Text><Button secondary onPress={retry}>Retry account access</Button></SafeAreaView>;
  const canManageReels=(nativeReelSubmissionsEnabled&&(player||(active&&!offline&&creatorReelOwner===account.user.id)))||
    (active&&!offline&&player&&pilotReelOwner===account.user.id);
  const canPost=Boolean(account.features.canReadHoopFeed&&account.features.canWriteHoopFeed);
  const canUseCamera=privateCaptureAllowed("highlight",account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true)&&highlightRendererAvailable();
  return <StudioRenderBoundary key={account.user.id+":"+renderAttempt} fallback={<SafeAreaView style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Button secondary onPress={goBack}>Go back</Button><Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>Creator Studio could not load. Try reopening it.</Text><Button secondary onPress={()=>{setSection("studio");setRenderAttempt(value=>value+1);}}>Reopen Studio</Button></SafeAreaView>}>
    <View style={{flex:1,backgroundColor:t.background}}>
      <CreatorStudioIdentity owner={account.user.id} name={account.user.displayName?.trim()||"HoopCheck member"} tier={account.tier} paid={account.hasPaidMembership===true} active={active&&!offline} section={section} onBack={goBackInWorkspace}/>
      {canManageReels&&section==="reels"?<View style={{flex:1,backgroundColor:t.background}}><Suspense fallback={<HoopCheckLoading compact label="Loading Reel workspace…"/>}><ReelSubmissions creatorOwner={creatorReelOwner} pilotOwner={pilotReelOwner}/></Suspense></View>:<CreatorStudioContent owner={account.user.id} canRead={account.features.canReadHoopFeed===true} canPost={canPost} canUseCamera={canUseCamera} offline={offline} openReels={canManageReels?()=>setSection("reels"):undefined} reelUnavailable={!canManageReels&&section==="reels"} onShowcaseSaved={onShowcaseSaved}/>}
    </View>
  </StudioRenderBoundary>;
}

function CreatorStudioContent({owner,canRead,canPost,canUseCamera,offline,openReels,reelUnavailable,onShowcaseSaved}:{owner:string;canRead:boolean;canPost:boolean;canUseCamera:boolean;offline:boolean;openReels?:()=>void;reelUnavailable:boolean;onShowcaseSaved:()=>void}){
  const t=useEntryTheme(),active=useActiveScreen(),router=useRouter();
  const [showcaseOpen,setShowcaseOpen]=useState(false),[publiclyVisible,setPubliclyVisible]=useState(false);
  const [ready,setReady]=useState(false),[accountNormal,setAccountNormal]=useState(true);
  const [categoryExpanded,setCategoryExpanded]=useState(false);
  const [publicName,setPublicName]=useState(""),[country,setCountry]=useState(""),[category,setCategory]=useState<CreatorCategory>("media");
  const [headline,setHeadline]=useState(""),[description,setDescription]=useState(""),[website,setWebsite]=useState(""),[published,setPublished]=useState(false);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[revision,setRevision]=useState(0);
  const epoch=useRef(0),pending=useRef<AbortController|null>(null),saveLock=useRef<number|null>(null),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  // Invalidate private studio state and abort in-flight work when the verified session changes.
  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||event==="USER_UPDATED"||(event==="SIGNED_IN"&&session?.user.id!==owner)){
        epoch.current++;pending.current?.abort();pending.current=null;saveLock.current=null;
        setReady(false);setPubliclyVisible(false);setLoading(true);setSaving(false);setNotice("");setError("");
        setPublicName("");setCountry("");setCategory("media");setHeadline("");setDescription("");setWebsite("");setPublished(false);
        if(session?.user.id===owner)setRevision(v=>v+1);
      }
    });
    return()=>data.subscription.unsubscribe();
  },[owner]);

  async function verifiedToken(signal:AbortSignal):Promise<string>{
    const before=await awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getSession()),signal,"Studio session unavailable");
    const session=before.data.session;
    if(before.error||!session?.access_token||session.user.id!==owner)throw Error("Session changed");
    const verified=await awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getUser(session.access_token)),signal,"Studio session unavailable");
    if(verified.error||verified.data.user?.id!==owner)throw Error("Account changed");
    return session.access_token;
  }
  async function confirmToken(signal:AbortSignal,token:string){
    const after=await awaitAbortable(()=>readWithDeadline(()=>supabase.auth.getSession()),signal,"Studio session unavailable");
    const current=after.data.session;
    if(after.error||current?.user.id!==owner||!sameAuthSessionToken(token,current.access_token))throw Error("Session changed");
  }

  async function load(){
    if(!active||pending.current)return;
    const generation=epoch.current,controller=new AbortController();pending.current=controller;
    const deadline=setTimeout(()=>controller.abort(),15000);
    setLoading(true);setError("");
    const current=()=>mounted.current&&epoch.current===generation&&!controller.signal.aborted;
    try{
      const token=await verifiedToken(controller.signal);
      if(!current())return;
      const state=await readCreatorStudio(origin,token,owner,controller.signal,firstPartyJsonFetch);
      await confirmToken(controller.signal,token);
      if(!current())return;
      setAccountNormal(state.moderationStatus==="normal");setReady(true);
      setPubliclyVisible(state.creator?.isPublished===true&&state.moderationStatus==="normal");
      if(state.creator){
        setCategory(state.creator.category);setPublicName(state.creator.publicName);setCountry(state.creator.country);
        setHeadline(state.creator.headline);setDescription(state.creator.description);
        setWebsite(state.creator.websiteUrl||"");setPublished(state.creator.isPublished);
      }
    }catch{
      // Blur and account changes advance the epoch. A timeout in this active
      // view must still expose Retry instead of showing an unverified form.
      if(mounted.current&&epoch.current===generation)setError("Could not open Creator Studio. Retry to reload.");
    }finally{
      clearTimeout(deadline);
      if(pending.current===controller){pending.current=null;if(mounted.current)setLoading(false);}
    }
  }
  useEffect(()=>{
    epoch.current++;setReady(false);setPubliclyVisible(false);setSaving(false);
    if(active&&!pending.current)void load();
    return()=>{epoch.current++;pending.current?.abort();pending.current=null;saveLock.current=null;};
  },[active,owner,revision]);

  async function save(){
    if(!active||offline||!ready||saving||saveLock.current!==null)return;
    const generation=epoch.current;
    const current=()=>mounted.current&&epoch.current===generation;
    setNotice("");setError("");
    const url=website.trim();
    if(url&&validCreatorWebsite(url)===false){setError("Website must be a valid https:// address without embedded login details.");return;}
    const draft:CreatorDraft={publicName,country,category,headline,description,websiteUrl:url||null,isPublished:published};
    try{validateCreatorDraft(draft);}catch(e){setError(e instanceof Error?e.message:"Check your creator profile fields.");return;}
    saveLock.current=generation;setSaving(true);
    const controller=new AbortController();pending.current=controller;
    const deadline=setTimeout(()=>controller.abort(),15000);
    try{
      const token=await verifiedToken(controller.signal);
      if(!current())return;
      const result=await saveCreatorStudio(origin,token,owner,draft,controller.signal,firstPartyJsonFetch);
      await confirmToken(controller.signal,token);
      if(!current())return;
      setPubliclyVisible(published&&result.publiclyVisible===true);onShowcaseSaved();
      setNotice(published?(result.publiclyVisible?"Creator showcase published.":"Your showcase was saved, but a moderation hold prevents public discovery."):"Creator draft saved privately.");
    }catch{
      if(current())setError("Could not confirm your creator profile save. Reload before retrying.");
    }finally{
      clearTimeout(deadline);
      if(saveLock.current===generation){saveLock.current=null;if(mounted.current)setSaving(false);}
      if(pending.current===controller)pending.current=null;
    }
  }

  const studioTools=[
    ...(canPost?[{id:"post",label:"Create a post",description:"Write, add media, or start a poll in HoopFeed",icon:"create-outline" as const,disabled:offline,launch:()=>router.push({pathname:"/feed",params:{compose:"1"}})}]:[]),
    ...(canPost&&canUseCamera&&photoStoriesEnabled?[{id:"story",label:"Create a photo Story",description:"Capture a photo for HoopStories",icon:"add-circle-outline" as const,disabled:offline,launch:()=>router.push({pathname:"/account/highlight-camera",params:{capture:"1",story:"1"}})}]:[]),
    ...(openReels?[{id:"reels",label:"Reels workspace",description:"Create a video, resume a draft, or manage Reel submissions",icon:"film-outline" as const,disabled:false,launch:openReels}]:[]),
  ];
  return <ScrollView style={{flex:1,backgroundColor:t.background}} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:t.spacing.lg,paddingBottom:112,gap:t.spacing.lg}}>
    <View style={{gap:t.spacing.sm}}>
      {active&&ready&&publiclyVisible?<View style={{alignSelf:"flex-start",backgroundColor:t.accentSurface,borderRadius:t.radius.control,paddingHorizontal:t.spacing.sm,paddingVertical:4}}><Text accessibilityLabel="Creator, published showcase" style={{...t.type.ui,color:t.accentText,fontWeight:"700"}}>Creator</Text></View>:null}
      <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Make basketball content and manage how people discover your work.</Text>
    </View>
    <View style={{gap:t.spacing.sm}}>
      <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>Create</Text>
      {reelUnavailable?<Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Reel submissions aren’t enabled for this account in this build.</Text>:null}
      {!studioTools.length?<Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Content tools appear when your account has access. You can still set up your showcase.</Text>:null}
      {offline&&canPost?<Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Connect to start a HoopFeed post.</Text>:null}
      {studioTools.map(tool=><Pressable key={tool.id} accessibilityRole="button" accessibilityLabel={tool.label} accessibilityHint={tool.description} accessibilityState={{disabled:tool.disabled}} disabled={tool.disabled}
        onPress={()=>{if(active&&!tool.disabled)tool.launch();}}
        style={({pressed})=>({minHeight:64,flexDirection:"row",alignItems:"center",gap:t.spacing.md,padding:t.spacing.md,borderRadius:16,backgroundColor:tool.disabled?t.background:t.surface,borderWidth:1,borderColor:pressed?t.accent:t.border})}>
        <Ionicons name={tool.icon} size={24} color={tool.disabled?t.muted:t.accentText}/>
        <View style={{flex:1,minWidth:0,gap:3}}>
          <Text style={{...t.type.ui,...t.type.body,color:tool.disabled?t.muted:t.foreground,fontWeight:"700"}}>{tool.label}</Text>
          <Text style={{...t.type.ui,color:t.muted}}>{tool.description}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={t.muted}/>
      </Pressable>)}
    </View>
    {canUseCamera?<CreatorReelDraftShelf key={owner} owner={owner}/>:null}
    <CreatorPublishedReels key={owner} owner={owner} active={active} offline={offline} canRead={canRead}/>
    <View style={{gap:t.spacing.sm}}>
      <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>Creator showcase</Text>
      <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Your showcase stays private until you choose to publish it.</Text>
      <Button secondary accessibilityState={{expanded:showcaseOpen}} onPress={()=>setShowcaseOpen(value=>!value)}>{showcaseOpen?"Close showcase editor":"Edit showcase"}</Button>
    {showcaseOpen&&loading?<HoopCheckLoading compact label="Loading your showcase…"/>:null}
    {showcaseOpen&&!loading&&error&&!ready?<View style={{gap:t.spacing.sm}}><Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{error}</Text><Button secondary onPress={()=>setRevision(v=>v+1)}>Retry showcase</Button></View>:null}
    {showcaseOpen&&!loading&&ready?<>
    <View style={{gap:t.spacing.md,padding:t.spacing.md,backgroundColor:t.surface,borderRadius:t.radius.card,borderWidth:1,borderColor:t.border}}>
      <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>Creator identity</Text>
      <Text style={{...t.type.ui,color:t.muted}}>Public creator name · {publicName.length}/80</Text>
      <Input accessibilityLabel="Public creator name" maxLength={80} value={publicName} onChangeText={setPublicName} placeholder="Your creator or media name"/>
      <Text style={{...t.type.ui,color:t.muted}}>Public country (optional) · {country.length}/80</Text>
      <Input accessibilityLabel="Public country" maxLength={80} value={country} onChangeText={setCountry} placeholder="Country you choose to share"/>
      <Text style={{...t.type.ui,color:t.muted}}>Category</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Choose creator category" accessibilityState={{expanded:categoryExpanded}} onPress={()=>setCategoryExpanded(value=>!value)} style={{minHeight:44,justifyContent:"center",borderWidth:1,borderColor:t.border,borderRadius:t.radius.control,paddingHorizontal:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>{categoryLabels[category]} {categoryExpanded?"▴":"▾"}</Text></Pressable>
      {categoryExpanded?<View accessibilityRole="radiogroup" accessibilityLabel="Creator category" style={{gap:t.spacing.sm}}>
        {creatorCategories.map(value=><Pressable key={value} accessibilityRole="radio" accessibilityLabel={categoryLabels[value]} accessibilityState={{checked:category===value}} aria-checked={category===value} onPress={()=>{setCategory(value);setCategoryExpanded(false);}}
          style={({pressed})=>({minHeight:48,flexDirection:"row",alignItems:"center",paddingHorizontal:t.spacing.md,borderRadius:t.radius.control,borderWidth:1,borderColor:category===value||pressed?t.accentText:t.border,backgroundColor:category===value||pressed?t.accentSurface:t.surface})}>
          <Text style={{...t.type.ui,...t.type.body,color:t.foreground}}>{categoryLabels[value]}{category===value?" ✓":""}</Text>
        </Pressable>)}
      </View>:null}
      <Text style={{...t.type.ui,color:t.muted}}>Headline · {headline.length}/140</Text>
      <Input accessibilityLabel="Headline" maxLength={140} value={headline} onChangeText={setHeadline} placeholder="Basketball stories, film and player development"/>
      <Text style={{...t.type.ui,color:t.muted}}>About your work · {description.length}/600</Text>
      <Input accessibilityLabel="About your work" maxLength={600} value={description} onChangeText={setDescription} placeholder="Share the type of basketball content you create and who it is for." multiline numberOfLines={5} style={{minHeight:110,textAlignVertical:"top"}}/>
      <Text style={{...t.type.ui,color:t.muted}}>Website (optional, HTTPS only)</Text>
      <Input accessibilityLabel="Website" maxLength={250} value={website} onChangeText={setWebsite} placeholder="https://example.com" autoCapitalize="none" keyboardType="url"/>
    </View>
    <View style={{gap:t.spacing.md,padding:t.spacing.md,backgroundColor:t.surface,borderRadius:t.radius.card,borderWidth:1,borderColor:t.border}}>
      <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>Publication</Text>
      <View style={{flexDirection:"row",alignItems:"center",gap:t.spacing.md}}>
        <Switch accessibilityLabel="Publish my creator showcase" value={published} disabled={!accountNormal&&!published} onValueChange={value=>{setPublished(value);if(!value)setPubliclyVisible(false);}}/>
        <Text style={{...t.type.ui,...t.type.body,color:t.foreground,flex:1}}>Publish the public name, country, category, biography and website I entered here. No private account name, profile picture or location is copied to this showcase.</Text>
      </View>
      {!accountNormal&&<Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Publishing is unavailable while your account has a moderation restriction. You can keep this as a draft.</Text>}
      <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Publishing does not grant verified status, special posting permissions, or access to paid content. All existing membership and community rules still apply.</Text>
      <Button disabled={offline||saving||!ready} onPress={()=>void save()}>{saving?"Saving…":"Save creator profile"}</Button>
      {error?<Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{error}</Text>:null}
      {notice?<Text accessibilityRole="alert" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{notice}</Text>:null}
    </View>
    </>:null}
    </View>
  </ScrollView>;
}
