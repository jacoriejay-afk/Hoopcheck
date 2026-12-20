import {reelEditorText} from "../../../../lib/mobile-copy/reel-editor-copy";
import { formatNativeDate } from "../../src/native/languageFormat";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../../src/native/featureCopy";
import {useCallback,useEffect,useRef,useState} from "react";
import { Alert, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {MediaPostComposer} from "../../components/MediaPostComposer";
import {ReelCaptionTools,ReelTagReview} from "../../components/ReelCaptionTools";
import type {ReelPlayerTag} from "../../src/native/reelDraftPolicy";
import type {FeedDirectoryTag} from "../../src/native/feedDirectoryTag";
import {takeReelTags,clearReelTags} from "../../src/native/reelTagHandoff";
import {identityTagsEnabled} from "../../src/native/identityTags";
import {publicationReceiptsEnabled} from "../../src/native/publicationReceipt";
import {useNetwork,requireOnline} from "../../src/native/network";
import {Redirect,useLocalSearchParams} from "expo-router";
import {SafeAreaView} from "react-native-safe-area-context";
import {Button} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {takeReelCover,clearReelCover} from "../../src/native/reelCoverHandoff";
import {nativeReelCoversEnabled,nativeReelSubmissionsEnabled,requestReelSubmissions,type ReelSubmission,type ReelSubmissionAction} from "../../src/native/reelSubmissions";
import {savePrivateReelDraft,updatePrivateReelDraft,loadPrivateReelDraft,deletePrivateReelDraft,type PrivateReelDraft} from "../../src/native/privateReelDraft";
import {reelSourceHint,approvedHighlightCollection} from "../../src/native/reelSubmissionReceipts";
import {studioQueueReply,studioOrange} from "../../src/native/creatorStudioPhaseOne";
export default function LegacyReelSubmissions(){
 const {post}=useLocalSearchParams<{post?:string|string[]}>(),target=reelSourceHint(post);
 return <Redirect href={{pathname:"/account/creator-studio",params:{section:"reels",...(target?{post:target}:{})}}}/>;
}
export function ReelSubmissions({creatorOwner=null,pilotOwner=null}:{creatorOwner?:string|null;pilotOwner?:string|null}={}){
 const t=useEntryTheme(),{account}=useNativeAccount(),active=useActiveScreen();
 const params=useLocalSearchParams<{post?:string|string[]}>(),target=reelSourceHint(params.post);
 const {offline}=useNetwork();
 const pilot=Boolean(!nativeReelSubmissionsEnabled&&active&&!offline&&account?.user.accountType==="player"&&account.user.id===pilotOwner);
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:t.background}}>
 {account&&active&&!offline&&(pilot||(nativeReelSubmissionsEnabled&&(account.user.accountType==="player"||account.user.id===creatorOwner)))?<Panel key={account.user.id+":"+(target??"all")} owner={account.user.id} selected={target} pilot={pilot} canRead={!offline} canCreate={Boolean(account.features.canWriteHoopFeed&&!offline&&publicationReceiptsEnabled)}/>:<Text style={{padding:16,color:t.muted}}>Reel submissions are unavailable.</Text>}
 </SafeAreaView>;
}
function Panel({owner,selected,canRead,canCreate,pilot}:{owner:string;selected:string|null;canRead:boolean;canCreate:boolean;pilot:boolean}){
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
 const [target,setTarget]=useState(selected);
 const [creating,setCreating]=useState(false),[caption,setCaption]=useState("");
 const [playerTags,setPlayerTags]=useState<ReelPlayerTag[]>([]),[directoryTag,setDirectoryTag]=useState<FeedDirectoryTag|undefined>(undefined);
 const [coverPreference,setCoverPreference]=useState<{postId:string;ms:number}|null>(null);
 const [tagReview,setTagReview]=useState<{postId:string;tags:ReelPlayerTag[]}|null>(null);
 const [draft,setDraft]=useState<PrivateReelDraft|null>(null),[draftBusy,setDraftBusy]=useState(false),[composerBusy,setComposerBusy]=useState(false);
 const draftLock=useRef(false),draftEpoch=useRef(0);
 const t=useEntryTheme(),[rows,setRows]=useState<ReelSubmission[]|null>(null),[consent,setConsent]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const [approvedOnly,setApprovedOnly]=useState(false);
 const visibleRows=rows===null?null:!target&&approvedOnly?approvedHighlightCollection(rows):rows;
 const pending=useRef<AbortController|null>(null),alive=useRef(false),opened=useRef(false);
 useEffect(()=>{
  alive.current=true;
  if(selected){const ms=takeReelCover(owner,selected);if(ms!==undefined)setCoverPreference({postId:selected,ms});const tags=takeReelTags(owner,selected);if(tags.length)setTagReview({postId:selected,tags});}
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;draftEpoch.current++;clearReelTags();clearReelCover();setCoverPreference(null);setPlayerTags([]);setDirectoryTag(undefined);setTagReview(null);setDraft(null);setDraftBusy(false);pending.current?.abort();pending.current=null;
   setRows(null);setApprovedOnly(false);setConsent(false);setBusy(false);setCreating(false);setCaption("");setMessage("Session changed. Refresh access.");
  });
  return()=>{alive.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 },[]);
 async function draftAction(action:"load"|"delete"){
  if(draftLock.current||busy||composerBusy||creating||!canCreate||Platform.OS==="web")return;
  draftLock.current=true;setDraftBusy(true);const epoch=draftEpoch.current;
  const current=()=>alive.current&&draftEpoch.current===epoch;
  try{
   if(action==="delete"){await deletePrivateReelDraft(owner,current);if(current()){setDraft(null);setMessage(reelEditorText(language,"draftDeleted"));}return;}
   const saved=await loadPrivateReelDraft(owner,current);
   if(!current())return;
   setDraft(saved);if(saved){setCaption(saved.metadata.caption);setPlayerTags(saved.metadata.playerTags??[]);setDirectoryTag(undefined);setConsent(false);setCreating(true);setMessage(reelEditorText(language,"draftRestored"));}else setMessage(reelEditorText(language,"draftEmpty"));
  }catch(error){if(current())setMessage(error instanceof Error?error.message:"Private draft unavailable.");}
  finally{draftLock.current=false;if(current())setDraftBusy(false);}
 }
 const run=useCallback(async (op:ReelSubmissionAction)=>{
  if(!canRead||!alive.current||pending.current||op.action==="submit"&&(!consent||!canCreate))return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  const timer=setTimeout(()=>c.abort(),15000);
  try{
   const data=await requestReelSubmissions(supabase,owner,op,c.signal,nativeReelSubmissionsEnabled||pilot,pilot);
   if(alive.current&&pending.current===c&&!c.signal.aborted){setRows(data);if(op.action!=="list"&&op.action!=="get")setConsent(false);setMessage(op.action==="submit"?reelEditorText(language,"progress_submittedReview"):op.action==="withdraw"?reelEditorText(language,"progress_withdrawn"):"");}
  }catch{if(alive.current&&pending.current===c){setConsent(false);setMessage(reelEditorText(language,"progress_requestUnconfirmed"));}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(alive.current)setBusy(false);}}
 },[canRead,canCreate,consent,language,owner,pilot]);
 useEffect(()=>{
  if(!canRead){pending.current?.abort();pending.current=null;setRows(null);setBusy(false);setConsent(false);opened.current=false;return;}
  if(opened.current)return;
  opened.current=true;
  void run(selected?{action:"get",postId:selected}:{action:"list"});
 },[canRead,run,selected]);
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,paddingBottom:100,gap:t.spacing.md}}>
 <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>Reel upload queue</Text>
 <Text style={{color:t.foreground}}>You can prepare a Reel source now. Video processing is paused; saved Reel drafts stay on this device.</Text>
 <Text style={{color:t.muted}}>Create a source video or choose one of your eligible HoopFeed videos below. You can withdraw a submission from this queue.</Text>
 {canCreate&&Platform.OS!=="web"&&!creating?<View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>{reelEditorText(language,"draftTitle")}</Text><Text style={{color:t.muted}}>Reel drafts: one per account on this device. Device storage may clear it. Saving a draft does not upload your video.</Text><Button secondary disabled={busy||draftBusy} onPress={()=>void draftAction("load")}>{reelEditorText(language,"draftResume")}</Button><Button secondary disabled={busy||draftBusy} onPress={()=>Alert.alert("Delete saved draft?","This removes the local video and caption only.",[{text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:()=>void draftAction("delete")}])}>{reelEditorText(language,"draftDelete")}</Button></View>:null}
 {canCreate&&!creating?<Button disabled={busy||draftBusy} onPress={()=>{setDraft(null);setPlayerTags([]);setDirectoryTag(undefined);setCreating(true);setRows(null);setConsent(false);setMessage("");}}>Record or choose a Reel source video</Button>:!canCreate?<Text style={{color:t.muted}}>New Reel sources require online access and verified HoopFeed posting permission. You can still check existing submissions.</Text>:null}
 {creating&&canCreate?<View style={{gap:t.spacing.sm,borderWidth:1,borderColor:t.border,padding:t.spacing.md,borderRadius:t.courtside.card.radius}}>
 <Text style={{color:t.foreground}}>Save a private Reel draft to keep editing later, or post the video to HoopFeed. A HoopFeed post is visible under HoopFeed’s usual access rules.</Text>
 <TextInput accessibilityLabel="Video caption" placeholder="Describe your video" placeholderTextColor={t.muted} value={caption} onChangeText={setCaption} editable={!composerBusy} multiline maxLength={2000} style={{minHeight:64,color:t.foreground,borderWidth:1,borderColor:t.border,padding:10,borderRadius:10}}/>
 <ReelCaptionTools owner={owner} caption={caption} onCaption={setCaption} tags={playerTags} onTags={setPlayerTags} directoryTag={directoryTag} onDirectory={setDirectoryTag} disabled={composerBusy}/>
 <MediaPostComposer directoryTag={directoryTag} key={owner} draftVideo={draft?.video} draftCoverMs={draft?.metadata.coverMs} onBusyChange={setComposerBusy} onSaveDraft={Platform.OS!=="web"?async (video,coverMs)=>{const epoch=draftEpoch.current;const current=()=>alive.current&&draftEpoch.current===epoch;const save=draft?updatePrivateReelDraft:savePrivateReelDraft;const saved=await save(owner,video,caption,current,coverMs,playerTags);if(!current())throw Error("Session changed.");setDraft(saved);return saved.video;}:undefined} reelSourceOnly userId={owner} enabled={canCreate} caption={caption} token={async()=>{await requireOnline();const {data,error}=await supabase.auth.getSession();if(error||data.session?.user.id!==owner||!alive.current)throw Error("Session changed.");return data.session.access_token;}} onRefresh={()=>{setCreating(false);setDraft(null);setMessage("Review your published video in HoopFeed before submitting it. If your saved draft was already published, delete it before posting again.");}} onPublished={async (post,coverMs,backedUp)=>{if(!alive.current)return;const confirmed=reelSourceHint(post);if(confirmed&&(draft||backedUp)){const epoch=draftEpoch.current;try{await deletePrivateReelDraft(owner,()=>alive.current&&draftEpoch.current===epoch);}catch{/* Keep the local draft if cleanup is unconfirmed. */}}if(!alive.current)return;setDraft(null);setCreating(false);setCaption("");setConsent(false);const id=reelSourceHint(post);if(!id){setMessage("Review your published video in HoopFeed.");return;}setTarget(id);setCoverPreference(coverMs===undefined?null:{postId:id,ms:coverMs});if(identityTagsEnabled&&playerTags.length)setTagReview({postId:id,tags:playerTags});setPlayerTags([]);setDirectoryTag(undefined);await run({action:"get",postId:id});}}/>
 <Button secondary disabled={composerBusy} onPress={()=>{setCreating(false);setDraft(null);setCaption("");setPlayerTags([]);setDirectoryTag(undefined);}}>Close source composer</Button>
 </View>:null}
 {tagReview&&identityTagsEnabled&&tagReview.postId===target&&rows?.some(row=>row.post_id===tagReview.postId)?<ReelTagReview key={tagReview.postId} owner={owner} postId={tagReview.postId} tags={tagReview.tags} enabled={canCreate} onClose={()=>setTagReview(null)}/>:null}
 {target?<><Text style={{color:t.muted}}>Selected HoopFeed video. Check whether it’s ready to submit.</Text><Button secondary disabled={busy} onPress={()=>{setTarget(null);setCoverPreference(null);setTagReview(null);setRows(null);setApprovedOnly(false);setConsent(false);setMessage("");}}>Show all my videos</Button></>:null}
 <Button secondary disabled={!canRead||busy||creating} onPress={()=>void run(target?{action:"get",postId:target}:{action:"list"})}>{busy?"Checking…":target?"Check selected video":"Load my videos"}</Button>
 {!canRead?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Reconnect to check Reel status.</Text>:null}
 {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
 {rows!==null&&!target?<>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||!approvedOnly} onPress={()=>setApprovedOnly(false)}>All videos</Button><Button secondary disabled={busy||approvedOnly} onPress={()=>setApprovedOnly(true)}>Approved highlights ({approvedHighlightCollection(rows).length})</Button></View>
  {approvedOnly?<Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>My approved highlights · Private</Text>:null}
  {approvedOnly?<Text style={{color:t.muted}}>Approved submissions in your loaded list. This list is private.</Text>:null}
  {rows.length===50?<Text style={{color:t.muted}}>Showing the latest available list of up to 50 submissions, not your complete video history.</Text>:null}
 </>:null}
 {visibleRows?.length===0?<Text style={{color:t.muted}}>{target?"Selected video unavailable for this account or not eligible.":approvedOnly?"No approved highlights in the loaded list.":"No eligible videos or submissions. Create a video post in HoopFeed first."}</Text>:null}
 {!creating&&canCreate&&visibleRows?.some(row=>row.state==="eligible")?<View style={{gap:t.spacing.sm,padding:t.spacing.md,borderWidth:1,borderColor:t.border,borderRadius:t.courtside.card.radius,backgroundColor:t.surface}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700"}}>Media rights and consent</Text>
  <Text style={{color:t.foreground}}>I have permission to share this video and its audio. I agree that HoopCheck and its approved video provider can process and moderate it.</Text>
  <Pressable accessibilityRole="checkbox" accessibilityLabel="Confirm media rights and consent" accessibilityState={{checked:consent,disabled:busy}} disabled={busy} onPress={()=>setConsent(value=>!value)} style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:t.spacing.sm}}>
   <View style={{width:24,height:24,borderWidth:2,borderColor:consent?studioOrange:t.muted,borderRadius:4,alignItems:"center",justifyContent:"center"}}>
    <Text style={{color:t.foreground,fontWeight:"700"}}>{consent?"✓":""}</Text>
   </View>
   <Text style={{color:t.foreground}}>{consent?"Checked":"Unchecked"}</Text>
  </Pressable>
 </View>:null}
 {canRead&&visibleRows?.map(r=>{const status=studioQueueReply(r);return <View key={"reel-source:"+r.post_id.toLowerCase()} style={{gap:t.spacing.sm,padding:t.spacing.md,borderWidth:1,borderColor:t.border,borderRadius:t.courtside.card.radius,backgroundColor:t.surface}}>
 <Text style={{...t.type.ui,...t.type.section,color:t.foreground}}>{r.caption||"Video post"}</Text><Text style={{color:t.muted}}>{formatNativeDate(language,r.created_at)}</Text>
 <View style={{borderStartWidth:2,borderStartColor:studioOrange,paddingStart:8,gap:4}}><Text style={{...t.type.ui,color:t.foreground,fontWeight:"800"}}>{status.label}</Text>{status.reason?<Text style={{...t.type.ui,color:t.muted}}>{status.reason}</Text>:null}</View>
 {r.state==="eligible"&&coverPreference?.postId===r.post_id?<View style={{gap:6}}><Text style={{color:t.muted}}>{nativeReelCoversEnabled?"Selected cover: "+(coverPreference.ms/1000).toFixed(2)+"s":"Custom published covers are unavailable. The provider will choose the thumbnail."}</Text><Button secondary disabled={busy} onPress={()=>setCoverPreference(null)}>Use default cover</Button></View>:null}
 {r.state==="eligible"?<Button secondary disabled={busy||!consent||!canCreate||Boolean(tagReview&&tagReview.postId===r.post_id)} onPress={()=>void run({action:"submit",postId:r.post_id,consent:true,...(nativeReelCoversEnabled&&coverPreference?.postId===r.post_id?{coverMs:coverPreference.ms}:{}),...(target?{targeted:true as const}:{})})}>{ft("Submit for review")}</Button>:r.state==="pending_review"?<Button secondary disabled={busy} onPress={()=>void run({action:"withdraw",postId:r.post_id,...(target?{targeted:true as const}:{})})}>{ft("Withdraw Reel submission")}</Button>:null}
 </View>;})}
 </ScrollView>;
}
