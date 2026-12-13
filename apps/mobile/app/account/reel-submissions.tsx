import { formatNativeDate } from "../../src/native/languageFormat";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../../src/native/featureCopy";
import {useEffect,useRef,useState} from "react";
import {ScrollView,Text,TextInput,View} from "react-native";
import {MediaPostComposer} from "../../components/MediaPostComposer";
import {publicationReceiptsEnabled} from "../../src/native/publicationReceipt";
import {useNetwork,requireOnline} from "../../src/native/network";
import {Stack,useLocalSearchParams,useRouter} from "expo-router";
import {SafeAreaView} from "react-native-safe-area-context";
import {Button} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {nativeReelSubmissionsEnabled,requestReelSubmissions,type ReelSubmission,type ReelSubmissionAction} from "../../src/native/reelSubmissions";
import {reelProgressLabel,reelSourceHint,approvedHighlightCollection} from "../../src/native/reelSubmissionReceipts";
export default function ReelSubmissions(){
 const t=useEntryTheme(),{account}=useNativeAccount(),active=useActiveScreen();
 const params=useLocalSearchParams<{post?:string|string[]}>(),target=reelSourceHint(params.post);
 const {offline}=useNetwork();
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:t.background}}>
 <Stack.Screen options={{title:"My Reel submissions"}}/>
 {nativeReelSubmissionsEnabled&&active&&account?.user.accountType==="player"?<Panel key={account.user.id+":"+(target??"all")} owner={account.user.id} selected={target} canCreate={Boolean(account.features.canWriteHoopFeed&&!offline&&publicationReceiptsEnabled)}/>:<Text style={{padding:16,color:t.muted}}>Reel submissions are unavailable.</Text>}
 </SafeAreaView>;
}
function Panel({owner,selected,canCreate}:{owner:string;selected:string|null;canCreate:boolean}){
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
 const router=useRouter();const [target,setTarget]=useState(selected);
 const [creating,setCreating]=useState(false),[caption,setCaption]=useState("");
 const t=useEntryTheme(),[rows,setRows]=useState<ReelSubmission[]|null>(null),[consent,setConsent]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const [approvedOnly,setApprovedOnly]=useState(false);
 const visibleRows=rows===null?null:!target&&approvedOnly?approvedHighlightCollection(rows):rows;
 const pending=useRef<AbortController|null>(null),alive=useRef(false);
 useEffect(()=>{
  alive.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;pending.current?.abort();pending.current=null;
   setRows(null);setApprovedOnly(false);setConsent(false);setBusy(false);setCreating(false);setCaption("");setMessage("Session changed. Refresh access.");
  });
  return()=>{alive.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 },[]);
 async function run(op:ReelSubmissionAction){
  if(!alive.current||pending.current||op.action==="submit"&&!consent)return;
  const c=new AbortController();pending.current=c;setBusy(true);setRows(null);setMessage("");
  const timer=setTimeout(()=>c.abort(),15000);
  try{
   const data=await requestReelSubmissions(supabase,owner,op,c.signal);
   if(alive.current&&pending.current===c&&!c.signal.aborted){setRows(data);if(op.action!=="list"&&op.action!=="get")setConsent(false);setMessage(op.action==="submit"?"Submitted for review. Not published.":op.action==="withdraw"?"Submission withdrawn.":"");}
  }catch{if(alive.current&&pending.current===c){setRows(null);setConsent(false);setMessage("Request not confirmed. Refresh before retrying.");}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(alive.current)setBusy(false);}}
 }
 return <ScrollView contentContainerStyle={{padding:t.spacing.lg,paddingBottom:100,gap:t.spacing.md}}>
 <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>Submit to HoopReels</Text>
 <Text style={{color:t.muted}}>Choose one of your approved permanent HoopFeed videos. This requests review, not publication. Only submit media and audio you have permission to share. You can withdraw even after approval; approval does not guarantee playback.</Text>
 <Button secondary disabled={busy} onPress={()=>setConsent(v=>!v)}>{consent?"Consent confirmed · tap to undo":"Confirm media rights and processing consent"}</Button>
 <Text style={{color:t.muted}}>I confirm I have the necessary rights and consent to video processing and moderation by HoopCheck and its approved video provider.</Text>
 {canCreate?<Button secondary disabled={busy||creating} onPress={()=>{setCreating(true);setRows(null);setConsent(false);setMessage("");}}>Record or choose a Reel source video</Button>:<Button secondary disabled={busy} onPress={()=>router.push("/feed")}>Create a video in HoopFeed</Button>}
 {creating&&canCreate?<View style={{gap:t.spacing.sm,borderWidth:1,borderColor:t.border,padding:t.spacing.md,borderRadius:t.courtside.card.radius}}>
 <Text style={{color:t.foreground}}>Step 1 · Create your HoopFeed video. This is a community post visible under normal HoopFeed permissions, not a private Reel draft.</Text>
 <TextInput accessibilityLabel="Video caption" placeholder="Describe your video" placeholderTextColor={t.muted} value={caption} onChangeText={setCaption} multiline maxLength={2000} style={{minHeight:64,color:t.foreground,borderWidth:1,borderColor:t.border,padding:10,borderRadius:10}}/>
 <MediaPostComposer key={owner} reelSourceOnly userId={owner} enabled={canCreate} caption={caption} token={async()=>{await requireOnline();const {data,error}=await supabase.auth.getSession();if(error||data.session?.user.id!==owner||!alive.current)throw Error("Session changed.");return data.session.access_token;}} onRefresh={()=>{setCreating(false);setMessage("Review your published video in HoopFeed before submitting it.");}} onPublished={async post=>{if(!alive.current)return;setCreating(false);setCaption("");setConsent(false);const id=reelSourceHint(post);if(!id){setMessage("Review your published video in HoopFeed.");return;}setTarget(id);await run({action:"get",postId:id});}}/>
 <Button secondary onPress={()=>{setCreating(false);setCaption("");}}>Close source composer</Button>
 </View>:null}
 {target?<><Text style={{color:t.muted}}>Selected HoopFeed video. Only an eligible video returned for your account can be submitted.</Text><Button secondary disabled={busy} onPress={()=>{setTarget(null);setRows(null);setApprovedOnly(false);setConsent(false);setMessage("");}}>Show all my videos</Button></>:null}
 <Button disabled={busy||creating} onPress={()=>void run(target?{action:"get",postId:target}:{action:"list"})}>{busy?"Checking…":target?"Check selected video":"Load my videos"}</Button>
 {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
 {rows!==null&&!target?<>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||!approvedOnly} onPress={()=>setApprovedOnly(false)}>All videos</Button><Button secondary disabled={busy||approvedOnly} onPress={()=>setApprovedOnly(true)}>Approved highlights ({approvedHighlightCollection(rows).length})</Button></View>
  {approvedOnly?<Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>My approved highlights · Private</Text>:null}
  {approvedOnly?<Text style={{color:t.muted}}>Approved submissions in your loaded video list, including publication holds. Approval does not guarantee public visibility or playback.</Text>:null}
  {rows.length===50?<Text style={{color:t.muted}}>Showing the latest available list of up to 50 submissions, not your complete video history.</Text>:null}
 </>:null}
 {visibleRows?.length===0?<Text style={{color:t.muted}}>{target?"Selected video unavailable for this account or not eligible.":approvedOnly?"No approved highlights in the loaded list.":"No eligible videos or submissions. Create a video post in HoopFeed first."}</Text>:null}
 {visibleRows?.map(r=><View key={r.post_id} style={{gap:t.spacing.sm,padding:t.spacing.md,borderWidth:1,borderColor:t.border,borderRadius:t.courtside.card.radius,backgroundColor:t.surface}}>
 <Text style={{...t.type.ui,...t.type.section,color:t.foreground}}>{r.caption||"Video post"}</Text><Text style={{color:t.muted}}>{formatNativeDate(language,r.created_at)} · {reelProgressLabel(r)}</Text>
 {r.state==="eligible"?<Button disabled={busy||!consent} onPress={()=>void run({action:"submit",postId:r.post_id,consent:true,...(target?{targeted:true as const}:{})})}>{ft("Submit for review")}</Button>:r.state==="pending_review"?<Button secondary disabled={busy} onPress={()=>void run({action:"withdraw",postId:r.post_id,...(target?{targeted:true as const}:{})})}>{ft("Withdraw Reel submission")}</Button>:null}
 </View>)}
 </ScrollView>;
}
