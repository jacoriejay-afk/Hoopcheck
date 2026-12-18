import {DestructiveActionSheet} from "./DestructiveActionSheet";
import {searchSurfaceText} from "../../../lib/mobile-copy/search-surface-copy";
import {communityDialogText,type CommunityDialogKey} from "../../../lib/mobile-copy/community-dialog-copy";
import {nativeDirection} from "../src/native/languageCopy";
import {nativeFeatureText} from "../src/native/featureCopy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {formatNativeDate,formatNativeNumber} from "../src/native/languageFormat";
import {groupAccessText,type GroupAccessLabel} from "../../../lib/mobile-copy/group-access-copy";
import {useEffect,useRef,useState} from "react";
import {Text,TextInput,View} from "react-native";
import {randomUUID} from "expo-crypto";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useGroupAccess} from "../src/native/useGroupAccess";
import type {GroupAccessAction} from "../src/native/groupAccess";
export function GroupAccessPanel({uid,space,onChanged,invitationHint=null,channel=null,alertsEnabled=false}:{uid:string;space:string|null;onChanged:()=>void;invitationHint?:string|null;channel?:string|null;alertsEnabled?:boolean}){
 const {language}=useNativeLanguage();
 const gt=(label:GroupAccessLabel)=>groupAccessText(language,label);
 const ct=(key:CommunityDialogKey)=>communityDialogText(language,key);
 const dir=nativeDirection(language);
 const ft=(label:string)=>nativeFeatureText(language,label);
 const t=useEntryTheme(),{snapshot,busy,notice,run,rosterNext,rosterPage,pageRoster,alertPrefs,toggleAlert}=useGroupAccess(supabase,uid,space,onChanged,invitationHint,channel,alertsEnabled);
 const [expanded,setExpanded]=useState(false);
 const [name,setName]=useState(""),[description,setDescription]=useState(""),[member,setMember]=useState("");
 useEffect(()=>{if(alertsEnabled&&invitationHint)void run();},[invitationHint,alertsEnabled]);
 const accessScope=JSON.stringify([uid,space,channel]);
 const [pendingChange,setPendingChange]=useState<{scope:string;label:string;action:GroupAccessAction;actionLabel:string}|null>(null);
 const changeLock=useRef(false);
 const [rosterSearch,setRosterSearch]=useState("");
 const intent=useRef<{key:string;id:string}|null>(null);
 async function create(action:"create_private_group"|"create_private_channel"){
  const value=name.trim(),key=JSON.stringify([uid,space,action,value,description]);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:randomUUID()};
  if(await run({action,target:intent.current.id,name:value,description:action==="create_private_group"?description.trim():undefined})){intent.current=null;setName("");setDescription("");}
 }
 const selected=snapshot?.members.find(m=>m.user_id===member&&m.role!=="owner");
 const button=(label:GroupAccessLabel,action:GroupAccessAction)=><Button secondary disabled={busy} onPress={()=>void run(action)}>{gt(label)}</Button>;
 const confirm=(label:string,action:GroupAccessAction)=>setPendingChange({scope:accessScope,label,action,actionLabel:gt(action.action==="ban_member"?"Ban member":"Remove member")});
 async function applyChange(){
  const change=pendingChange;
  if(!change||change.scope!==accessScope||busy||changeLock.current||!snapshot?.is_owner||selected?.user_id!==change.action.target)return;
  changeLock.current=true;
  try{await run(change.action);}finally{changeLock.current=false;setPendingChange(value=>value===change?null:value);}
 }

 // Keep incoming invitations and group-detail management immediately accessible.
 // The directory otherwise starts with discovery rather than a private-group form.
 const directoryPanel=!space&&!invitationHint;
 if(directoryPanel&&!expanded)return <Button secondary onPress={()=>setExpanded(true)}>{gt("Community access & invitations")}</Button>;
 return <View style={{direction:dir,gap:8,paddingVertical:10,borderTopWidth:1,borderColor:t.border}}>
  {directoryPanel?<Button secondary onPress={()=>setExpanded(false)}>{ft("Close")}</Button>:null}
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>{gt("Community access & invitations")}</Text>
  <Text style={{color:t.muted}}>Private communities require an invitation. Private channels require individual access.</Text>
  <Button secondary disabled={busy} onPress={()=>void run()}>Refresh permissions and invitations</Button>
  <TextInput accessibilityLabel="New private community or channel name" placeholder="Private community or channel name" placeholderTextColor={t.muted} value={name} onChangeText={setName} maxLength={80} style={{textAlign:dir==="rtl"?"right":"left",color:t.foreground,backgroundColor:t.input,padding:10,minHeight:44}}/>
  <TextInput accessibilityLabel="Community description" placeholder="Community description" placeholderTextColor={t.muted} value={description} onChangeText={setDescription} maxLength={300} multiline style={{textAlign:dir==="rtl"?"right":"left",color:t.foreground,backgroundColor:t.input,padding:10,minHeight:44}}/>
  <Button secondary disabled={busy||name.trim().length<3} onPress={()=>void create("create_private_group")}>{gt("Create private community")}</Button>
  {snapshot?.is_owner&&space?<Button secondary disabled={busy||name.trim().length<2||name.trim().length>50} onPress={()=>void create("create_private_channel")}>{gt("Create private channel")}</Button>:null}
  {notice?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{notice}</Text>:null}
  {alertPrefs?<View style={{gap:6}}><Text style={{color:t.foreground,fontWeight:"800"}}>Discussion notifications</Text><Button secondary disabled={busy} onPress={()=>void toggleAlert("community")}>{alertPrefs.community?"Community alerts on":"Community alerts off"}</Button>{alertPrefs.channel!==null?<Button secondary disabled={busy} onPress={()=>void toggleAlert("channel")}>{alertPrefs.channel?"Channel alerts on":"Channel alerts off"}</Button>:null}<Text style={{color:t.muted}}>In-app alerts appear when you refresh Alerts. Community alerts include channels you can access.</Text></View>:null}
  {invitationHint&&snapshot&&!snapshot.invitations.some(i=>i.id===invitationHint)?<Text accessibilityRole="alert" style={{color:t.muted}}>This invitation is no longer available.</Text>:null}
  {snapshot?<><Text style={{color:t.foreground,fontWeight:"800"}}>{gt("Your invitations")}</Text>{snapshot.invitations.length?snapshot.invitations.map(i=><View key={i.id} style={{gap:4}}><Text style={{color:t.foreground}}>{i.group_name} · expires {formatNativeDate(language,i.expires_at)}</Text>{button("Accept",{action:"accept_invite",target:i.id})}{button("Decline",{action:"decline_invite",target:i.id})}</View>):<Text style={{color:t.muted}}>{gt("No pending invitations.")}</Text>}
  {snapshot.is_owner?<><Text style={{color:t.foreground,fontWeight:"800"}}>Invite accepted contacts</Text>{snapshot.contacts.map(c=><View key={c.id} style={{gap:4}}><Text style={{color:t.foreground}}>{c.name}</Text>{button("Invite",{action:"invite",target:c.id})}</View>)}{snapshot.pending_invites.map(i=><View key={i.id}><Text style={{color:t.muted}}>Pending · {formatNativeDate(language,i.expires_at)}</Text>{button("Revoke invite",{action:"revoke_invite",target:i.id})}</View>)}
  <Text style={{color:t.foreground,fontWeight:"800"}}>{gt("Manage members")}</Text><TextInput accessibilityLabel="Search all members" placeholder="Search all members" placeholderTextColor={t.muted} value={rosterSearch} onChangeText={setRosterSearch} maxLength={80} style={{textAlign:dir==="rtl"?"right":"left",color:t.foreground,backgroundColor:t.input,padding:10,minHeight:44}}/><Button secondary disabled={busy} onPress={()=>{setMember("");void pageRoster("search",rosterSearch);}}>{gt("Search roster")}</Button><Text style={{color:t.muted}}>{searchSurfaceText(language,"page",formatNativeNumber(language,rosterPage))}</Text><Button secondary disabled={busy||rosterPage<=1} onPress={()=>{setMember("");void pageRoster("previous");}}>{gt("Previous members")}</Button><Button secondary disabled={busy||!rosterNext} onPress={()=>{setMember("");void pageRoster("next");}}>{gt("Next members")}</Button>{snapshot.members.filter(m=>m.role!=="owner").map(m=><Button secondary key={m.user_id} disabled={busy} onPress={()=>setMember(m.user_id)}>{m.name} · {m.role} · {m.user_id.slice(0,6)}</Button>)}
  {selected?<View style={{gap:4}}><Text style={{color:t.foreground}}>{selected.name} · {selected.role}</Text>{button(selected.role==="moderator"?"Remove moderator":"Make moderator",{action:selected.role==="moderator"?"remove_moderator":"promote_moderator",target:selected.user_id})}
  <Button secondary disabled={busy} onPress={()=>confirm(ct("removeQuestion"),{action:"remove_member",target:selected.user_id})}>{gt("Remove member")}</Button>
  <Button secondary disabled={busy} onPress={()=>confirm(ct("banQuestion"),{action:"ban_member",target:selected.user_id})}>{gt("Ban member")}</Button>
  {snapshot.private_channels.map(c=><View key={c.id}><Text style={{color:t.foreground}}>{c.name}</Text>{button(selected.channels.includes(c.id)?"Revoke access":"Grant access",{action:selected.channels.includes(c.id)?"revoke_channel":"grant_channel",target:selected.user_id,channel:c.id})}</View>)}</View>:null}
  {snapshot.banned.map(m=><View key={m.user_id}><Text style={{color:t.muted}}>{m.name} · banned</Text>{button("Lift ban",{action:"unban",target:m.user_id})}</View>)}</>:null}
  {snapshot.can_moderate?<><Text style={{color:t.foreground,fontWeight:"800"}}>{gt("Pending moderation")}</Text>{snapshot.queue.length?snapshot.queue.map(p=><View key={p.id} style={{gap:4}}><Text style={{color:t.foreground}}>{p.body}</Text>{button("Approve",{action:"moderate",target:p.id,status:"approved"})}{button("Reject",{action:"moderate",target:p.id,status:"rejected"})}</View>):<Text style={{color:t.muted}}>{ct("nonePending")}</Text>}</>:null}
  </>:null}
  <DestructiveActionSheet open={!!pendingChange&&pendingChange.scope===accessScope&&snapshot?.is_owner===true}
   title={pendingChange?.label??""} body={ct("confirmMembership")} actionLabel={pendingChange?.actionLabel??ct("confirm")}
   cancelLabel={ft("Cancel")} busyLabel={ct("checking")} busy={busy} onCancel={()=>setPendingChange(null)} onConfirm={()=>void applyChange()}/>
 </View>;
}
