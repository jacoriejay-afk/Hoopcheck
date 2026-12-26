import {nativeFollowPrivacyEnabled} from "../src/native/followPrivacyClient";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy";
import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../src/native/useForegroundHomeResetProtection";
import {useNativeThreadDraftAccess} from "../src/native/drafts";
import {useEffect,useRef,useState,useCallback} from "react";
import {BackHandler,KeyboardAvoidingView,Linking,Platform,Pressable,ScrollView,TextInput,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {useRouter} from "expo-router";
import {randomUUID} from "expo-crypto";
import {Ionicons} from "@expo/vector-icons";
import {dmConversationStatus,dmId,dmIsSelf,dmLinkParts,type DirectMessage} from "../../../lib/hoopchat/dm1-contract";
import {useDmArchive} from "../../../lib/hoopchat/use-dm-archive";
import {useDirectMessages} from "../../../lib/hoopchat/use-direct-messages";
import {supabase} from "../src/lib/supabase";
import {useMfaSession} from "../src/native/mfa";
import {useNetwork} from "../src/native/network";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useEntryTheme} from "../src/theme";
import {Button,Input} from "../src/primitives";
import {offerChatPushAfterFirstValue,subscribeChatPushRefresh} from "../src/native/nativeChatPush";
import {AppText as Text} from "./AppText";
import {Sheet} from "./Sheet";
import {ProfileAvatar} from "./ProfileAvatar";
import {NativeDirectMessagesV2} from "./NativeDirectMessagesV2";

const nativeDmRequestsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_DM_REQUESTS_ENABLED==="true";
export const nativeDmMediaEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_ENABLED==="true";
export const nativeDmMediaVideoEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_VIDEO_ENABLED==="true";
export const nativeBasicDmEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED==="true";

const nativeDmV2Enabled=process.env.EXPO_PUBLIC_HOOPCHECK_DM_V2_ENABLED==="true";
export function NativeDirectMessages({peer}:{peer?:string}){
 return nativeBasicDmEnabled&&nativeDmRequestsEnabled&&nativeDmV2Enabled?<NativeDirectMessagesV2 peer={peer}/>:<LegacyNativeDirectMessages peer={peer}/>;
}
function LegacyNativeDirectMessages({peer}:{peer?:string}){
 const security=useMfaSession(),{account}=useNativeAccount(),{offline}=useNetwork();
 const theme=useEntryTheme(),active=useActiveScreen(),owner=security.owner;
 if(!owner)return <View style={{padding:20}}><Text style={{color:theme.foreground}}>Sign in to use Direct Messages.</Text></View>;
 return <DirectView key={owner} owner={owner} online={!offline&&security.phase==="ready"&&account?.user.id===owner} active={active} offline={offline} peer={peer}/>;
}
function DirectView({owner,online,active,offline,peer}:{owner:string;online:boolean;active:boolean;offline:boolean;peer?:string}){
 const theme=useEntryTheme(),router=useRouter();
 const legacy=useCallback((id:string)=>router.replace({pathname:"/messages",params:{thread:id}}),[router]);
 const nativeTextDrafts=useNativeThreadDraftAccess(owner);
 const dm=useDirectMessages({nativeTextDrafts,client:supabase,owner,online,active,requestsEnabled:nativeDmRequestsEnabled,makeId:randomUUID,legacy});
 // Only refresh the verified, visible owner; never use notification payload as message data.
 useEffect(()=>{
  if(!active||!online)return;
  return subscribeChatPushRefresh(recipient=>{if(recipient===owner)void dm.refreshActivity();});
 },[active,online,owner,dm.refreshActivity]);
 useForegroundHomeResetProtection(Boolean(dm.busy||dm.pending||dm.outboxEntries.length));
 const send=async (retry=false)=>{if(await dm.send(retry))offerChatPushAfterFirstValue(owner);};
 const [safety,setSafety]=useState<"report"|"block"|null>(null),[reason,setReason]=useState(""),[notice,setNotice]=useState("");
 const selectedFromProfile=useRef<string|null>(null);
 const {language}=useNativeLanguage();
 const [tab,setTab]=useState<"inbox"|"requests">("inbox");
 const selfPeer=dmIsSelf(owner,peer);
 const begin=dm.begin;
 useEffect(()=>{
  if(!active||!online||!dmId(peer)||selfPeer||selectedFromProfile.current===peer)return;
  selectedFromProfile.current=peer;
  void begin(peer);
 },[peer,online,active,selfPeer,begin]);
 useEffect(()=>{setSafety(null);setReason("");setNotice("");},[dm.selected]);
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
 const status=dmConversationStatus({self:!dm.thread&&selfPeer,online,offline,readOnly:dm.thread?.can_send===false,error:dm.error,notice,requestNotice:dm.requestNotice});
 function bubble(message:DirectMessage){const own=message.sender_id===owner;return <View key={message.id} style={{alignSelf:own?"flex-end":"flex-start",maxWidth:"90%",backgroundColor:own?theme.accentSurface:theme.surface,borderRadius:16,padding:12,gap:5}}>
  <Text style={line}>{dmLinkParts(message.body).map((part,i)=>part.url?<Text key={i} accessibilityRole="link" style={{color:theme.accentText,textDecorationLine:"underline"}} onPress={()=>{if(part.url)void guardNativeExternalAction(()=>Linking.openURL(part.url)).catch(()=>{});}}>{part.text}</Text>:<Text key={i}>{part.text}</Text>)}</Text>
  <Text style={{...muted,fontSize:11}}>{new Date(message.created_at).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"})}</Text>
 </View>;}
 const submitSafety=async()=>{
  if(!safety)return;
  const confirmed=await dm.safety(safety,reason);
  if(confirmed){setNotice(safety==="report"?"Report submitted.":"Member blocked.");setSafety(null);setReason("");}
 };
 return <SafeAreaView edges={["top","left","right","bottom"]} style={{flex:1,backgroundColor:theme.background}}>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
   <View style={{padding:14,gap:8,borderBottomWidth:1,borderColor:theme.border}}>
    <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
     <Pressable accessibilityRole="button" accessibilityLabel={dm.thread?"Back to Direct Messages":"Back to HoopChat"} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}} onPress={()=>dm.thread?dm.choose(""):router.replace("/messages")}><Ionicons name="chevron-back" size={23} color={theme.accentText}/></Pressable>
     <Text accessibilityRole="header" style={{...theme.type.section,...line,flex:1}} numberOfLines={2}>{online?dm.thread?.peer.display_name||"Direct Messages":"Direct Messages"}</Text>
     {dm.thread&&online?<Button secondary onPress={()=>setSafety("report")} accessibilityLabel="Report conversation">Report</Button>:null}
    </View>
    {!dm.thread&&nativeDmRequestsEnabled?<View accessibilityRole="tablist" style={{flexDirection:"row",gap:8}}>
     {(["inbox","requests"] as const).map(key=><Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:tab===key}} onPress={()=>setTab(key)}
      style={{minHeight:44,paddingHorizontal:12,justifyContent:"center",borderRadius:16,backgroundColor:tab===key?theme.accentSurface:theme.surface}}>
      <Text style={tab===key?{color:theme.accentText}:line}>{key==="inbox"?"Inbox":"Requests"}</Text>
     </Pressable>)}
    </View>:null}
    {status?<Text testID="hoopchat-direct-status" accessibilityLiveRegion="polite" style={dm.error&&online&&!selfPeer?{color:theme.error}:muted}>{status}</Text>:null}
    {dm.error&&online&&!selfPeer?<Button secondary onPress={()=>{if(!dm.selected&&dmId(peer)){void dm.begin(peer);}else void dm.refresh();}}>Retry</Button>:null}
   </View>
   <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:14,gap:10}}>
    {!dm.thread?<>{online?<>
     <Input value={dm.query} onChangeText={dm.search} maxLength={64} accessibilityLabel="Find a member" placeholder="Find a member"/>
     {dm.searching?<Text accessibilityLiveRegion="polite" style={muted}>Looking for members…</Text>:null}
     {dm.searchError?<Text accessibilityRole="alert" style={muted}>{dm.searchError}</Text>:null}
     {dm.peers.map(member=><Pressable key={member.id} accessibilityRole="button" accessibilityLabel={"Message "+member.display_name} disabled={dm.busy} onPress={()=>void dm.begin(member.id,member)} style={{minHeight:52,flexDirection:"row",alignItems:"center",gap:8,borderBottomColor:theme.border,borderBottomWidth:1}}><ProfileAvatar url={member.avatar_url} name={member.display_name} size={36}/><Text style={line}>{member.display_name}</Text></Pressable>)}
     {nativeDmRequestsEnabled&&dm.offer?<View style={{gap:8}}><Text style={line}>Send a message request to {dm.offer.display_name}?</Text>
       <Button disabled={dm.busy} onPress={dm.sendRequest}>Send request</Button><Button secondary onPress={dm.cancelRequest}>Cancel</Button></View>:null}
     {nativeDmRequestsEnabled&&tab==="requests"?<View style={{gap:8}}>
      {nativeFollowPrivacyEnabled?<Text style={{color:theme.muted}}>{followPrivacyText(language,"dmIndependent")}</Text>:null}
      {dm.requestError?<View style={{gap:5}}><Text accessibilityRole="alert" style={{color:theme.error}}>{dm.requestError}</Text><Button secondary onPress={()=>void dm.reloadRequests()}>Retry requests</Button></View>:null}
      {dm.requests.map(request=><View key={request.id} style={{padding:12,gap:8,backgroundColor:theme.surface,borderRadius:12}}>
       <Text style={{...line,fontWeight:"700"}}>{request.displayName}</Text>
       {request.direction==="sent"?<Text style={muted}>Awaiting response</Text>:<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        <Button disabled={dm.busy} onPress={()=>void dm.respond(request,"accept")}>Accept</Button>
        <Button secondary disabled={dm.busy} onPress={()=>void dm.respond(request,"decline")}>Decline</Button>
        <Button secondary disabled={dm.busy} onPress={()=>void dm.respond(request,"block")}>Block member</Button>
       </View>}
      </View>)}
     </View>:null}
     {tab==="inbox"?<>
      {dm.unread?<Text style={muted}>{dm.unread} unread</Text>:null}
     {dm.loading?<Text accessibilityLiveRegion="polite" style={muted}>Loading inbox…</Text>:!dm.threads.length?<Text style={muted}>No direct messages yet. Find a member to start a conversation.</Text>:null}
     {dm.threads.map(row=><Pressable key={row.id} accessibilityRole="button" accessibilityLabel={row.peer.display_name+(row.unread_count?", "+row.unread_count+" unread":"")} onPress={()=>dm.choose(row.id)} style={{flexDirection:"row",alignItems:"center",gap:10,minHeight:62,borderBottomColor:theme.border,borderBottomWidth:1,paddingBottom:8}}>
      <ProfileAvatar name={row.peer.display_name} url={row.peer.avatar_url} size={42}/><View style={{flex:1,minWidth:0,gap:3}}><Text style={{...line,fontWeight:row.unread_count?"800":"600"}} numberOfLines={1}>{row.peer.display_name}</Text><Text numberOfLines={1} style={muted}>{row.last_message_preview||"No messages yet"}</Text></View>
      {row.unread_count?<Text style={{color:theme.accentText,fontWeight:"800"}}>{row.unread_count}</Text>:null}
     </Pressable>)}
     {dm.olderInbox?<Button secondary disabled={dm.loading} onPress={dm.loadNewerInbox}>Newer conversations</Button>:null}
     {dm.moreInbox?<Button secondary disabled={dm.loading} onPress={()=>void dm.loadOlderInbox()}>Older conversations</Button>:null}
     {active?<NativeSentArchive key={owner} owner={owner}/>:null}
     </>:null}
    </>:null}</>:<>
     {online&&dm.hasEarlier?<Button secondary disabled={dm.older} onPress={()=>void dm.loadEarlier()}>Load earlier messages</Button>:null}
     {dm.rows.map(bubble)}
     {!dm.rows.length&&online&&!status?<Text style={muted}>Start the conversation.</Text>:null}
     {online&&dm.pending&&!dm.rows.some(row=>row.id===dm.pending?.id)?<View style={{alignSelf:"flex-end",backgroundColor:theme.surface,borderRadius:16,padding:12,maxWidth:"90%"}}><Text style={line}>{dm.pending.body}</Text><Text style={muted}>{dm.pending.status==="sending"?"Sending…":"Not confirmed"}</Text></View>:null}
    </>}
   </ScrollView>
   {dm.thread?<View style={{padding:14,gap:8,borderTopWidth:1,borderColor:theme.border}}>
    {!dm.thread.can_send?null:dm.pending?.status==="failed"?<Button disabled={!online||dm.busy} onPress={()=>void send(true)}>Retry message</Button>:<>
     <TextInput accessibilityLabel="Write a direct message" placeholder="Write a message…" placeholderTextColor={theme.muted} style={{...line,backgroundColor:theme.surface,borderRadius:16,minHeight:48,padding:12}} multiline maxLength={2000} value={dm.draft} onChangeText={dm.edit} editable={!dm.busy}/>
     <Button disabled={!online||dm.busy||!dm.draft.trim()} onPress={()=>void send()}>Send</Button>
    </>}
    {online?<Button secondary disabled={dm.busy} onPress={()=>setSafety("block")}>Block member</Button>:null}
   </View>:null}
  </KeyboardAvoidingView>
  <Sheet open={Boolean(safety)&&online} onClose={()=>setSafety(null)} title={safety==="block"?"Block this member?":"Report conversation"}>
   <View style={{padding:14,gap:12}}>{safety==="report"?<>
     <Text style={muted}>Your reason is sent to HoopCheck’s report queue. Your message history is not attached.</Text><Input accessibilityLabel="Reason for report" value={reason} onChangeText={setReason} maxLength={450} multiline/>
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
