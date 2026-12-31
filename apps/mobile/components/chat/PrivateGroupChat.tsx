import { ChatMessageEnter, useConfirmedMessageMotion } from "./ChatMotion";
import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import {useNativeDraft} from "../../src/native/drafts";
import {Sheet} from "../Sheet";
import {ConversationList,type ConversationListHandle} from "./ConversationList";
import type {GroupMessage} from "../../../../lib/hoopgroups/private-chat";
import {communityDialogText} from "../../../../lib/mobile-copy/community-dialog-copy";
import { privateGroupNoticeCopy } from "../../../../lib/mobile-copy/private-group-notification-copy";
import { publishAlertsBadge } from "../../src/native/NativeAlertsBadge";
import { privateNativeGroupNotificationsEnabled } from "../../src/native/privateGroupNotificationFlags";
import {privateGroupMediaText} from "../../../../lib/mobile-copy/private-group-media-copy";
import {reportText} from "../../../../lib/mobile-copy/feed-report-copy";
import {chatSafetyText} from "../../../../lib/mobile-copy/chat-safety-copy";
import {PrivateGroupMediaPanel} from "./PrivateGroupMediaPanel";
import * as React from "react";
import { privateGroupCopy } from "../../../../lib/mobile-copy/private-group-copy";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { formatNativeDate,formatNativeNumber } from "../../src/native/languageFormat";
import { useIsFocused } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { useEffect,useRef,useState } from "react";
import { AppState, Platform, Text, View } from "react-native";
import { privateGroupReactionKeys,reportPrivateGroupMessage } from "../../../../lib/hoopgroups/private-chat";
import { usePrivateGroupChat } from "../../../../lib/hoopgroups/use-private-chat";
import { supabase } from "../../src/lib/supabase";
import { useNetwork } from "../../src/native/network";
import { Button, Input } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { BrandHeading } from "../BrandHeading";
export const privateNativeGroupsEnabled=process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_ENABLED==="true";
const enhanced=privateNativeGroupsEnabled&&process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_ENHANCED_ENABLED==="true";
const realtimeEnabled=enhanced&&process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_REALTIME_ENABLED==="true";
const groupMedia=enhanced&&process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUP_MEDIA_ENABLED==="true"&&Boolean(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim());
const groupReporting=enhanced&&process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUP_REPORTING_ENABLED==="true";
type Contact={id:string;name:string};
type Manage="remove"|"admin"|"member"|"leave";

const emptyGroupMessages: GroupMessage[] = [];

export function PrivateGroupChat({owner,contacts,noticeEvent,onClose}:{owner:string;contacts:Contact[];noticeEvent?:string|null;onClose?:()=>void}){
 return privateNativeGroupsEnabled&&owner?<PrivateGroupPanel key={owner} owner={owner} contacts={contacts} noticeEvent={noticeEvent} onClose={onClose}/>:null;
}
function PrivateGroupPanel({owner,contacts,noticeEvent,onClose}:{owner:string;contacts:Contact[];noticeEvent?:string|null;onClose?:()=>void}){
 const theme=useEntryTheme();
 const {language}=useNativeLanguage();
 const alertCopy=privateGroupNoticeCopy(language);
 const words=privateGroupCopy(language),direction=nativeDirection(language);
 const formatNumber=(value:number)=>formatNativeNumber(language,value);
 const formatDate=(value:string)=>formatNativeDate(language,value,{dateStyle:"medium",timeStyle:"short"});
 const focused=useIsFocused();
 const {offline}=useNetwork();
 const [foreground,setForeground]=useState(AppState.currentState==="active"||AppState.currentState===null);
 useEffect(()=>{const sub=AppState.addEventListener("change",state=>setForeground(state==="active"));return ()=>sub.remove();},[]);
 const chat=usePrivateGroupChat(React,supabase,owner,focused&&foreground&&!offline,randomUUID,enhanced,realtimeEnabled,{enabled:privateNativeGroupNotificationsEnabled,event:noticeEvent,onChanged:()=>publishAlertsBadge(owner)});
 const [reportMessage,setReportMessage]=useState<string|null>(null);
 const [mediaMessage,setMediaMessage]=useState<string|null>(null);
 const [name,setName]=useState("");
 const [body,setBody]=useNativeDraft("private:group:"+(chat.selected??""),chat.selected?owner:undefined);
 useForegroundHomeResetProtection(Boolean(chat.busy||name.trim()));
 const [manage,setManage]=useState<{target:string;label:string;action:Manage}|null>(null);
 const [showParticipants,setShowParticipants]=useState(false);
 const [inviteQuery,setInviteQuery]=useState("");
 const group=chat.inbox?.groups.find(item=>item.id===chat.selected);
 const thread=chat.thread;
 const freshGroupMessages=useConfirmedMessageMotion(JSON.stringify([owner,chat.selected]),thread?.messages??emptyGroupMessages,focused&&foreground&&!offline&&Boolean(group));
 const colors={color:theme.foreground};
 const box={borderWidth:1,borderColor:theme.border,borderRadius:14,padding:12,gap:8,backgroundColor:theme.surface};
 function change(id:string|null){setMediaMessage(null);setReportMessage(null);setManage(null);setShowParticipants(false);setInviteQuery("");chat.changeSelection(id);}
 const invitees=contacts.filter(item=>!thread?.members.some(member=>member.user_id===item.id)&&item.name.toLocaleLowerCase().includes(inviteQuery.trim().toLocaleLowerCase()));
 const list=useRef<ConversationListHandle>(null);
 const lastScrollGroup=useRef<string|null>(null);
 const nearLiveEnd=useRef(true);
 useEffect(()=>{nearLiveEnd.current=true;},[chat.selected]);
 function renderMessage(post:GroupMessage,measuring:boolean){
  if(!group||!thread)return null;
  return <ChatMessageEnter key={post.id} fresh={!measuring&&freshGroupMessages.has(post.id)} incoming={post.sender_id!==owner} active={focused&&foreground&&!offline}>
    <View style={{...box,borderRadius:20,alignSelf:post.sender_id===owner?"flex-end":"flex-start",width:"93%",
      ...(post.sender_id===owner?{borderEndEndRadius:7}:{borderEndStartRadius:7}),
      backgroundColor:post.sender_id===owner?theme.accentSurface:theme.elevatedSurface}}>
      <Text style={{color:theme.muted}}>{post.sender_id===owner?"You":thread.members.find(member=>member.user_id===post.sender_id)?.display_name||"HoopCheck member"} · {formatDate(post.created_at)}</Text>
      {enhanced&&post.reply_to_id?<Text numberOfLines={2} style={{color:theme.muted,borderStartWidth:2,borderStartColor:theme.accent,paddingStart:8}}>{post.reply_preview?.body??words.originalUnavailable}</Text>:null}
      <Text style={colors}>{post.body}</Text>
      {enhanced?<><Button secondary disabled={chat.busy} onPress={()=>chat.chooseReply(post)}>{words.reply}</Button>
       <View accessibilityLabel={words.reactions} style={{flexDirection:"row",gap:4,flexWrap:"wrap"}}>
        {privateGroupReactionKeys.map(emoji=>{const reaction=post.reactions?.find(item=>item.emoji===emoji);return <Button secondary disabled={chat.busy} key={emoji} accessibilityLabel={`${reaction?.reacted?"Remove":"Add"} ${emoji} reaction${reaction?`, ${reaction.count}`:""}`} accessibilityState={{selected:reaction?.reacted??false}} onPress={()=>void chat.reactTo(post,emoji)}>{emoji}{reaction?` ${reaction.count}`:""}</Button>;})}
       </View></>:null}
      {groupMedia?<><Button secondary accessibilityState={{expanded:mediaMessage===post.id}} onPress={()=>setMediaMessage(current=>current===post.id?null:post.id)}>{privateGroupMediaText(language,"attachments")}</Button>
       {Platform.OS==="web"&&!measuring&&focused&&foreground&&!offline&&mediaMessage===post.id?<PrivateGroupMediaPanel key={owner+":"+group.id+":"+post.id} owner={owner} group={group.id} message={post.id} mine={post.sender_id===owner}/>:null}</>:null}
       {groupReporting&&post.sender_id!==owner?<><Button secondary accessibilityState={{expanded:reportMessage===post.id}} onPress={()=>setReportMessage(current=>current===post.id?null:post.id)}>{chatSafetyText(language,"report")}</Button>
       {Platform.OS==="web"&&!measuring&&focused&&foreground&&!offline&&reportMessage===post.id?<PrivateGroupReportPanel key={owner+":"+group.id+":"+post.id} owner={owner} group={group.id} message={post.id} language={language}/>:null}</>:null}
    </View></ChatMessageEnter>;
 }
 const activeMedia=groupMedia&&focused&&foreground&&!offline?thread?.messages.find(post=>post.id===mediaMessage):undefined;
 const activeReport=groupReporting&&focused&&foreground&&!offline?thread?.messages.find(post=>post.id===reportMessage&&post.sender_id!==owner):undefined;
 return <View style={{flex:1,minHeight:0}}><ConversationList key={(chat.selected??"private-group-directory")+":"+Boolean(thread)} listRef={list} rows={thread?.messages??[]} rowKey={row=>row.id} renderRow={renderMessage}
   testID="hoopchat-private-group-list" style={{flex:1,minHeight:0}} keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} contentStyle={{direction,padding:16,paddingBottom:16}}
   startAtLatest={Boolean(thread?.messages.length)} followLatest={!chat.loading} spacing={10}
   onScroll={({nativeEvent})=>{nearLiveEnd.current=nativeEvent.contentSize.height-nativeEvent.layoutMeasurement.height-nativeEvent.contentOffset.y<72;}}
   onWebContentChange={()=>{if(chat.selected&&thread?.messages.length&&(!lastScrollGroup.current||lastScrollGroup.current!==chat.selected||nearLiveEnd.current&&!chat.loading)){lastScrollGroup.current=chat.selected;list.current?.scrollToEnd(false);}}}
   header={<View style={{gap:12,direction}}>{onClose?<Button secondary onPress={onClose}>Back to HoopChat</Button>:null}
  <BrandHeading accessibilityRole="header">{words.title}</BrandHeading>
  <Text style={{color:theme.muted}}>{words.description}</Text>
  {offline?<Text accessibilityRole="alert" style={colors}>{words.offline}</Text>:null}
  {chat.noticeTargetError?<View style={{gap:6}}><Text accessibilityRole="alert" style={colors}>{alertCopy.targetUnavailable}</Text><Button secondary onPress={chat.retryNotice}>{alertCopy.retry}</Button></View>:null}
  {chat.error?<Text accessibilityRole="alert" style={{color:theme.accentText}}>{chat.error}</Text>:null}
  {chat.notice?<Text accessibilityLiveRegion="polite" style={colors}>{chat.notice}</Text>:null}
  {chat.loading?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{words.checking}</Text>:null}
  {!offline?<Button secondary disabled={chat.busy||chat.loading} onPress={()=>void chat.refresh()}>{words.refresh}</Button>:null}
  {!group&&chat.inbox?<View style={{gap:8}}>
   <View style={box}><Input accessibilityLabel={words.name} placeholder={words.name} value={name} maxLength={80} onChangeText={setName}/>
   <Button disabled={chat.busy||name.trim().length<3} onPress={()=>void chat.create(name).then(ok=>{if(ok)setName("");})}>{words.create}</Button></View>
   {chat.inbox.invitations.map(invite=><View key={invite.group_id} style={box}><Text style={colors}>{words.requests}: {invite.name}</Text>
     <Button disabled={chat.busy} onPress={()=>void chat.action({kind:"respond",groupId:invite.group_id,accept:true})}>{words.accept} {invite.name}</Button>
     <Button secondary disabled={chat.busy} onPress={()=>void chat.action({kind:"respond",groupId:invite.group_id,accept:false})}>{words.decline} {invite.name}</Button>
   </View>)}
   {chat.inbox.groups.map(item=><Button secondary key={item.id} disabled={chat.busy} onPress={()=>change(item.id)}>{item.name}{item.unread_count>0?` · ${formatNumber(item.unread_count)} ${words.unread}`:""}</Button>)}
   {!chat.inbox.groups.length&&!chat.inbox.invitations.length?<Text style={{color:theme.muted}}>{words.empty}</Text>:null}
  </View>:null}
  {group?<View style={{gap:10}}>
   <Button secondary disabled={chat.busy} onPress={()=>change(null)}>{words.back}</Button>
   <BrandHeading accessibilityRole="header">{group.name}</BrandHeading>
   {chat.groupNotification?.unavailable?<View style={{gap:6}}><Text accessibilityRole="alert" style={colors}>{alertCopy.unavailable}</Text><Button secondary onPress={chat.retryGroupNotification}>{alertCopy.retry}</Button></View>:null}
   {chat.groupNotification&&typeof chat.groupNotification.muted==="boolean"?<Button secondary disabled={chat.notificationPending||chat.busy} accessibilityState={{selected:chat.groupNotification.muted}} onPress={()=>void chat.toggleGroupNotification()}>{chat.groupNotification.muted?alertCopy.unmute:alertCopy.mute}</Button>:null}
   {thread?<><Button secondary disabled={chat.busy} onPress={()=>setShowParticipants(value=>!value)}>{showParticipants?"Hide participants":words.participants}</Button>
   {showParticipants?<View style={box}>
     {thread.members.map(member=><View key={member.user_id} style={{gap:6}}>
       <Text style={colors}>{member.user_id===owner?"You":member.display_name||"HoopCheck member"} · {member.role}</Text>
       {member.user_id!==owner&&(group.role==="owner"&&member.role!=="owner"||group.role==="admin"&&member.role==="member")?<Button secondary disabled={chat.busy} onPress={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:"remove"})}>{words.remove}</Button>:null}
       {member.user_id!==owner&&group.role==="owner"&&member.role!=="owner"?<Button secondary disabled={chat.busy} onPress={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:member.role==="admin"?"member":"admin"})}>{communityDialogText(language,member.role==="admin"?"removeAdmin":"makeAdmin")}</Button>:null}
     </View>)}
     {group.role!=="member"&&thread.members.length<30?<><Input accessibilityLabel={words.contacts} placeholder={words.contacts} value={inviteQuery} onChangeText={setInviteQuery} maxLength={80}/>
     {invitees.slice(0,15).map(contact=><Button secondary disabled={chat.busy} key={contact.id} onPress={()=>void chat.action({kind:"invite",groupId:group.id,target:contact.id})}>{words.invite} {contact.name}</Button>)}
     {!invitees.length?<Text style={{color:theme.muted}}>{words.noContacts}</Text>:null}</>:null}
     {group.role!=="owner"?<Button secondary disabled={chat.busy} onPress={()=>setManage({target:owner,label:group.name,action:"leave"})}>{words.leave}</Button>:null}
     {manage?<View style={{gap:6}}><Text style={colors}>{communityDialogText(language,manage.action==="leave"?"privateLeave":"privateChange",manage.label)}</Text>
      <Button disabled={chat.busy} onPress={()=>void chat.action({kind:"manage",groupId:group.id,target:manage.target,action:manage.action}).then(ok=>{if(ok)setManage(null);})}>{communityDialogText(language,"confirm")}</Button><Button secondary disabled={chat.busy} onPress={()=>setManage(null)}>{words.cancel}</Button></View>:null}
   </View>:null}
   {thread.hasMore?<Button secondary disabled={chat.busy||chat.loading} onPress={()=>void chat.refresh(group.id,thread.messages[0]?.id)}>{words.earlier}</Button>:null}
   {!thread.messages.length?<Text style={{color:theme.muted}}>{words.noMessages}</Text>:null}
   </>:null}</View>:null}</View>} footer={group&&thread&&group.unread_count>0&&thread.messages.length>0?<Button secondary disabled={chat.busy} onPress={()=>void chat.readLoaded(thread.messages)}>{words.mark}</Button>:null}/>
 {group&&thread?<View testID="private-group-pinned-composer" style={{gap:6,direction,paddingHorizontal:12,paddingVertical:8,backgroundColor:theme.background,borderTopWidth:1,borderTopColor:theme.border}}>
    {enhanced&&chat.reply?<View style={box}><Text style={{color:theme.muted}}>{words.replying}</Text><Text numberOfLines={2} style={colors}>{chat.reply.body}</Text>
      <Button secondary disabled={chat.busy} onPress={()=>chat.chooseReply(null)}>{words.cancel}</Button></View>:null}
    {enhanced&&chat.typing.length>0?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{words.typing}</Text>:null}
    <Input accessibilityLabel={words.message} placeholder={words.placeholder} multiline style={{minHeight:48,maxHeight:104,textAlignVertical:"top",paddingVertical:9}} editable={!chat.busy} maxLength={1200} value={body} onChangeText={value=>{setBody(value);chat.draftChanged(value);}}/>
    <Button disabled={chat.busy||!body.trim()} onPress={()=>void chat.send(body).then(ok=>{if(ok)setBody(current=>current===body?"":current);})}>{words.send}</Button>
</View>:null}
 {Platform.OS!=="web"&&group?<><Sheet open={Boolean(activeMedia)} onClose={()=>setMediaMessage(null)} title={privateGroupMediaText(language,"attachments")}>
   {activeMedia?<PrivateGroupMediaPanel key={owner+":"+group.id+":"+activeMedia.id} owner={owner} group={group.id} message={activeMedia.id} mine={activeMedia.sender_id===owner}/>:null}
 </Sheet><Sheet open={Boolean(activeReport)} onClose={()=>setReportMessage(null)} title={chatSafetyText(language,"report")}>
   {activeReport?<PrivateGroupReportPanel key={owner+":"+group.id+":"+activeReport.id} owner={owner} group={group.id} message={activeReport.id} language={language}/>:null}
 </Sheet></>:null}
 </View>;

}


function PrivateGroupReportPanel({owner,group,message,language}:{owner:string;group:string;message:string;language:string}){
 const theme=useEntryTheme();
 const [reason,setReason]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(false),[locked,setLocked]=useState(false);
 const idRef=useRef<string|null>(null),requestRef=useRef<AbortController|null>(null);
 useEffect(()=>()=>requestRef.current?.abort(),[]);
 async function send(){
  if(requestRef.current||submitted||reason.trim().length<10)return;
  const c=new AbortController();requestRef.current=c;setBusy(true);setLocked(true);
  idRef.current??=randomUUID();
  const timeout=setTimeout(()=>c.abort(),15000);
  try{await reportPrivateGroupMessage(supabase,owner,group,message,idRef.current,reason,c.signal);
   if(!c.signal.aborted){setSubmitted(true);setReason("");setNotice(reportText(language,"success"));}}
  catch{setNotice(reportText(language,"failure"));}
  finally{clearTimeout(timeout);requestRef.current=null;setBusy(false);}
 }
 return <View style={{gap:8}}><Text style={{color:theme.muted}}>{chatSafetyText(language,"reportPrompt")}</Text>
   {!submitted?<><Input accessibilityLabel={reportText(language,"reason")} multiline maxLength={500} value={reason} editable={!busy&&!locked} onChangeText={setReason}/>
    <Button secondary disabled={busy||reason.trim().length<10} onPress={()=>void send()}>{reportText(language,"submit")}</Button></>:null}
   {notice?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{notice}</Text>:null}
 </View>;
}
