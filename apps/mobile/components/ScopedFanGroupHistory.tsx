import {useCallback,useEffect,useRef,useState} from "react";
import ScopedFanGroupInvitation from "./ScopedFanGroupInvitation";
import {groupCreditCommandsAccepted} from "../../../lib/hoopgroups/group-credit-command.mjs";
import {scopedFanCommentArgs,scopedFanCommentTarget,scopedFanCommentUrl} from "../../../lib/social/scoped-fan-comment-link";
import {readExactScopedFanComment,useCommentChecks} from "../src/native/commentActions";
import {useLocalSearchParams} from "expo-router";
import ScopedFanGroupVideoView from "./ScopedFanGroupVideoView";
import ScopedFanGroupPhotoView from "./ScopedFanGroupPhotoView";
import {Share,Text,View} from "react-native";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import ScopedFanGroupComposer from "./ScopedFanGroupComposer";
import ScopedFanGroupPin from "./ScopedFanGroupPin";
import ScopedFanGroupReport from "./ScopedFanGroupReport";
import {supabase} from "../src/lib/supabase";
import type {GroupMembership} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedHistory,scopedFanCreditsAccepted,type GroupHistoryCursor,type GroupHistoryRow} from "../../../lib/team-hq/scoped-group-history.mjs";
const historyEnabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true";
const checksEnabled=historyEnabled&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED==="true";
export default function ScopedFanGroupHistory({membership}:{membership:GroupMembership}){
 if(!historyEnabled||!membership.member)return null;
 return <ScopedFanGroupFeed key={[membership.directory,membership.clubId,membership.groupId,membership.userId].join(":")} membership={membership}/>;
}
function ScopedFanGroupFeed({membership}:{membership:GroupMembership}){
 const theme=useEntryTheme();const {directory,clubId,userId}=membership;
 const [postId,setPostId]=useState<string|undefined>();
 const [rows,setRows]=useState<GroupHistoryRow[]>([]);
 const [cursor,setCursor]=useState<GroupHistoryCursor|null>(null);
 const [loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const pending=useRef<AbortController|null>(null);
 const autoLoaded=useRef(false);
 const actionScope=checksEnabled?scopedFanCommentArgs(membership):null;
 const checks=useCommentChecks(supabase,"scoped_fan_group",userId,postId,postId?rows.map(row=>row.id):[],Boolean(actionScope&&postId),false,actionScope??undefined);
 const [shareNote,setShareNote]=useState("");
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;autoLoaded.current=false;},[]);
 const params=useLocalSearchParams<{fanGroup?:string;fanPost?:string;fanComment?:string}>();
 const requestedGroup=params.fanGroup,requestedPost=params.fanPost,requestedComment=params.fanComment;
 useEffect(()=>{
  const target=scopedFanCommentTarget(requestedGroup,requestedPost,requestedComment);
  if(!checksEnabled||!membership.member||!target)return;
  if(target.group!==membership.groupId.toLowerCase()){setShareNote("This shared comment is unavailable.");return;}
  const c=new AbortController();pending.current?.abort();pending.current=c;
  setPostId(target.post);setRows([]);setLoaded(false);setCursor(null);setError(false);setBusy(true);setShareNote("");
  void readExactScopedFanComment(supabase,userId,{p_directory:directory,p_club:clubId,p_group:membership.groupId},target.post,target.comment,c.signal).then(row=>{
   if(c.signal.aborted||pending.current!==c)return;
   if(row){setRows([row]);setLoaded(true);}else setShareNote("This shared comment is unavailable.");
  }).finally(()=>{if(pending.current===c){pending.current=null;setBusy(false);}});
  return ()=>{c.abort();if(pending.current===c)pending.current=null;};
 },[clubId,directory,membership.groupId,membership.member,userId,requestedGroup,requestedPost,requestedComment]);
 const load=useCallback(async (parent:string|undefined,next:GroupHistoryCursor|null)=>{
  pending.current?.abort();const c=new AbortController();pending.current=c;
  setPostId(parent);setRows([]);setCursor(null);setLoaded(false);setError(false);setBusy(true);setShareNote("");
  try{
   const page=await requestScopedHistory({enabled:historyEnabled,creditsEnabled:scopedFanCreditsAccepted,scope:{directory,clubId},userId,membership,kind:parent?"comments":"posts",postId:parent,cursor:next,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
   if(pending.current===c&&!c.signal.aborted){setRows(page.rows);setCursor(page.nextCursor);setLoaded(true);}
  }catch{if(pending.current===c&&!c.signal.aborted)setError(true);}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 },[directory,clubId,userId,membership]);
 useEffect(()=>{
  if(autoLoaded.current||requestedGroup||requestedPost||requestedComment)return;
  autoLoaded.current=true;
  void load(undefined,null);
 },[load,requestedGroup,requestedPost,requestedComment]);

 return <View style={{gap:theme.spacing.sm}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{postId?"Comments":"Fan Group feed"}</Text>
 <Button secondary disabled={busy} onPress={()=>void load(postId,null)}>{loaded?"Refresh":postId?"Load comments":"Load posts"}</Button>{postId&&<Button secondary onPress={()=>void load(undefined,null)}>Back to posts</Button>}
 <Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{busy?"Loading…":error?"History could not be confirmed. Retry.":loaded&&rows.length===0?(postId?"No comments yet.":"No approved group posts on this page."):""}</Text>
 {loaded&&!postId&&<ScopedFanGroupPin key={membership.groupId+":"+membership.userId+":"+(cursor?.id??"first")} membership={membership} onComments={id=>void load(id,null)}/>}
 {loaded&&<ScopedFanGroupComposer key={postId??"posts"} membership={membership} postId={postId}/>}
 {shareNote?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{shareNote}</Text>:null}
 {rows.map(row=><GlassCard key={row.id} style={{gap:theme.spacing.sm}}><Text style={{color:theme.muted}}>{row.authorId===userId?"You":"Member"} · {new Date(row.createdAt).toLocaleString()}</Text><Text style={{color:theme.foreground}}>{row.body}</Text>{!postId&&<>
  {groupCreditCommandsAccepted&&row.authorId!==userId&&<ScopedFanGroupInvitation owner={userId} view={{directory,clubId,groupId:membership.groupId,postId:row.id}}/>}
  {scopedFanCreditsAccepted&&row.credits&&<View accessibilityLabel="Fan Group credits">{row.credits.collaborator&&<Text style={{color:theme.foreground}}>With @{row.credits.collaborator}</Text>}{row.credits.mentions.length>0&&<Text style={{color:theme.muted}}>Tagged: {row.credits.mentions.map(handle=>"@"+handle).join(", ")}</Text>}</View>}
  {row.mediaKind === "video" && <ScopedFanGroupVideoView directory={directory} clubId={clubId} userId={userId} groupId={membership.groupId} submissionId={row.id} mode="member"/>}
  {(row.mediaKind === "photo" || row.mediaKind === undefined) && <ScopedFanGroupPhotoView directory={directory} clubId={clubId} userId={userId} groupId={membership.groupId} submissionId={row.id} mode="member"/>}
 </>}{postId&&checks.rows[row.id]?<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
    <Button secondary disabled={Boolean(checks.pending[row.id])} onPress={()=>void checks.toggle(row.id)}>{checks.rows[row.id].checked?"Remove Check":"Check"} · {checks.rows[row.id].total}</Button>
    <Button secondary onPress={()=>{const url=scopedFanCommentUrl(membership,postId,row.id);if(url)void Share.share({message:url}).catch(()=>setShareNote("Could not share this comment."));}}>Share comment</Button>
   </View>:null}{checks.failure===row.id?<Text accessibilityRole="alert" style={{color:theme.muted}}>Could not update this Check.</Text>:null}<ScopedFanGroupReport key={membership.userId+":"+membership.groupId+":"+(postId??"posts")+":"+row.id} membership={membership} postId={postId??row.id} commentId={postId?row.id:undefined} authorId={row.authorId}/>{!postId&&<Button secondary disabled={busy} onPress={()=>void load(row.id,null)}>View comments</Button>}</GlassCard>)}
 {cursor&&<Button secondary disabled={busy} onPress={()=>void load(postId,cursor)}>Next page</Button>}</View>;
}
