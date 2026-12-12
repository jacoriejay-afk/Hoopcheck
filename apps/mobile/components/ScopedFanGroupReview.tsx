import {useEffect,useRef,useState} from "react";
import ScopedFanGroupVideoView from "./ScopedFanGroupVideoView";
import ScopedFanGroupPhotoView from "./ScopedFanGroupPhotoView";
import ScopedFanGroupReportReview from "./ScopedFanGroupReportReview";
import ScopedFanGroupPinManagement from "./ScopedFanGroupPinManagement";
import {Text,View} from "react-native";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {scopedMembershipAuthTransition,type GroupScope} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedReview,type ReviewQueue,type ReviewDecision} from "../../../lib/team-hq/scoped-group-review.mjs";
const reviewEnabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_REVIEW_ACCEPTED==="true";
const publicationEnabled=reviewEnabled&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_PUBLICATION_ACCEPTED==="true";
export default function ScopedFanGroupReview({directory,clubId,userId}:GroupScope & {userId:string}){
 const theme=useEntryTheme();const [queue,setQueue]=useState<ReviewQueue|null>(null),[publicationMode,setPublicationMode]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),owner=useRef(userId);
 useEffect(()=>{if(!reviewEnabled)return;let mounted=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!mounted)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){pending.current?.abort();pending.current=null;setQueue(null);setBusy(false);setMessage("");}});return()=>{mounted=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};},[]);
 async function run(action:{action:"queue"}|{action:"publicationQueue"}|{action:"publish";groupId:string;submissionId:string}|{action:"decide";groupId:string;submissionId:string;decision:ReviewDecision}){
  if(!reviewEnabled||owner.current!==userId||pending.current||((action.action==="publish"||action.action==="publicationQueue")&&!publicationEnabled))return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  const input={enabled:reviewEnabled,scope:{directory,clubId},userId,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name:"fan_group_scoped_review_queue_for_club"|"fan_group_scoped_review_decide"|"fan_group_scoped_publication_queue_for_club"|"fan_group_scoped_publish_text",args:Record<string,string|number>,token:string,signal:AbortSignal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)};
  try{
   if(action.action==="queue"||action.action==="publicationQueue"){const value=action.action==="queue"?await requestScopedReview({...input,operation:{action:"queue"}}):await requestScopedReview({...input,operation:{action:"publicationQueue"}});if(pending.current===c&&!c.signal.aborted){setQueue(value);setPublicationMode(action.action==="publicationQueue");}}
   else if(action.action==="publish"){await requestScopedReview({...input,operation:action});if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage("Publication recorded. Reload the group to verify visibility.");}}
   else{await requestScopedReview({...input,operation:action});if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage(action.decision==="rejected"?"Rejected.":"Approved for publication review. Not published.");}}
  }catch{if(pending.current===c&&!c.signal.aborted){setQueue(null);setMessage("Review access or decision could not be confirmed. Reload the queue.");}}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!reviewEnabled)return null;

 return <><GlassCard><View style={{gap:theme.spacing.sm}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Moderation review</Text><Button secondary disabled={busy} onPress={()=>void run({action:"queue"})}>Verify access and load review queue</Button>{publicationEnabled&&<Button secondary disabled={busy} onPress={()=>void run({action:"publicationQueue"})}>Load approved content</Button>}<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{busy?"Checking…":message||(queue?.submissions.length===0?"No items in this queue.":"")}</Text>{queue?.submissions.map(row=><View key={row.id} style={{gap:theme.spacing.sm}}><Text style={{color:theme.muted}}>{(publicationMode?"Approved ":"Pending ")+(row.kind==="post"?"post":"comment")}</Text><Text style={{color:theme.foreground}}>{row.body}</Text>{row.kind==="post"&&<>
  {row.mediaKind === "video" && <ScopedFanGroupVideoView directory={directory} clubId={clubId} userId={userId} groupId={queue.groupId} submissionId={row.id} mode="review"/>}
  {(row.mediaKind === "photo" || row.mediaKind === undefined) && <ScopedFanGroupPhotoView directory={directory} clubId={clubId} userId={userId} groupId={queue.groupId} submissionId={row.id} mode="review"/>}
 </>}{row.mediaKind==="video_pending"&&<Text style={{color:theme.muted}}>Video is awaiting moderation or playback availability.</Text>}{publicationMode?(publicationEnabled&&<Button secondary disabled={busy||row.mediaKind==="video_pending"} onPress={()=>void run({action:"publish",groupId:queue.groupId,submissionId:row.id})}>Publish approved content</Button>):<><Button secondary disabled={busy||row.mediaKind==="video_pending"} onPress={()=>void run({action:"decide",groupId:queue.groupId,submissionId:row.id,decision:"approved_for_publication"})}>Approve for publication review</Button><Button secondary disabled={busy} onPress={()=>void run({action:"decide",groupId:queue.groupId,submissionId:row.id,decision:"rejected"})}>Reject</Button></>}</View>)}</View></GlassCard><ScopedFanGroupReportReview directory={directory} clubId={clubId} userId={userId}/><ScopedFanGroupPinManagement directory={directory} clubId={clubId} userId={userId}/></>;
}
