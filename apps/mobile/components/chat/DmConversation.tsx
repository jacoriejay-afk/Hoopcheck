import { guardNativeExternalAction } from "../../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {KeyboardAvoidingView,Linking,Platform,Pressable,TextInput,View} from "react-native";
import {FlashList,type FlashListRef} from "@shopify/flash-list";
import {Swipeable} from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import {Ionicons} from "@expo/vector-icons";
import {randomUUID} from "expo-crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {dmLinkParts,type DirectMessage} from "../../../../lib/hoopchat/dm1-contract";
import {deliveryState,groupMessages,readingEarlierMessages,type DmBlock} from "../../../../lib/hoopchat/dm-presentation";
import type {useDirectMessages} from "../../../../lib/hoopchat/use-direct-messages";
import type {EntryTheme} from "../../src/theme";
import {Button,Input} from "../../src/primitives";
import {AppText as Text} from "../AppText";
import {ProfileAvatar} from "../ProfileAvatar";
import {Sheet} from "../Sheet";
import {directMessagesClient} from "../../../../lib/hoopchat/dm1-client";
import {dmMediaEnabled,dmMediaVideoEnabled,parseDmAttachments,VIDEO_GATE_COPY,type DmAttachment,type DmStagedMedia} from "../../src/native/dmMedia";
import {createDmUploadLedger,DmMediaUploadUnconfirmed} from "../../../../lib/hoopchat/dm-media-transport";
import {DmAttachmentBubble,DmMediaViewer,DmStagedTray,DmVoiceRecorder,captureDmPhoto,captureDmVideo,pickDmPhoto,pickDmVideo,sendStagedDmMedia} from "./DmMedia";

type Dm=ReturnType<typeof useDirectMessages>;
type FlatItem=
 |{kind:"day";key:string;label:string}
 |{kind:"unread";key:string}
 |{kind:"group";key:string;block:Extract<DmBlock,{type:"group"}>};

// WS9-B: accepted for release. The channel stays private and both privacy
// gates below (my typing_visible to broadcast, the peer's typing_allowed to
// render) are unchanged — flipping this constant weakens neither gate.
const typingRealtimeAccepted=true;
const TEXT_ONLY_NOTICE="Direct messages are text-only right now — photos and voice aren't available in DMs yet.";

type DmConversationProps={dm:Dm;owner:string;theme:EntryTheme;client:SupabaseClient};
export function DmConversation(props:DmConversationProps){
 if(!props.dm.thread)return null;
 return <ScopedDmConversation key={props.owner+":"+props.dm.thread.id} {...props}/>;
}
function ScopedDmConversation({dm,owner,theme,client}:DmConversationProps){
 const thread=dm.thread!;
 const listRef=useRef<FlashListRef<FlatItem>>(null);
 const [actionMessage,setActionMessage]=useState<DirectMessage|null>(null);
 const [reportStep,setReportStep]=useState(false),[reason,setReason]=useState("");
 const [showTextOnly,setShowTextOnly]=useState(false);
 const [highlightId,setHighlightId]=useState<string|null>(null);
 const [peerTypingAt,setPeerTypingAt]=useState(0);
 const [scrolledUp,setScrolledUp]=useState(false);
 const [newBelow,setNewBelow]=useState(0);
 const lastCount=useRef(0),lastTypingSent=useRef(0),channelRef=useRef<ReturnType<SupabaseClient["channel"]>|null>(null);
 const mediaApi=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 const [staged,setStaged]=useState<DmStagedMedia[]>([]);
 const [mediaBusy,setMediaBusy]=useState(false);
 const [mediaError,setMediaError]=useState("");
 const [videoGate,setVideoGate]=useState(false);
 const [viewer,setViewer]=useState<{items:DmAttachment[];index:number}|null>(null);
 const stagedMessageId=useRef<string|null>(null);
 const sendingMedia=useRef(false),sendPlan=useRef<{id:string;body:string;replyToId:string|null;items:DmStagedMedia[];ledger:ReturnType<typeof createDmUploadLedger>}|null>(null);
 const [planLocked,setPlanLocked]=useState(false),[retryHeld,setRetryHeld]=useState(false);
 useForegroundHomeResetProtection(Boolean(staged.length||mediaBusy||planLocked||retryHeld));
 const scopeAlive=useRef(true);
 useEffect(()=>{scopeAlive.current=true;return()=>{scopeAlive.current=false;};},[]);
 const conversationMedia=useMemo(()=>{
  const items:DmAttachment[]=[];
  for(const row of dm.rows)for(const attachment of parseDmAttachments(row.attachments))items.push(attachment);
  return items;
 },[dm.rows]);
 const stageItem=(item:DmStagedMedia|null)=>{
  if(!item||!scopeAlive.current||sendPlan.current||sendingMedia.current)return;
  if(!stagedMessageId.current)stagedMessageId.current=randomUUID();
  setStaged(current=>[...current,item]);setMediaError("");
 };
 const stageFrom=async(run:()=>Promise<DmStagedMedia|null>)=>{
  if(!scopeAlive.current||sendPlan.current||sendingMedia.current)return;
  try{stageItem(await run());}catch(failure){if(scopeAlive.current)setMediaError(failure instanceof Error?failure.message:"That media couldn't be added.");}
 };
 const stageVideo=async(run:()=>Promise<DmStagedMedia|null>)=>{
  // Point-of-use gate: with the video switch off the copy is shown and
  // nothing is staged.
  if(!dmMediaVideoEnabled){setVideoGate(true);return;}
  await stageFrom(run);
 };
 const sendStaged=async()=>{
  if(!scopeAlive.current||!staged.length||sendingMedia.current||sendPlan.current?.ledger.uncertain())return;
  sendingMedia.current=true;
  const plan=sendPlan.current??{id:stagedMessageId.current??randomUUID(),body:dm.draft.trim(),replyToId:dm.replyTo?.id??null,items:staged,ledger:createDmUploadLedger()};
  sendPlan.current=plan;stagedMessageId.current=plan.id;
  setPlanLocked(true);setMediaBusy(true);setMediaError("");
  setStaged(current=>current.map(item=>({...item,state:"sending" as const,error:null})));
  try{
   await sendStagedDmMedia({client,api:mediaApi,conversationId:thread.id,senderId:owner,clientMessageId:plan.id,body:plan.body,items:plan.items,replyToId:plan.replyToId,ledger:plan.ledger});
   stagedMessageId.current=null;sendPlan.current=null;
   if(scopeAlive.current){setPlanLocked(false);setRetryHeld(false);setStaged([]);dm.clearDraftFor(thread.id,plan.body);dm.setReplyTo(null);void dm.refresh();}
  }catch(failure){
   if(scopeAlive.current){
    setRetryHeld(failure instanceof DmMediaUploadUnconfirmed||plan.ledger.uncertain());
    setStaged(current=>current.map(item=>({...item,state:"failed" as const,error:"Couldn't send"})));
    setMediaError(failure instanceof DmMediaUploadUnconfirmed||plan.ledger.uncertain()?"Upload status unavailable. Keep this draft; it will not upload twice.":"Couldn't confirm delivery. Retry this same message without uploading again.");
   }
  }finally{sendingMedia.current=false;if(scopeAlive.current)setMediaBusy(false);}
 };
 const line={color:theme.foreground},muted={color:theme.muted};

 // Typing: broadcast only when my privacy allows it; render only when the peer allows it.
 useEffect(()=>{
  if(!typingRealtimeAccepted||(!dm.peerState?.typing_allowed&&!dm.privacy?.typing_visible))return;
  const channel=client.channel("hoop-dm-typing:"+thread.id,{config:{private:true}})
   .on("broadcast",{event:"typing"},()=>setPeerTypingAt(Date.now()))
   .subscribe();
  channelRef.current=channel;
  return ()=>{channelRef.current=null;void client.removeChannel(channel);};
 },[client,thread.id,dm.peerState?.typing_allowed,dm.privacy?.typing_visible]);
 useEffect(()=>{if(!peerTypingAt)return;const t=setTimeout(()=>setPeerTypingAt(0),Math.max(0,4000-(Date.now()-peerTypingAt)));return ()=>clearTimeout(t);},[peerTypingAt]);
 const sendTyping=useCallback(()=>{
  if(!typingRealtimeAccepted||!dm.privacy?.typing_visible)return;
  const now=Date.now();if(now-lastTypingSent.current<2000)return;lastTypingSent.current=now;
  void channelRef.current?.send({type:"broadcast",event:"typing",payload:{at:now}});
 },[dm.privacy?.typing_visible]);

 const blocks=useMemo(()=>groupMessages(dm.rows,owner),[dm.rows,owner]);
 const flat=useMemo<FlatItem[]>(()=>{
  const items:FlatItem[]=[];
  const dividerMessageId=dm.leaveOffIndex>=0?dm.rows[dm.leaveOffIndex]?.id:null;
  for(const block of blocks){
   if(block.type==="day"){items.push({kind:"day",key:"day:"+block.dayKey,label:block.label});continue;}
   if(dividerMessageId&&block.messages.some(message=>message.id===dividerMessageId))items.push({kind:"unread",key:"unread-divider"});
   items.push({kind:"group",key:"group:"+block.lastId,block});
  }
  return items;
 },[blocks,dm.leaveOffIndex,dm.rows]);
 const indexByMessageId=useMemo(()=>{
  const map=new Map<string,number>();
  flat.forEach((item,index)=>{if(item.kind==="group")for(const message of item.block.messages)map.set(message.id,index);});
  return map;
 },[flat]);

 useEffect(()=>{
  if(dm.rows.length>lastCount.current&&scrolledUp)setNewBelow(count=>count+(dm.rows.length-lastCount.current));
  lastCount.current=dm.rows.length;
 },[dm.rows.length,scrolledUp]);

 const jumpToMessage=useCallback((id:string)=>{
  const index=indexByMessageId.get(id);if(index===undefined)return;
  listRef.current?.scrollToIndex({index,animated:true});
  setHighlightId(id);setTimeout(()=>setHighlightId(null),400);
 },[indexByMessageId]);

 const myLast=useMemo(()=>[...dm.rows].reverse().find(row=>row.sender_id===owner)??null,[dm.rows,owner]);
 const peerCursor=dm.peerState?.receipts_allowed&&dm.peerState.peer_read_through_at&&dm.peerState.peer_read_through_id?{created_at:dm.peerState.peer_read_through_at,id:dm.peerState.peer_read_through_id}:null;
 const delivery=deliveryState(myLast,peerCursor,{confirmed:true,receiptsAllowed:dm.peerState?.receipts_allowed??false});
 const deliveryWord=delivery==="read"?"Read":delivery==="delivered"?"Delivered":delivery==="sent"?"Sent":null;

 const renderGroup=(block:Extract<DmBlock,{type:"group"}>)=>{
  const own=block.senderId===owner;
  return <View style={{gap:4,marginBottom:8}}>
   {!own?<View style={{flexDirection:"row",alignItems:"center",gap:6,marginLeft:2}}>
     <ProfileAvatar name={thread.peer.display_name} url={thread.peer.avatar_url} size={22}/>
     <Text style={{...muted,fontSize:12,fontWeight:"700"}}>{thread.peer.display_name}</Text>
    </View>:null}
   {block.messages.map((message,index)=>{
    const quoted=message.reply_to_id?dm.rows.find(row=>row.id===message.reply_to_id)??null:null;
    const isLast=index===block.messages.length-1;
    const openMessageOptions=()=>{setActionMessage(message);setReportStep(false);setReason("");};
    const bubble=<View style={{alignSelf:own?"flex-end":"flex-start",maxWidth:"90%",backgroundColor:highlightId===message.id?theme.accentSurface:(own?theme.accentSurface:theme.surface),borderRadius:16,padding:12,gap:5,opacity:highlightId===message.id?0.85:1}}>
      {quoted?<Pressable accessibilityRole="button" accessibilityLabel={"Quoted message from "+(quoted.sender_id===owner?"you":thread.peer.display_name)} onPress={()=>jumpToMessage(quoted.id)} style={{borderLeftWidth:3,borderLeftColor:theme.accentText,paddingLeft:8,gap:1}}>
        <Text style={{...muted,fontSize:11,fontWeight:"700"}}>{quoted.sender_id===owner?"You":thread.peer.display_name}</Text>
        <Text numberOfLines={1} style={muted}>{quoted.body}</Text>
       </Pressable>:null}
      <Text style={line}>{dmLinkParts(message.body).map((part,i)=>part.url?<Text key={i} accessibilityRole="link" style={{color:theme.accentText,textDecorationLine:"underline"}} onPress={()=>{if(part.url)void guardNativeExternalAction(()=>Linking.openURL(part.url)).catch(()=>{});}}>{part.text}</Text>:<Text key={i}>{part.text}</Text>)}</Text>
      {parseDmAttachments(message.attachments).map(attachment=><DmAttachmentBubble key={attachment.id??attachment.storage_path} attachment={attachment} messageId={message.id} client={client} theme={theme} onOpen={opened=>setViewer({items:conversationMedia,index:Math.max(0,conversationMedia.findIndex(item=>item.storage_path===opened.storage_path))})}/>)}
      {(message.check_count??0)>0?<Text style={{...muted,fontSize:11}}>↑ Check · {message.check_count}</Text>:null}
      {isLast?<Text style={{...muted,fontSize:11}}>{new Date(message.created_at).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"})}</Text>:null}
     </View>;
    return <Swipeable key={message.id} friction={2} leftThreshold={60} overshootLeft={false}
      renderLeftActions={()=><View style={{justifyContent:"center",paddingHorizontal:10}}><Ionicons name="arrow-undo-outline" size={18} color={theme.accentText}/></View>}
      onSwipeableOpen={direction=>{if(direction==="left")dm.setReplyTo(message);}}>
      <Pressable accessibilityHint="Hold for message options" accessibilityActions={[{name:"longpress",label:"Message options"}]} onAccessibilityAction={event=>{if(event.nativeEvent.actionName==="longpress")openMessageOptions();}} onLongPress={openMessageOptions}>{bubble}</Pressable>
     </Swipeable>;
   })}
  </View>;
 };

 const pendingEntries=dm.outboxEntries.filter(entry=>entry.threadId===thread.id);
 const typingVisible=Boolean(typingRealtimeAccepted&&dm.peerState?.typing_allowed&&peerTypingAt);

 return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
  <View style={{flex:1}}>
   <FlashList ref={listRef} data={flat} keyExtractor={item=>item.key}
    maintainVisibleContentPosition={{startRenderingFromBottom:true,autoscrollToBottomThreshold:0.1}}
    onScroll={event=>{const {contentSize,layoutMeasurement,contentOffset}=event.nativeEvent;const up=readingEarlierMessages(contentSize.height,layoutMeasurement.height,contentOffset.y);setScrolledUp(up);if(!up)setNewBelow(0);}}
    scrollEventThrottle={100}
    ListHeaderComponent={dm.hasEarlier?<View style={{alignItems:"center",marginVertical:8}}><Button secondary disabled={dm.older} onPress={()=>void dm.loadEarlier()}>Load earlier messages</Button></View>:null}
    ListFooterComponent={typingVisible?<View style={{alignSelf:"flex-start",backgroundColor:theme.surface,borderRadius:16,padding:12,marginBottom:8}}><TypingDots theme={theme}/></View>:null}
    renderItem={({item})=>{
     if(item.kind==="day")return <View style={{alignItems:"center",marginVertical:8}}><Text style={{...muted,fontSize:12}}>{item.label}</Text></View>;
     if(item.kind==="unread")return <View style={{alignItems:"center",marginVertical:8,borderTopWidth:1,borderTopColor:theme.accentText,paddingTop:6}}><Text style={{color:theme.accentText,fontSize:12,fontWeight:"700"}}>New messages</Text></View>;
     return renderGroup(item.block);
    }}/>
   {scrolledUp?<Pressable accessibilityRole="button" accessibilityLabel="Scroll to latest messages" onPress={()=>{void listRef.current?.scrollToEnd({animated:true});setNewBelow(0);}} style={{position:"absolute",right:14,bottom:10,backgroundColor:theme.accentSurface,borderRadius:999,paddingHorizontal:12,paddingVertical:8,flexDirection:"row",gap:6,alignItems:"center"}}>
     <Ionicons name="arrow-down" size={14} color={theme.foreground}/>
     {newBelow>0?<Text style={{...line,fontSize:12,fontWeight:"700"}}>{newBelow} new</Text>:null}
    </Pressable>:null}
  </View>
  {pendingEntries.map(entry=><Pressable key={entry.id} accessibilityRole={entry.state==="failed"?"button":"text"} accessibilityLabel={entry.state==="failed"?"Retry sending message":"Pending message"} onPress={()=>{if(entry.state==="failed")void dm.retryOutbox(thread.id);}} style={{alignSelf:"flex-end",backgroundColor:theme.surface,borderRadius:16,padding:12,marginHorizontal:14,marginBottom:6,maxWidth:"90%"}}>
    <Text style={line}>{entry.body}</Text>
    <Text style={muted}>{entry.state==="queued"?"Queued":entry.state==="sending"?"Sending…":"Couldn't send — tap to retry"}</Text>
   </Pressable>)}
  {myLast&&deliveryWord?<Text style={{...muted,fontSize:11,alignSelf:"flex-end",marginRight:16,marginBottom:4}}>{deliveryWord}</Text>:null}
  <View style={{padding:14,gap:8,borderTopWidth:1,borderColor:theme.border}}>
   {dm.rows.length>0?<Text style={{...muted,fontSize:11}}>Hold a message for options.</Text>:null}
   {thread.status==="pending"?<Text style={muted}>Request sent — you can add messages until it's accepted.</Text>:null}
   {dm.replyTo?<View style={{flexDirection:"row",alignItems:"center",gap:8,backgroundColor:theme.surface,borderRadius:12,padding:10}}>
     <View style={{flex:1,minWidth:0}}>
      <Text style={{...muted,fontSize:11,fontWeight:"700"}}>Replying to {dm.replyTo.sender_id===owner?"yourself":thread.peer.display_name}</Text>
      <Text numberOfLines={1} style={line}>{dm.replyTo.body}</Text>
     </View>
     <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={()=>dm.setReplyTo(null)} style={{width:36,height:36,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={18} color={theme.muted}/></Pressable>
    </View>:null}
   {!dmMediaEnabled&&showTextOnly?<Text accessibilityLiveRegion="polite" style={muted}>{TEXT_ONLY_NOTICE}</Text>:null}
   {dmMediaEnabled&&videoGate?<Text accessibilityLiveRegion="polite" style={muted}>{VIDEO_GATE_COPY}</Text>:null}
   {dmMediaEnabled&&mediaError?<View style={{gap:6}}><Text accessibilityRole="alert" style={{color:theme.error}}>{mediaError}</Text>{staged.length&&!retryHeld?<Button secondary disabled={mediaBusy} onPress={()=>void sendStaged()}>Retry media</Button>:null}</View>:null}
   {!thread.can_send?<Text style={muted}>This conversation is read-only.</Text>:<>
    {dmMediaEnabled?<DmStagedTray items={staged} theme={theme} onRemove={id=>{if(!sendPlan.current)setStaged(current=>current.filter(item=>item.id!==id));}}/>:null}
    <View style={{flexDirection:"row",alignItems:"flex-end",gap:8}}>
     {dmMediaEnabled?<>
      <Pressable accessibilityRole="button" accessibilityLabel="Take a photo" disabled={mediaBusy||planLocked} onPress={()=>void stageFrom(captureDmPhoto)} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="camera-outline" size={22} color={theme.accentText}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Add a photo from your library" disabled={mediaBusy||planLocked} onPress={()=>void stageFrom(pickDmPhoto)} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="image-outline" size={22} color={theme.accentText}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Add a video" disabled={mediaBusy||planLocked} onPress={()=>void stageVideo(pickDmVideo)} onLongPress={()=>void stageVideo(captureDmVideo)} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="videocam-outline" size={22} color={theme.accentText}/></Pressable>
      <DmVoiceRecorder theme={theme} disabled={mediaBusy||planLocked} onStage={stageItem} onError={setMediaError}/>
     </>:<Pressable accessibilityRole="button" accessibilityLabel="Add a photo or voice message" onPress={()=>setShowTextOnly(true)} style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="camera-outline" size={22} color={theme.accentText}/></Pressable>}
     <TextInput accessibilityLabel="Write a direct message" placeholder="Write a message…" placeholderTextColor={theme.muted}
      style={{...line,backgroundColor:theme.surface,borderRadius:16,minHeight:48,maxHeight:120,padding:12,flex:1}}
      editable={!planLocked} multiline maxLength={2000} value={dm.draft} onChangeText={value=>{dm.edit(value);sendTyping();}}/>
     {staged.length?<Button disabled={mediaBusy||dm.busy||retryHeld} onPress={()=>void sendStaged()}>Send</Button>:dm.draft.trim()?<Button disabled={dm.busy} onPress={()=>void dm.send()}>Send</Button>:null}
    </View>
   </>}
  </View>
  <Sheet open={Boolean(actionMessage)} onClose={()=>setActionMessage(null)} title="Message">
   <View style={{padding:14,gap:10}}>
    {!reportStep?<>
     <Button secondary onPress={()=>{if(actionMessage)void dm.toggleCheck(actionMessage);setActionMessage(null);}}>{actionMessage?.checked_by_me?"Remove Check":"Check"}</Button>
     <Button secondary onPress={()=>{if(actionMessage)dm.setReplyTo(actionMessage);setActionMessage(null);}}>Reply</Button>
     <Button secondary onPress={()=>setReportStep(true)}>Report</Button>
     <Text style={muted}>Delete for me removes the message only from your view.</Text>
     <Button secondary disabled={Boolean(dm.hidingMessageId)} onPress={async()=>{const message=actionMessage;if(message&&await dm.hideMessage(message)){setViewer(null);setActionMessage(current=>current?.id===message.id?null:current);}}}>{dm.hidingMessageId===actionMessage?.id?"Deleting…":"Delete for me"}</Button>
    </>:<>
     <Text style={muted}>Your reason is sent to HoopCheck's report queue.</Text>
     <Input accessibilityLabel="Reason for report" value={reason} onChangeText={setReason} maxLength={450} multiline/>
     <Button disabled={reason.trim().length<3} onPress={async()=>{if(actionMessage&&await dm.reportMessage(actionMessage,reason))setActionMessage(null);}}>Submit report</Button>
    </>}
   </View>
  </Sheet>
  {viewer?<DmMediaViewer items={viewer.items} initialIndex={viewer.index} client={client} theme={theme} onClose={()=>setViewer(null)}/>:null}
 </KeyboardAvoidingView>;
}

function TypingDots({theme}:{theme:EntryTheme}){
 return <View style={{flexDirection:"row",gap:4,alignItems:"center"}}>{[0,1,2].map(i=><Animated.View key={i} style={{width:7,height:7,borderRadius:4,backgroundColor:theme.muted,opacity:0.5+i*0.2}}/>)}<Text style={{color:theme.muted,fontSize:12}}>typing…</Text></View>;
}
