import {useRef} from "react";
import {Pressable,View} from "react-native";
import {FlashList} from "@shopify/flash-list";
import {ReanimatedSwipeable} from "react-native-gesture-handler";
import Animated,{useAnimatedStyle,useSharedValue,withSpring} from "react-native-reanimated";
import {Ionicons} from "@expo/vector-icons";
import type {DirectThread} from "../../../../lib/hoopchat/dm1-contract";
import {deliveryState,previewLabel} from "../../../../lib/hoopchat/dm-presentation";
import type {EntryTheme} from "../../src/theme";
import {AppText as Text} from "../AppText";
import {ProfileAvatar} from "../ProfileAvatar";

export const DM_SPRING={stiffness:300,damping:30,mass:1};

export function PeerBadges({peer,theme}:{peer:DirectThread["peer"];theme:EntryTheme}){
 return <View style={{flexDirection:"row",alignItems:"center",gap:4}}>
  {peer.verified?<Ionicons name="checkmark-circle" size={14} color={theme.accentText}/>:null}
  {peer.is_club?<View style={{backgroundColor:theme.surface,borderColor:theme.border,borderWidth:1,borderRadius:6,paddingHorizontal:5,paddingVertical:1}}><Text style={{color:theme.muted,fontSize:10,fontWeight:"700"}}>CLUB</Text></View>:null}
 </View>;
}
export function roleLabel(peer:DirectThread["peer"]):string{
 switch(peer.role_class){case "player":return "Player";case "fan":return "Fan";case "club":return "Club";case "agent_scout":return "Agent / Scout";default:return "Member";}
}

function SwipeActions({theme,onPin,onMute,onArchive,onHide,pinned,muted}:{theme:EntryTheme;onPin:()=>void;onMute:()=>void;onArchive:()=>void;onHide:()=>void;pinned:boolean;muted:boolean}){
 const scale=useSharedValue(1);
 const style=useAnimatedStyle(()=>({transform:[{scale:withSpring(scale.value,DM_SPRING)}]}));
 const action=(label:string,icon:React.ComponentProps<typeof Ionicons>["name"],fn:()=>void)=>(
  <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={()=>{scale.value=1.04;scale.value=1;fn();}} style={{width:64,alignItems:"center",justifyContent:"center",backgroundColor:theme.surface,borderLeftWidth:1,borderLeftColor:theme.border}}>
   <Animated.View style={style}><Ionicons name={icon} size={20} color={theme.foreground}/></Animated.View>
   <Text style={{color:theme.muted,fontSize:11}}>{label}</Text>
  </Pressable>);
 return <View style={{flexDirection:"row"}}>
  {action(pinned?"Unpin":"Pin","pin-outline",onPin)}
  {action(muted?"Unmute":"Mute",muted?"volume-high-outline":"volume-mute-outline",onMute)}
  {action("Archive","archive-outline",onArchive)}
  {action("Delete","trash-outline",onHide)}
 </View>;
}

export function DmInbox({threads,owner,theme,requestCount,onOpenThread,onOpenRequests,onThreadState,footer}:{
 threads:DirectThread[];owner:string;theme:EntryTheme;requestCount:number;
 onOpenThread:(id:string)=>void;onOpenRequests:()=>void;
 onThreadState:(id:string,patch:{pinned?:boolean;muted?:boolean;archived?:boolean;hidden?:boolean})=>void;footer?:React.ReactNode;
}){
 const openSwipe=useRef<string|null>(null);
 const line={color:theme.foreground},mutedStyle={color:theme.muted};
 const header=requestCount>0?(
  <Pressable accessibilityRole="button" accessibilityLabel={"Message requests, "+requestCount+" waiting"} onPress={onOpenRequests} style={{flexDirection:"row",alignItems:"center",gap:10,minHeight:56,borderBottomColor:theme.border,borderBottomWidth:1}}>
   <Ionicons name="mail-unread-outline" size={22} color={theme.accentText}/>
   <Text style={{...line,flex:1,fontWeight:"700"}}>Message requests</Text>
   <Text style={{color:theme.accentText,fontWeight:"800"}}>{requestCount}</Text>
   <Ionicons name="chevron-forward" size={18} color={theme.muted}/>
  </Pressable>):null;
 return <FlashList
  data={threads}
  keyExtractor={row=>row.id}
  ListHeaderComponent={header}
  ListFooterComponent={footer??undefined}
  ListEmptyComponent={<Text style={{...mutedStyle,padding:14}}>No direct messages yet. Find a member to start a conversation.</Text>}
  renderItem={({item:row})=>{
   const delivery=row.last_message_sender_id===owner?deliveryState(row.last_message_at?{id:row.id,conversation_id:row.id,sender_id:owner,body:"",created_at:row.last_message_at,reply_to_id:null,check_count:0,checked_by_me:false}:null,null,{confirmed:true,receiptsAllowed:false}):null;
   const ticks=delivery==="read"?"✓✓":delivery==="delivered"?"✓✓":delivery==="sent"?"✓":null;
   return <ReanimatedSwipeable
    friction={2} rightThreshold={40} overshootRight={false}
    onSwipeableOpen={direction=>{if(direction==="right"&&openSwipe.current===row.id)onThreadState(row.id,{archived:true});}}
    onSwipeableWillOpen={()=>{openSwipe.current=row.id;}}
    renderRightActions={()=><SwipeActions theme={theme} pinned={row.pinned} muted={row.muted}
     onPin={()=>onThreadState(row.id,{pinned:!row.pinned})} onMute={()=>onThreadState(row.id,{muted:!row.muted})}
     onArchive={()=>onThreadState(row.id,{archived:true})} onHide={()=>onThreadState(row.id,{hidden:true})}/>}>
    <Pressable accessibilityRole="button" accessibilityLabel={row.peer.display_name+(row.unread_count?", "+row.unread_count+" unread":"")} onPress={()=>onOpenThread(row.id)} style={{flexDirection:"row",alignItems:"center",gap:10,minHeight:62,borderBottomColor:theme.border,borderBottomWidth:1,paddingVertical:8,backgroundColor:theme.background}}>
     <ProfileAvatar name={row.peer.display_name} url={row.peer.avatar_url} size={42}/>
     <View style={{flex:1,minWidth:0,gap:3}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:5}}>
       <Text style={{...line,fontWeight:row.unread_count?"800":"600"}} numberOfLines={1}>{row.peer.display_name}</Text>
       <PeerBadges peer={row.peer} theme={theme}/>
       {row.pinned?<Ionicons name="pin" size={12} color={theme.muted}/>:null}
       {row.muted?<Ionicons name="volume-mute" size={13} color={theme.muted}/>:null}
      </View>
      <Text numberOfLines={1} style={mutedStyle}>{previewLabel(row,owner)}</Text>
     </View>
     {ticks?<Text style={{color:delivery==="read"?theme.accentText:theme.muted,fontSize:12}}>{ticks}</Text>:null}
     {row.unread_count?<View style={{backgroundColor:theme.accentSurface,borderRadius:999,minWidth:22,alignItems:"center",paddingHorizontal:6,paddingVertical:2}}><Text style={{color:theme.foreground,fontWeight:"800",fontSize:12}}>{row.unread_count}</Text></View>:null}
    </Pressable>
   </ReanimatedSwipeable>;
  }}/>;
}
