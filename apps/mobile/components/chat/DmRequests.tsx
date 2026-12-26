import {nativeFollowPrivacyEnabled} from "../../src/native/followPrivacyClient";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {followPrivacyText} from "../../../../lib/mobile-copy/follow-privacy-copy";
import {ScrollView,View} from "react-native";
import type {DirectDmRequest} from "../../../../lib/hoopchat/dm1-contract";
import type {EntryTheme} from "../../src/theme";
import {Button} from "../../src/primitives";
import {AppText as Text} from "../AppText";
import {ProfileAvatar} from "../ProfileAvatar";
import {PeerBadges,roleLabel} from "./DmInbox";

export function DmRequests({requests,theme,busy,onAccept,onDecline,onBlock}:{
 requests:DirectDmRequest[];theme:EntryTheme;busy:boolean;
 onAccept:(item:DirectDmRequest)=>void;onDecline:(item:DirectDmRequest)=>void;onBlock:(item:DirectDmRequest)=>void;
}){
 const {language}=useNativeLanguage();
 const line={color:theme.foreground},muted={color:theme.muted};
 return <ScrollView contentContainerStyle={{padding:14,gap:12}}>
  {nativeFollowPrivacyEnabled?<Text style={muted}>{followPrivacyText(language,"dmIndependent")}</Text>:null}
  {!requests.length?<Text style={muted}>No message requests right now.</Text>:null}
  {requests.map(item=><View key={item.id} style={{padding:12,gap:8,backgroundColor:theme.surface,borderRadius:12}}>
   <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
    <ProfileAvatar name={item.peer.display_name} url={item.peer.avatar_url} size={42}/>
    <View style={{flex:1,minWidth:0,gap:2}}>
     <View style={{flexDirection:"row",alignItems:"center",gap:5}}>
      <Text style={{...line,fontWeight:"700"}} numberOfLines={1}>{item.peer.display_name}</Text>
      <PeerBadges peer={item.peer} theme={theme}/>
     </View>
     <Text style={muted} numberOfLines={1}>{roleLabel(item.peer)}{item.peer.team_label?" · "+item.peer.team_label:""}</Text>
    </View>
   </View>
   {item.preview?<Text style={line}>{item.preview}</Text>:null}
   <Text style={muted}>{item.message_count} message{item.message_count===1?"":"s"} · {new Date(item.last_message_at).toLocaleDateString(undefined,{month:"short",day:"numeric"})}</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
    <Button disabled={busy} onPress={()=>onAccept(item)}>Accept</Button>
    <Button secondary disabled={busy} onPress={()=>onDecline(item)}>Decline</Button>
    <Button secondary disabled={busy} onPress={()=>onBlock(item)}>Block</Button>
   </View>
  </View>)}
 </ScrollView>;
}
