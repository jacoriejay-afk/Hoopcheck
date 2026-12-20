import {reelEditorText} from "../../../../lib/mobile-copy/reel-editor-copy";
import { formatNativeDate } from "../../src/native/languageFormat";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../../src/native/featureCopy";
import {useCallback,useEffect,useRef,useState} from "react";
import { Alert, Platform, ScrollView, TextInput, View } from "react-native";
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
import {reelSourceHint,approvedHighlightCollection,canSubmitReelSource} from "../../src/native/reelSubmissionReceipts";
import {ReelDraftPublishGate} from "../../components/ReelDraftPublishGate";
import {studioQueueReply,studioOrange} from "../../src/native/creatorStudioPhaseOne";
export default function LegacyReelSubmissions(){
 const {post}=useLocalSearchParams<{post?:string|string[]}>(),target=reelSourceHint(post);
 return <Redirect href={{pathname:"/account/creator-studio",params:{...(target?{post:target}:{})}}}/>;
}
export function ReelSubmissions({creatorOwner=null,pilotOwner=null,selectedPost,legacyDraftOnly=false}:{creatorOwner?:string|null;pilotOwner?:string|null;selectedPost?:string;legacyDraftOnly?:boolean}={}){
 const t=useEntryTheme(),{account}=useNativeAccount(),active=useActiveScreen();
 const params=useLocalSearchParams<{post?:string|string[]}>(),target=reelSourceHint(selectedPost??params.post);
 const {offline}=useNetwork();
 const pilot=Boolean(!nativeReelSubmissionsEnabled&&active&&!offline&&account?.user.accountType==="player"&&account.user.id===pilotOwner);
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:t.background}}>
 {account&&active&&!offline&&(pilot||(nativeReelSubmissionsEnabled&&(account.user.accountType==="player"||account.user.id===creatorOwner)))?<Panel key={account.user.id+":"+(target??"all")} owner={account.user.id} selected={target} pilot={pilot} legacyDraftOnly={legacyDraftOnly} managementOnly={selectedPost!==undefined||legacyDraftOnly} canRead={!offline} canCreate={Boolean(account.features.canWriteHoopFeed&&!offline&&publicationReceiptsEnabled)}/>:<Text style={{padding:16,color:t.muted}}>Reel submissions are unavailable.</Text>}
 </SafeAreaView>;
}
function Panel({owner,selected,canRead,canCreate,pilot,managementOnly,legacyDraftOnly}:{owner:string;selected:string|null;canRead:boolean;canCreate:boolean;pilot:boolean;managementOnly:boolean;legacyDraftOnly:boolean}){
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
  if(legacyDraftOnly||!canRead||!alive.current||pending.current||(op.action==="submit"&&!canSubmitReelSource({legacyDraftOnly,managementOnly,consent,canCreate,postId:op.postId,selected,target})))return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  const timer=setTimeout(()=>c.abort(),15000);
  try{
   const data=await requestReelSubmissions(supabase,owner,op,c.signal,nativeReelSubmissionsEnabled||pilot,pilot);
   if(alive.current&&pending.current===c&&!c.signal.aborted){setRows(data);if(op.action!=="list"&&op.action!=="get")setConsent(false);setMessage(op.action==="submit"?reelEditorText(language,"progress_submittedReview"):op.action==="withdraw"?reelEditorText(language,"progress_withdrawn"):"");}
  }catch{if(alive.current&&pending.current===c){setConsent(false);setMessage(reelEditorText(language,"progress_requestUnconfirmed"));}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(alive.current)setBusy(false);}}
 },[canRead,canCreate,consent,language,owner,pilot,managementOnly,legacyDraftOnly,selected,target]);
 useEffect(()=>{
  if(!canRead){pending.current?.abort();pending.current=null;setRows(null);setBusy(false);setConsent(false);opened.current=false;return;}
  if(opened.current)return;
  opened.current=true;
  if(legacyDraftOnly){void draftAction("load");return;}
  void run(selected?{action:"get",postId:selected}:{action:"list"});
 },[canRead,run,selected,legacyDraftOnly]);
 return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{padding:t.spacing.lg,paddingBottom:100,gap:t.spacing.md}}>
 <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>{legacyDraftOnly?"Saved draft":managementOnly?"Reel details":"Reel upload queue"}</Text>
 {!managementOnly&&!creating?<>
 <Text style={{color:t.muted}}>Choose one of your approved permanent HoopFeed videos. This requests review, not publication. Only submit media and audio you have permission to share. You can withdraw even after approval; approval does not guarantee playback.</Text>
 <Button secondary disabled={busy} onPress={()=>setConsent(v=>!v)}>{consent?"Consent confirmed · tap to undo":"Confirm media rights and processing consent"}</Button>
 <Text style={{color:t.muted}}>I confirm I have the necessary rights and consent to video processing and moderation by HoopCheck and its approved video provider.</Text>
 </>:null}
 {!managementOnly&&canCreate&&Platform.OS!=="web"&&!creating?<View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>{reelEditorText(language,"draftTitle")}</Text><Text style={{color:t.muted}}>One saved draft per account on this device. Cache can be cleared by the operating system. Nothing is uploaded until you explicitly post the source.</Text><Button secondary disabled={busy||draftBusy} onPress={()=>void draftAction("load")}>{reelEditorText(language,"draftResume")}</Button><Button secondary disabled={busy||draftBusy} onPress={()=>Alert.alert("Delete saved draft?","This removes the local video and caption only.",[{text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:()=>void draftAction("delete")}])}>{reelEditorText(language,"draftDelete")}</Button></View>:null}
 {!managementOnly&&canCreate?<Button secondary disabled={busy||creating||draftBusy} onPress={()=>{setDraft(null);setPlayerTags([]);setDirectoryTag(undefined);setCreating(true);setRows(null);setConsent(false);setMessage("");}}>Record or choose a Reel source video</Button>:!managementOnly?<Text style={{color:t.muted}}>New Reel sources require online access and verified HoopFeed posting permission. You can still check existing submissions.</Text>:null}
 {creating&&canCreate?<View style={{gap:t.spacing.sm,borderWidth:1,borderColor:t.border,padding:t.spacing.md,borderRadius:t.courtside.card.radius}}>
 {!legacyDraftOnly?<Text style={{color:t.foreground}}>This is a HoopFeed video, not a private Reel draft.</Text>:null}
 <MediaPostComposer localReelDraftOnly={legacyDraftOnly} directoryTag={directoryTag} key={owner} reelCaptionControl={<>
 <Text style={{color:t.foreground,fontWeight:"700"}}>Video caption (required)</Text>
 <TextInput accessibilityLabel="Video caption" placeholder="Describe your video" placeholderTextColor={t.muted} value={caption} onChangeText={setCaption} editable={!composerBusy} multiline maxLength={2000} style={{minHeight:64,color:t.foreground,borderWidth:1,borderColor:t.border,padding:10,borderRadius:10}}/>
 <ReelCaptionTools owner={owner} caption={caption} onCaption={setCaption} tags={playerTags} onTags={setPlayerTags} directoryTag={directoryTag} onDirectory={setDirectoryTag} disabled={composerBusy}/>
 </>} draftVideo={draft?.video} draftCoverMs={draft?.metadata.coverMs} onBusyChange={setComposerBusy} onSaveDraft={Platform.OS!=="web"?async (video,coverMs)=>{const epoch=draftEpoch.current;const current=()=>alive.current&&draftEpoch.current===epoch;const save=draft?updatePrivateReelDraft:savePrivateReelDraft;const saved=await save(owner,video,caption,current,coverMs,playerTags);if(!current())throw Error("Session changed.");setDraft(saved);return saved.video;}:undefined} reelSourceOnly userId={owner} enabled={canCreate} caption={caption} token={async()=>{await requireOnline();const {data,error}=await supabase.auth.getSession();if(error||data.session?.user.id!==owner||!alive.current)throw Error("Session changed.");return data.session.access_token;}} onRefresh={()=>{setCreating(false);setDraft(null);setMessage("Review your published video in HoopFeed before submitting it. If your saved draft was already published, delete it before posting again.");}} onPublished={async (post,coverMs,backedUp)=>{if(!alive.current)return;const confirmed=reelSourceHint(post);if(confirmed&&(draft||backedUp)){const epoch=draftEpoch.current;try{await deletePrivateReelDraft(owner,()=>alive.current&&draftEpoch.current===epoch);}catch{/* Keep the local draft if cleanup is unconfirmed. */}}if(!alive.current)return;setDraft(null);setCreating(false);setCaption("");setConsent(false);const id=reelSourceHint(post);if(!id){setMessage("Review your published video in HoopFeed.");return;}setTarget(id);setCoverPreference(coverMs===undefined?null:{postId:id,ms:coverMs});if(identityTagsEnabled&&playerTags.length)setTagReview({postId:id,tags:playerTags});setPlayerTags([]);setDirectoryTag(undefined);await run({action:"get",postId:id});}}/>
 {legacyDraftOnly&&draft?<ReelDraftPublishGate draftId={draft.metadata.createdAt}/>:null}
 <Button secondary disabled={composerBusy} onPress={()=>{setCreating(false);setDraft(null);setCaption("");setPlayerTags([]);setDirectoryTag(undefined);}}>{legacyDraftOnly?"Close editor":"Close source composer"}</Button>
 </View>:null}
 {tagReview&&identityTagsEnabled&&tagReview.postId===target&&rows?.some(row=>row.post_id===tagReview.postId)?<ReelTagReview key={tagReview.postId} owner={owner} postId={tagReview.postId} tags={tagReview.tags} enabled={canCreate} onClose={()=>setTagReview(null)}/>:null}
 {target&&!managementOnly?<><Text style={{color:t.muted}}>Selected HoopFeed video. Only an eligible video returned for your account can be submitted.</Text><Button secondary disabled={busy} onPress={()=>{setTarget(null);setCoverPreference(null);setTagReview(null);setRows(null);setApprovedOnly(false);setConsent(false);setMessage("");}}>Show all my videos</Button></>:null}
 {!legacyDraftOnly?<Button secondary disabled={!canRead||busy||creating} onPress={()=>void run(target?{action:"get",postId:target}:{action:"list"})}>{busy?"Checking…":target?"Check selected video":"Load my videos"}</Button>:!creating?<Button secondary disabled={draftBusy||!canCreate} onPress={()=>void draftAction("load")}>{draftBusy?"Opening draft…":"Open saved draft"}</Button>:null}
 {!canRead?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Reconnect to check Reel status.</Text>:null}
 {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
 {rows!==null&&!target?<>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||!approvedOnly} onPress={()=>setApprovedOnly(false)}>All videos</Button><Button secondary disabled={busy||approvedOnly} onPress={()=>setApprovedOnly(true)}>Approved highlights ({approvedHighlightCollection(rows).length})</Button></View>
  {approvedOnly?<Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>My approved highlights · Private</Text>:null}
  {approvedOnly?<Text style={{color:t.muted}}>Approved submissions in your loaded video list, including publication holds. Approval does not guarantee public visibility or playback.</Text>:null}
  {rows.length===50?<Text style={{color:t.muted}}>Showing the latest available list of up to 50 submissions, not your complete video history.</Text>:null}
 </>:null}
 {visibleRows?.length===0?<Text style={{color:t.muted}}>{target?"Selected video unavailable for this account or not eligible.":approvedOnly?"No approved highlights in the loaded list.":"No eligible videos or submissions. Create a video post in HoopFeed first."}</Text>:null}
 {canRead&&visibleRows?.map(r=>{const status=studioQueueReply(r);return <View key={r.post_id} style={{gap:t.spacing.sm,padding:t.spacing.md,borderWidth:1,borderColor:t.border,borderRadius:t.courtside.card.radius,backgroundColor:t.surface}}>
 <Text style={{...t.type.ui,...t.type.section,color:t.foreground}}>{r.caption||"Video post"}</Text><Text style={{color:t.muted}}>{formatNativeDate(language,r.created_at)}</Text>
 <View style={{borderStartWidth:2,borderStartColor:studioOrange,paddingStart:8,gap:4}}><Text style={{...t.type.ui,color:t.foreground,fontWeight:"800"}}>{status.label}</Text>{status.reason?<Text style={{...t.type.ui,color:t.muted}}>{status.reason}</Text>:null}</View>
 {!managementOnly&&r.state==="eligible"&&coverPreference?.postId===r.post_id?<View style={{gap:6}}><Text style={{color:t.muted}}>{nativeReelCoversEnabled?"Selected cover: "+(coverPreference.ms/1000).toFixed(2)+"s":"Custom published covers are unavailable. The provider will choose the thumbnail."}</Text><Button secondary disabled={busy} onPress={()=>setCoverPreference(null)}>Use default cover</Button></View>:null}
 {managementOnly&&!legacyDraftOnly&&r.state==="eligible"&&selected===r.post_id&&target===selected?<Button secondary disabled={busy||!canCreate} accessibilityRole="checkbox" accessibilityState={{checked:consent}} onPress={()=>setConsent(v=>!v)}>{(consent?"✓ ":"☐ ")+"I own this video or have permission to post it and consent to processing and moderation."}</Button>:null}
 {(!managementOnly||(!legacyDraftOnly&&selected===r.post_id&&target===selected))&&r.state==="eligible"?<Button disabled={busy||!consent||!canCreate||Boolean(tagReview&&tagReview.postId===r.post_id)} onPress={()=>void run({action:"submit",postId:r.post_id,consent:true,...(nativeReelCoversEnabled&&coverPreference?.postId===r.post_id?{coverMs:coverPreference.ms}:{}),...(target?{targeted:true as const}:{})})}>{ft("Submit for review")}</Button>:r.state==="pending_review"?<Button secondary disabled={busy} onPress={()=>void run({action:"withdraw",postId:r.post_id,...(target?{targeted:true as const}:{})})}>{ft("Withdraw Reel submission")}</Button>:null}
 </View>;})}
 </ScrollView>;
}
