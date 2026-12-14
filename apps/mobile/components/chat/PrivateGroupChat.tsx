import * as React from "react";
import { privateGroupCopy } from "../../../../lib/mobile-copy/private-group-copy";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { formatNativeDate,formatNativeNumber } from "../../src/native/languageFormat";
import { useIsFocused } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { useEffect,useState } from "react";
import { AppState, Text, View } from "react-native";
import { usePrivateGroupChat } from "../../../../lib/hoopgroups/use-private-chat";
import { supabase } from "../../src/lib/supabase";
import { useNetwork } from "../../src/native/network";
import { Button, Input } from "../../src/primitives";
import { useEntryTheme } from "../../src/theme";
import { BrandHeading } from "../BrandHeading";
export const privateNativeGroupsEnabled=process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_ENABLED==="true";
type Contact={id:string;name:string};
type Manage="remove"|"admin"|"member"|"leave";

export function PrivateGroupChat({owner,contacts}:{owner:string;contacts:Contact[]}){
 return privateNativeGroupsEnabled&&owner?<PrivateGroupPanel key={owner} owner={owner} contacts={contacts}/>:null;
}
function PrivateGroupPanel({owner,contacts}:{owner:string;contacts:Contact[]}){
 const theme=useEntryTheme();
 const {language}=useNativeLanguage();
 const words=privateGroupCopy(language),direction=nativeDirection(language);
 const formatNumber=(value:number)=>formatNativeNumber(language,value);
 const formatDate=(value:string)=>formatNativeDate(language,value,{dateStyle:"medium",timeStyle:"short"});
 const focused=useIsFocused();
 const {offline}=useNetwork();
 const [foreground,setForeground]=useState(AppState.currentState==="active"||AppState.currentState===null);
 useEffect(()=>{const sub=AppState.addEventListener("change",state=>setForeground(state==="active"));return ()=>sub.remove();},[]);
 const chat=usePrivateGroupChat(React,supabase,owner,focused&&foreground&&!offline,randomUUID);
 const [name,setName]=useState("");
 const [draft,setDraft]=useState<{id:string;body:string}|null>(null);
 const [manage,setManage]=useState<{target:string;label:string;action:Manage}|null>(null);
 const [showParticipants,setShowParticipants]=useState(false);
 const [inviteQuery,setInviteQuery]=useState("");
 const group=chat.inbox?.groups.find(item=>item.id===chat.selected);
 const thread=chat.thread;
 const body=draft?.id===chat.selected?draft?.body??"":"";
 const colors={color:theme.foreground};
 const box={borderWidth:1,borderColor:theme.border,borderRadius:14,padding:12,gap:8,backgroundColor:theme.surface};
 function change(id:string|null){setManage(null);setShowParticipants(false);setInviteQuery("");chat.changeSelection(id);}
 const invitees=contacts.filter(item=>!thread?.members.some(member=>member.user_id===item.id)&&item.name.toLocaleLowerCase().includes(inviteQuery.trim().toLocaleLowerCase()));
 return <View style={{gap:12,direction}}>
  <BrandHeading accessibilityRole="header">{words.title}</BrandHeading>
  <Text style={{color:theme.muted}}>{words.description}</Text>
  {offline?<Text accessibilityRole="alert" style={colors}>{words.offline}</Text>:null}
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
   {thread?<><Button secondary disabled={chat.busy} onPress={()=>setShowParticipants(value=>!value)}>{showParticipants?"Hide participants":words.participants}</Button>
   {showParticipants?<View style={box}>
     {thread.members.map(member=><View key={member.user_id} style={{gap:6}}>
       <Text style={colors}>{member.user_id===owner?"You":member.display_name||"HoopCheck member"} · {member.role}</Text>
       {member.user_id!==owner&&(group.role==="owner"&&member.role!=="owner"||group.role==="admin"&&member.role==="member")?<Button secondary disabled={chat.busy} onPress={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:"remove"})}>{words.remove}</Button>:null}
       {member.user_id!==owner&&group.role==="owner"&&member.role!=="owner"?<Button secondary disabled={chat.busy} onPress={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:member.role==="admin"?"member":"admin"})}>{member.role==="admin"?"Remove admin role":"Make admin"}</Button>:null}
     </View>)}
     {group.role!=="member"&&thread.members.length<30?<><Input accessibilityLabel={words.contacts} placeholder={words.contacts} value={inviteQuery} onChangeText={setInviteQuery} maxLength={80}/>
     {invitees.slice(0,15).map(contact=><Button secondary disabled={chat.busy} key={contact.id} onPress={()=>void chat.action({kind:"invite",groupId:group.id,target:contact.id})}>{words.invite} {contact.name}</Button>)}
     {!invitees.length?<Text style={{color:theme.muted}}>{words.noContacts}</Text>:null}</>:null}
     {group.role!=="owner"?<Button secondary disabled={chat.busy} onPress={()=>setManage({target:owner,label:group.name,action:"leave"})}>{words.leave}</Button>:null}
     {manage?<View style={{gap:6}}><Text style={colors}>{manage.action==="leave"?`Leave ${manage.label}?`:`Confirm role or access change for ${manage.label}?`}</Text>
      <Button disabled={chat.busy} onPress={()=>void chat.action({kind:"manage",groupId:group.id,target:manage.target,action:manage.action}).then(ok=>{if(ok)setManage(null);})}>Confirm</Button><Button secondary disabled={chat.busy} onPress={()=>setManage(null)}>{words.cancel}</Button></View>:null}
   </View>:null}
   {thread.hasMore?<Button secondary disabled={chat.busy||chat.loading} onPress={()=>void chat.refresh(group.id,thread.messages[0]?.id)}>{words.earlier}</Button>:null}
   {!thread.messages.length?<Text style={{color:theme.muted}}>{words.noMessages}</Text>:null}
   {thread.messages.map(post=><View key={post.id} style={{...box,alignSelf:post.sender_id===owner?"flex-end":"flex-start",width:"93%",backgroundColor:post.sender_id===owner?theme.accentSurface:theme.surface}}>
      <Text style={{color:theme.muted}}>{post.sender_id===owner?"You":thread.members.find(member=>member.user_id===post.sender_id)?.display_name||"HoopCheck member"} · {formatDate(post.created_at)}</Text>
      <Text style={colors}>{post.body}</Text>
    </View>)}
    {group.unread_count>0&&thread.messages.length>0?<Button secondary disabled={chat.busy} onPress={()=>void chat.readLoaded(thread.messages)}>{words.mark}</Button>:null}
    <Input accessibilityLabel={words.message} placeholder={words.placeholder} multiline editable={!chat.busy} maxLength={1200} value={body} onChangeText={value=>setDraft({id:group.id,body:value})}/>
    <Button disabled={chat.busy||!body.trim()} onPress={()=>void chat.send(body).then(ok=>{if(ok)setDraft(current=>current?.id===group.id&&current.body===body?null:current);})}>{words.send}</Button>
   </>:null}
  </View>:null}
 </View>;
}
