import {useForegroundHomeResetProtection} from "../src/native/useForegroundHomeResetProtection";
import {useNativeThreadDraftAccess} from "../src/native/drafts";
import {useEffect,useRef,useState,useCallback} from "react";
import {BackHandler,Platform,Pressable,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {useRouter} from "expo-router";
import {randomUUID} from "expo-crypto";
import {Ionicons} from "@expo/vector-icons";
import {dmId} from "../../../lib/hoopchat/dm1-contract";
import {useDmArchive} from "../../../lib/hoopchat/use-dm-archive";
import {useDirectMessages} from "../../../lib/hoopchat/use-direct-messages";
import {supabase} from "../src/lib/supabase";
import {useMfaSession} from "../src/native/mfa";
import {useNetwork} from "../src/native/network";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useDmPresence} from "../src/native/useDmPresence";
import {useEntryTheme} from "../src/theme";
import {Button,Input} from "../src/primitives";
import {offerChatPushAfterFirstValue,subscribeChatPushRefresh} from "../src/native/nativeChatPush";
import {AppText as Text} from "./AppText";
import {Sheet} from "./Sheet";
import {ProfileAvatar} from "./ProfileAvatar";
import {DmInbox,PeerBadges,roleLabel} from "./chat/DmInbox";
import {DmConversation} from "./chat/DmConversation";
import {DmRequests} from "./chat/DmRequests";
import {DmPrivacyPanel} from "./chat/DmPrivacyPanel";

const nativeDmRequestsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_DM_REQUESTS_ENABLED==="true";

export function NativeDirectMessagesV2({peer}:{peer?:string}){
 const security=useMfaSession(),{account}=useNativeAccount(),{offline}=useNetwork();
 const theme=useEntryTheme(),active=useActiveScreen(),owner=security.owner;
 if(!owner)return <View style={{padding:20}}><Text style={{color:theme.foreground}}>Sign in to use Direct Messages.</Text></View>;
 if(security.phase!=="ready"||account?.user.id!==owner)return <View style={{padding:20}}><Text style={{color:theme.foreground}}>Checking your account before opening messages.</Text></View>;
 return <DirectView key={owner} owner={owner} online={!offline} active={active} offline={offline} peer={peer}/>;
}

type SubView="inbox"|"requests"|"settings";

function DirectView({owner,online,active,offline,peer}:{owner:string;online:boolean;active:boolean;offline:boolean;peer?:string}){
 const theme=useEntryTheme(),router=useRouter();
 const legacy=useCallback((id:string)=>router.replace({pathname:"/messages",params:{thread:id}}),[router]);
 const onConfirmedSend=useCallback(()=>offerChatPushAfterFirstValue(owner),[owner]);
 const nativeTextDrafts=useNativeThreadDraftAccess(owner);
 const dm=useDirectMessages({nativeTextDrafts,client:supabase,owner,online,active,requestsEnabled:nativeDmRequestsEnabled,makeId:randomUUID,legacy,v2:true,onConfirmedSend});
 // Only refresh the verified, visible owner; never use notification payload as message data.
 useEffect(()=>{
  if(!active||!online)return;
  return subscribeChatPushRefresh(recipient=>{if(recipient===owner)void dm.refreshActivity();});
 },[active,online,owner,dm.refreshActivity]);
 useForegroundHomeResetProtection(Boolean(dm.busy||dm.pending||dm.outboxEntries.length));
 useDmPresence(supabase,owner,active&&online);
 const [safety,setSafety]=useState<"report"|"block"|null>(null),[reason,setReason]=useState(""),[notice,setNotice]=useState("");
 const [view,setView]=useState<SubView>("inbox");
 const selectedFromProfile=useRef<string|null>(null);
 const begin=dm.begin;
 useEffect(()=>{
  if(!active||!online||!dmId(peer)||peer===owner||selectedFromProfile.current===peer)return;
  selectedFromProfile.current=peer;
  void begin(peer);
 },[peer,online,active,owner,begin]);
 useEffect(()=>{setSafety(null);setReason("");setNotice("");},[dm.selected]);
 useEffect(()=>{if(dm.thread)setView("inbox");},[dm.thread]);
 // Mirror the Sheet pattern: while a conversation is open, Android hardware
 // back closes it to the inbox instead of popping the whole /messages route.
 const closeThread=useRef(()=>{});
 useEffect(()=>{closeThread.current=()=>{dm.choose("");};});
 const threadOpen=Boolean(dm.thread);
 useEffect(()=>{
  if(!threadOpen||Platform.OS!=="android")return;
  const listener=BackHandler.addEventListener("hardwareBackPress",()=>{closeThread.current();return true;});
  return ()=>listener.remove();
 },[threadOpen]);
 const line={color:theme.foreground},muted={color:theme.muted};
 const inThread=Boolean(dm.thread);
 const title=!online?"Direct Messages":inThread?dm.thread!.peer.display_name:view==="requests"?"Message requests":view==="settings"?"Message settings":"Direct Messages";
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{
  if(!active||!online)return;
  const timer=setInterval(()=>setNow(Date.now()),15000);
  return ()=>clearInterval(timer);
 },[active,online]);
 const presence=(()=>{
  const state=dm.peerState;
  if(!online||!active||!inThread||!state?.presence_allowed||!state.peer_last_seen_at)return null;
  const seen=Date.parse(state.peer_last_seen_at);
  if(Number.isFinite(seen)&&now>=seen&&now-seen<5*60*1000)return "Active now";
  return "Last seen "+new Date(state.peer_last_seen_at).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
 })();
 const back=()=>{if(inThread)dm.choose("");else if(view!=="inbox")setView("inbox");else router.replace("/messages");};
 const submitSafety=async()=>{
  if(!safety)return;
  const confirmed=await dm.safety(safety,reason);
  if(confirmed){setNotice(safety==="report"?"Report submitted.":"Member blocked.");setSafety(null);setReason("");}
 };
 return <SafeAreaView edges={["top","left","right","bottom"]} style={{flex:1,backgroundColor:theme.background}}>
  <View style={{padding:14,gap:8,borderBottomWidth:1,borderColor:theme.border}}>
   <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
    <Pressable accessibilityRole="button" accessibilityLabel={inThread?"Back to Direct Messages":view!=="inbox"?"Back to inbox":"Back to HoopChat"} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}} onPress={back}><Ionicons name="chevron-back" size={23} color={theme.accentText}/></Pressable>
    <View style={{flex:1,minWidth:0}}>
     <Text accessibilityRole="header" style={{...theme.type.section,...line}} numberOfLines={1}>{title}</Text>
     {presence?<Text style={{...muted,fontSize:12}}>{presence}</Text>:null}
    </View>
    {inThread&&online?<Button secondary onPress={()=>setSafety("report")} accessibilityLabel="Report conversation">Report</Button>:null}
    {!inThread&&view==="inbox"&&online?<Pressable accessibilityRole="button" accessibilityLabel="Message settings" onPress={()=>setView("settings")} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="settings-outline" size={22} color={theme.accentText}/></Pressable>:null}
   </View>
   {!online?<Text accessibilityRole="alert" style={muted}>{offline?"You're offline. Reconnect before reading or sending messages. Unsent messages stay in memory while this view is open.":"Checking your account before opening messages."}</Text>:null}
   {dm.error?<View style={{gap:5}}><Text accessibilityRole="alert" style={{color:theme.error}}>{dm.error}</Text>{online?<Button secondary onPress={()=>{if(!dm.selected&&dmId(peer)&&peer!==owner){void dm.begin(peer);}else void dm.refresh();}}>Retry</Button>:null}</View>:null}
   {notice?<Text accessibilityLiveRegion="polite" style={line}>{notice}</Text>:null}
   {dm.requestNotice?<Text accessibilityLiveRegion="polite" style={line}>{dm.requestNotice}</Text>:null}
  </View>
  {inThread&&online&&active?<DmConversation key={dm.thread!.id} dm={dm} owner={owner} theme={theme} client={supabase}/>:null}
  {inThread&&!online?<View style={{padding:14}}><Text style={muted}>This conversation will reload when you reconnect.</Text></View>:null}
  {online&&active&&!inThread&&view==="requests"?<DmRequests requests={dm.requestsV2} theme={theme} busy={dm.busy} onAccept={item=>void dm.acceptRequest(item)} onDecline={item=>void dm.declineRequest(item)} onBlock={item=>void dm.blockRequest(item)}/>:null}
  {online&&active&&!inThread&&view==="settings"?(dm.privacy?<DmPrivacyPanel privacy={dm.privacy} theme={theme} onSave={patch=>void dm.savePrivacy(patch)}/>:<View style={{padding:14}}><Text style={muted}>Loading message settings…</Text></View>):null}
  {!inThread&&view==="inbox"?<View style={{flex:1}}>
   {online?<View style={{padding:14,gap:8,borderBottomWidth:1,borderColor:theme.border}}>
     <Input value={dm.query} onChangeText={dm.search} maxLength={64} accessibilityLabel="Find a member" placeholder="Find a member"/>
     {dm.searching?<Text accessibilityLiveRegion="polite" style={muted}>Looking for members…</Text>:null}
     {dm.searchError?<Text accessibilityRole="alert" style={muted}>{dm.searchError}</Text>:null}
     {dm.peers.map(member=><Pressable key={member.id} accessibilityRole="button" accessibilityLabel={"Message "+member.display_name} disabled={dm.busy} onPress={()=>void dm.begin(member.id,member)} style={{minHeight:52,flexDirection:"row",alignItems:"center",gap:8,borderBottomColor:theme.border,borderBottomWidth:1}}>
       <ProfileAvatar url={member.avatar_url} name={member.display_name} size={36}/>
       <View style={{flex:1,minWidth:0}}>
        <View style={{flexDirection:"row",alignItems:"center",gap:5}}><Text style={line} numberOfLines={1}>{member.display_name}</Text><PeerBadges peer={member} theme={theme}/></View>
        <Text style={muted} numberOfLines={1}>{roleLabel(member)}{member.team_label?" · "+member.team_label:""}</Text>
       </View>
      </Pressable>)}
     {dm.requestError?<View style={{gap:5}}><Text accessibilityRole="alert" style={{color:theme.error}}>{dm.requestError}</Text><Button secondary onPress={()=>void dm.reloadRequestsV2()}>Retry requests</Button></View>:null}
     <Text accessibilityRole="header" style={{...theme.type.section,...line}}>Inbox {dm.unread?("· "+dm.unread+" unread"):""}</Text>
     {dm.loading?<Text accessibilityLiveRegion="polite" style={muted}>Loading inbox…</Text>:null}
    </View>:null}
   {online?<DmInbox threads={dm.threads} owner={owner} theme={theme} requestCount={dm.requestCountV2}
     onOpenThread={id=>dm.choose(id)} onOpenRequests={()=>setView("requests")}
     onThreadState={(id,patch)=>void dm.setThreadState(id,patch)}
     footer={active?<View style={{padding:14}}><NativeSentArchive key={owner} owner={owner}/></View>:undefined}/>:null}
  </View>:null}
  {inThread?<View style={{paddingHorizontal:14,paddingBottom:10}}>
   {online?<Button secondary disabled={dm.busy} onPress={()=>setSafety("block")}>Block member</Button>:null}
  </View>:null}
  <Sheet open={Boolean(safety)&&online&&active} onClose={()=>setSafety(null)} title={safety==="block"?"Block this member?":"Report conversation"}>
   <View style={{padding:14,gap:12}}>{safety==="report"?<>
     <Text style={muted}>Your reason is sent to HoopCheck's report queue. Your message history is not attached.</Text><Input accessibilityLabel="Reason for report" value={reason} onChangeText={setReason} maxLength={450} multiline/>
    </>:<Text style={muted}>Neither account can send into this conversation after the block.</Text>}
    <Button disabled={dm.busy||(safety==="report"&&reason.trim().length<3)} onPress={()=>void submitSafety()}>{safety==="block"?"Confirm block":"Submit report"}</Button>
   </View>
  </Sheet>
 </SafeAreaView>;
}

function NativeSentArchive({owner}:{owner:string}){
 const theme=useEntryTheme(),a=useDmArchive(supabase,owner);
 const line={color:theme.foreground},muted={color:theme.muted};
 if(!a.opened)return <Button secondary onPress={()=>void a.inbox()}>My sent-message archive</Button>;
 return <View style={{gap:8,borderTopWidth:1,borderColor:theme.border,paddingTop:12}}>
  <Text accessibilityRole="header" style={{...theme.type.section,...line}}>My sent-message archive</Text>
  <Text style={muted}>Read-only messages you sent in conversations with deleted accounts. Received messages and former account identities are removed.</Text>
  <Button secondary onPress={a.reset}>Close archive</Button>
  {a.busy?<Text accessibilityLiveRegion="polite" style={muted}>Loading archive…</Text>:null}
  {a.error?<Text accessibilityRole="alert" style={{color:theme.error}}>{a.error}</Text>:null}
  {a.selected?<><Button secondary disabled={a.busy} onPress={()=>void a.inbox()}>Back to archive</Button>
   {a.messages.map(message=><View key={message.id} style={{backgroundColor:theme.surface,padding:12,borderRadius:16,gap:4}}><Text style={muted}>{new Date(message.created_at).toLocaleString()}</Text><Text style={line}>{message.body}</Text></View>)}
   {a.messages.length===40?<Button secondary disabled={a.busy} onPress={()=>{if(a.selected)void a.history(a.selected,true);}}>Earlier sent messages</Button>:null}
   {a.error?<Button secondary disabled={a.busy} onPress={()=>{if(a.selected)void a.history(a.selected);}}>Retry</Button>:null}
  </>:<>
   {!a.busy&&!a.error&&!a.threads.length?<Text style={muted}>No archived conversations.</Text>:null}
   {a.threads.map(thread=><Button key={thread.id} secondary disabled={a.busy} onPress={()=>void a.history(thread)}>{new Date(thread.last_message_at).toLocaleDateString()} · {thread.message_count} sent</Button>)}
   {a.threads.length===30?<Button secondary disabled={a.busy} onPress={()=>void a.inbox(true)}>Older archived conversations</Button>:null}
   <Button secondary disabled={a.busy} onPress={()=>void a.inbox()}>Refresh archive</Button>
  </>}
 </View>;
}
