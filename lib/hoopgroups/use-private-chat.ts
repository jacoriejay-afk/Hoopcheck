// Structural hook interface: the Expo-only CI checkout does not install the
// website's root React type declarations.
type ReactHooks={
 useState<S>(initial:S|(()=>S)):[S,(next:S|((previous:S)=>S))=>void];
 useRef<T>(initial:T):{current:T};
 useEffect(effect:()=>void|(()=>void),dependencies?:readonly unknown[]):void;
 useCallback<T extends (...args: never[])=>unknown>(callback:T,dependencies:readonly unknown[]):T;
};
import type { SupabaseClient } from "@supabase/supabase-js";
import {mutatePrivateGroup,readPrivateGroupMembers,readPrivateGroupMessages,readPrivateGroups,readPrivateGroupTyping,setPrivateGroupTyping,verifiedPrivateGroupRefreshTopic,resolvePrivateGroupNotification,readPrivateGroupNotificationPreferences,setPrivateGroupNotificationPreferences,type GroupMutation,type GroupMessage,type GroupReactionKey,type GroupTyping} from "./private-chat";

type Inbox=Awaited<ReturnType<typeof readPrivateGroups>>;
type Thread=Awaited<ReturnType<typeof readPrivateGroupMessages>> & {id:string;members:Awaited<ReturnType<typeof readPrivateGroupMembers>>};
type State={owner:string;data:Inbox};
// Each app supplies its own React runtime; Metro never resolves a second
// React copy from the shared repository directory.
export function usePrivateGroupChat(react:ReactHooks,client:SupabaseClient,owner:string,active:boolean,newId:()=>string,enhanced=false,realtimeEnabled=false,notifications:{enabled:boolean;event?:string|null;onChanged?:()=>void}={enabled:false}){
 const {useCallback,useEffect,useRef,useState}=react;
 const [inbox,setInbox]=useState<State|null>(null);
 const [thread,setThread]=useState<Thread|null>(null);
 const [selected,setSelected]=useState<string|null>(null);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [reply,setReply]=useState<{groupId:string;messageId:string}|null>(null);
 const [typing,setTyping]=useState<{groupId:string;rows:GroupTyping[]}|null>(null);
 const [composing,setComposing]=useState<string|null>(null);
 const [notificationState,setNotificationState]=useState<{owner:string;group:string;muted:boolean|null;unavailable:boolean}|null>(null);
 const [notificationPending,setNotificationPending]=useState(false);
 const [noticeTargetError,setNoticeTargetError]=useState(false);
 const [noticeRetry,setNoticeRetry]=useState(0);
 const [preferenceRetry,setPreferenceRetry]=useState(0);
 const prefWriteRef=useRef<AbortController|null>(null);
 const lastInputRef=useRef(0);
 const pendingCreateRef=useRef<{name:string;id:string}|null>(null);
 const pendingRef=useRef<{groupId:string;id:string;body:string;replyToId?:string}|null>(null);
 const lifetimeRef=useRef(0);
 const readRequestRef=useRef<AbortController|null>(null);
 const writeRequestRef=useRef<AbortController|null>(null);
 const changeSelection=(id:string|null)=>{setReply(null);setComposing(null);setTyping(null);readRequestRef.current?.abort();setThread(null);setError("");setNotice("");setSelected(id);};
 const refresh=useCallback(async (groupId:string|null=selected,before:string|null=null,background=false)=>{
  if(!active||!owner||readRequestRef.current||writeRequestRef.current)return false;
  const c=new AbortController(),rev=lifetimeRef.current;readRequestRef.current=c;
  const timer=setTimeout(()=>c.abort(),12_000);
  if(!background){setLoading(true);setError("");}
  const current=()=>rev===lifetimeRef.current&&readRequestRef.current===c;
  try{
   const data=await readPrivateGroups(client,owner,c.signal);
   if(!current()||c.signal.aborted)return false;
   setInbox({owner,data});
   if(!groupId)return true;
   if(!data.groups.some(group=>group.id===groupId)){setThread(null);setSelected(null);setError("This private group is no longer available.");return false;}
   const [page,members]=await Promise.all([readPrivateGroupMessages(client,owner,groupId,before,c.signal,enhanced),readPrivateGroupMembers(client,owner,groupId,c.signal)]);
   if(!current()||c.signal.aborted)return false;
   setThread(previous=>{
    // A latest-page refresh replaces older snapshots so access or block changes cannot retain cached rows.
    const append=previous?.id===groupId&&before;
    const rows=append?[...page.messages,...previous.messages]:page.messages;
    const messages=[...new Map(rows.map(row=>[row.id,row])).values()];
    return {id:groupId,members,messages,hasMore:page.hasMore};
   });
   setError("");
   return true;
  }catch {
   if(current()){setError("Private groups could not be verified. Refresh to try again.");setInbox(null);setThread(null);}
   return false;
  }finally{
   clearTimeout(timer);
   if(current()){readRequestRef.current=null;setLoading(false);}
  }
 },[active,owner,client,selected,enhanced]);
 useEffect(()=>{
  if(!active||!owner)return;
  void refresh();
  const poll=setInterval(()=>void refresh(selected,null,true),15_000);
  return ()=>{clearInterval(poll);readRequestRef.current?.abort();readRequestRef.current=null;};
 },[active,owner,refresh,selected]);
 useEffect(()=>{
  if(!active||!owner||!enhanced||!realtimeEnabled)return;
  let channel:ReturnType<SupabaseClient["channel"]>|null=null,alive=true,generation=0;
  let verification:AbortController|null=null,refreshTimer:ReturnType<typeof setTimeout>|null=null,openTimer:ReturnType<typeof setTimeout>|null=null;
  const remove=()=>{
   generation++;verification?.abort();verification=null;
   if(refreshTimer!==null)clearTimeout(refreshTimer);refreshTimer=null;
   if(openTimer!==null)clearTimeout(openTimer);openTimer=null;
   const current=channel;channel=null;
   if(current)void client.removeChannel(current);
  };
  const connect=()=>{
   const rev=generation,c=new AbortController();verification=c;
   const deadline=setTimeout(()=>c.abort(),3000);
   void verifiedPrivateGroupRefreshTopic(client,owner,c.signal).then(topic=>{
    if(!topic||!alive||c.signal.aborted||rev!==generation)return;
    const current=client.channel(topic,{config:{private:true}});
    channel=current;
    // Session-scoped invalidation only: no broadcast content is read or trusted.
    current.on("broadcast",{event:"invalidate"},()=>{
     if(channel!==current||!alive||generation!==rev||refreshTimer!==null)return;
     refreshTimer=setTimeout(()=>{refreshTimer=null;if(channel===current&&alive&&generation===rev)void refresh(selected,null,true);},500);
    }).subscribe(status=>{if(channel===current&&status==="SUBSCRIBED")void refresh(selected,null,true);});
   }).catch(()=>undefined).finally(()=>clearTimeout(deadline));
  };
  const {data}=client.auth.onAuthStateChange((event,session)=>{
   if(event==="INITIAL_SESSION")return;
   remove();
   if(alive&&session?.user.id===owner&&event!=="SIGNED_OUT")openTimer=setTimeout(()=>{openTimer=null;if(alive)connect();},0);
  });
  connect();
  return ()=>{alive=false;data.subscription.unsubscribe();remove();};
 },[client,active,owner,enhanced,realtimeEnabled,refresh,selected]);
 useEffect(()=>{
  if(active&&owner)return;
  lifetimeRef.current++;
  prefWriteRef.current?.abort();prefWriteRef.current=null;setNotificationPending(false);setNotificationState(null);
  readRequestRef.current?.abort();readRequestRef.current=null;writeRequestRef.current?.abort();writeRequestRef.current=null;
  setInbox(null);setThread(null);setSelected(null);setReply(null);setComposing(null);setTyping(null);setBusy(false);setLoading(false);setNotice("");setError("");
 },[active,owner]);
 useEffect(()=>()=>{lifetimeRef.current++;readRequestRef.current?.abort();writeRequestRef.current?.abort();},[]);
 const verifiedThread=active&&thread?.id===selected&&!!inbox?.data.groups.some(group=>group.id===selected);
 const noticeEvent=notifications.enabled?notifications.event:null;
 useEffect(()=>{
  if(!active||!owner||!noticeEvent)return;
  const c=new AbortController(),deadline=setTimeout(()=>c.abort(),8000);
  let live=true;
  setNoticeTargetError(false);
  void resolvePrivateGroupNotification(client,owner,noticeEvent,c.signal).then(groupId=>{
   if(!live||c.signal.aborted)return;
   if(!groupId){setNoticeTargetError(true);return;}
   // Only an authorized resolver returns a UUID; the subsequent inbox/members/RPC reads recheck access.
   readRequestRef.current?.abort();readRequestRef.current=null;
   setReply(null);setComposing(null);setTyping(null);setThread(null);setSelected(groupId);
  }).catch(()=>{if(live)setNoticeTargetError(true);}).finally(()=>clearTimeout(deadline));
  return ()=>{live=false;c.abort();clearTimeout(deadline);};
 },[active,owner,noticeEvent,noticeRetry,client]);
 useEffect(()=>{
  if(!notifications.enabled||!selected||!owner||!verifiedThread)return;
  const group=selected,c=new AbortController();let live=true;
  const deadline=setTimeout(()=>c.abort(),8000);
  setNotificationState({owner,group,muted:null,unavailable:false});
  void readPrivateGroupNotificationPreferences(client,owner,group,c.signal).then(result=>{
   if(live&&!c.signal.aborted)setNotificationState({owner,group,muted:result.muted,unavailable:false});
  }).catch(()=>{if(live)setNotificationState({owner,group,muted:null,unavailable:true});}).finally(()=>clearTimeout(deadline));
  return ()=>{live=false;c.abort();prefWriteRef.current?.abort();prefWriteRef.current=null;clearTimeout(deadline);setNotificationPending(false);};
 },[notifications.enabled,selected,owner,verifiedThread,client,preferenceRetry]);
 const groupNotification=notifications.enabled&&verifiedThread&&notificationState?.owner===owner&&notificationState.group===selected?notificationState:null;
 async function toggleGroupNotification(){
  if(!active||!groupNotification||groupNotification.muted===null||prefWriteRef.current)return;
  const {group}=groupNotification,c=new AbortController();prefWriteRef.current=c;
  const deadline=setTimeout(()=>c.abort(),8000);setNotificationPending(true);
  try{
   const result=await setPrivateGroupNotificationPreferences(client,owner,group,!groupNotification.muted,c.signal);
   if(prefWriteRef.current!==c||c.signal.aborted)return;
   setNotificationState({owner,group,muted:result.muted,unavailable:false});
   notifications.onChanged?.();
  }catch{if(prefWriteRef.current===c)setNotificationState({owner,group,muted:null,unavailable:true});}
  finally{clearTimeout(deadline);if(prefWriteRef.current===c){prefWriteRef.current=null;setNotificationPending(false);}}
 }

 useEffect(()=>{
  if(!enhanced||!owner||!selected||!verifiedThread)return;
  let activeRead:AbortController|null=null,live=true;
  const tick=async()=>{
   if(activeRead||!live)return;
   const c=new AbortController();activeRead=c;
   const timer=setTimeout(()=>c.abort(),2500);
   try{const rows=await readPrivateGroupTyping(client,owner,selected,c.signal);if(live&&!c.signal.aborted)setTyping({groupId:selected,rows});}
   catch{if(live)setTyping(null);}
   finally{clearTimeout(timer);activeRead=null;}
  };
  void tick();const poll=setInterval(()=>void tick(),3000);
  return ()=>{live=false;clearInterval(poll);activeRead?.abort();setTyping(null);};
 },[client,owner,selected,verifiedThread,enhanced]);
 useEffect(()=>{
  const groupId=selected;
  if(!enhanced||!owner||!groupId||!verifiedThread||composing!==groupId||busy)return;
  let update:AbortController|null=null;
  const publish=async()=>{
   if(Date.now()-lastInputRef.current>3000){setComposing(null);return;}
   if(update)return;const c=new AbortController();update=c;
   const deadline=setTimeout(()=>c.abort(),2200);
   try{await setPrivateGroupTyping(client,owner,groupId,true,c.signal);}catch{/* Never infer presence from failure. */}
   finally{clearTimeout(deadline);update=null;}
  };
  void publish();const interval=setInterval(()=>void publish(),3200);
  return ()=>{
   clearInterval(interval);update?.abort();
   const clear=new AbortController();const deadline=setTimeout(()=>clear.abort(),1800);
   void setPrivateGroupTyping(client,owner,groupId,false,clear.signal).catch(()=>undefined).finally(()=>clearTimeout(deadline));
  };
 },[client,owner,selected,verifiedThread,enhanced,composing,busy]);
 function draftChanged(body:string){if(enhanced&&verifiedThread){lastInputRef.current=Date.now();setComposing(body.trim()?selected:null);}}
 function chooseReply(message:GroupMessage|null){
  if(!enhanced||!verifiedThread||!selected||writeRequestRef.current)return;
  if(!message){setReply(null);return;}
  if(thread?.messages.some(row=>row.id===message.id))setReply({groupId:selected,messageId:message.id});
 }
 function reactTo(message:GroupMessage,emoji:GroupReactionKey){
  if(!enhanced||!verifiedThread||!selected||!thread)return Promise.resolve(false);
  const confirmed=thread.messages.find(row=>row.id===message.id);
  if(!confirmed)return Promise.resolve(false);
  const reacted=confirmed.reactions?.find(item=>item.emoji===emoji)?.reacted??false;
  return action({kind:"react",groupId:selected,messageId:message.id,emoji,reacted:!reacted});
 }
 async function action(change:GroupMutation){
  if(!owner||!active||writeRequestRef.current)return false;
  if(change.kind==="send"&&pendingRef.current&&(pendingRef.current.groupId!==change.groupId||(pendingRef.current.body!==change.body.trim()||pendingRef.current.replyToId!==change.replyToId))){
   setError("Confirm the previous message first. Restore its original text and retry in the same group.");return false;
  }
  readRequestRef.current?.abort();readRequestRef.current=null;
  const c=new AbortController(),rev=lifetimeRef.current;writeRequestRef.current=c;
  const timer=setTimeout(()=>c.abort(),12_000);setBusy(true);setError("");setNotice("");
  const current=()=>rev===lifetimeRef.current&&writeRequestRef.current===c;
  try{
   const done=await mutatePrivateGroup(client,owner,change,c.signal);
   if(!current()||c.signal.aborted)return false;
   if(change.kind==="send"){pendingRef.current=null;setReply(null);}
   if(change.kind==="read"&&notifications.enabled)notifications.onChanged?.();
   if(change.kind==="create"&&typeof done==="string"){pendingCreateRef.current=null;setThread(null);setSelected(done);}
   if(change.kind==="manage"&&change.action==="leave"){setThread(null);setSelected(null);}
   setNotice(change.kind==="invite"?"Invitation sent.":change.kind==="read"?"Read status saved.":"");
   writeRequestRef.current=null;setBusy(false);
   const next=change.kind==="create"&&typeof done==="string"?done:change.kind==="manage"&&change.action==="leave"?null:selected;
   void refresh(next);
   return true;
  }catch {
   if(current())setError(change.kind==="create"?"Group creation was not confirmed. Retry with the original name.":"Action was not confirmed. Your current draft is safe.");
   return false;
  }finally {
   clearTimeout(timer);
   if(current()){writeRequestRef.current=null;setBusy(false);}
  }
 }
 function create(name:string){
  if(!active||!name.trim()||writeRequestRef.current)return Promise.resolve(false);
  const saved=pendingCreateRef.current;
  if(saved&&saved.name!==name.trim()){setError("Confirm the previous group first. Retry with its original name.");return Promise.resolve(false);}
  const next=saved??{name:name.trim(),id:newId()};pendingCreateRef.current=next;
  return action({kind:"create",groupId:next.id,name:next.name});
 }
 function send(body:string){
  if(!active||!selected||!thread||!body.trim()||writeRequestRef.current)return Promise.resolve(false);
  const replyToId=enhanced&&reply?.groupId===selected?reply.messageId:undefined;
  if(replyToId&&!thread.messages.some(row=>row.id===replyToId)&&!pendingRef.current){setReply(null);setError("The original message is no longer available. Review your draft before sending.");return Promise.resolve(false);}
  const saved=pendingRef.current;
  if(saved&&(saved.groupId!==selected||saved.body!==body.trim()||saved.replyToId!==replyToId)){setError("Confirm the previous message first. Restore its original text and retry in the same group.");return Promise.resolve(false);}
  const next=saved??{groupId:selected,id:newId(),body:body.trim(),replyToId};pendingRef.current=next;
  setComposing(null);
  return action({kind:"send",groupId:selected,messageId:next.id,body:next.body,replyToId:next.replyToId});
 }
 function readLoaded(messages:GroupMessage[]){const last=messages.at(-1);if(last&&selected)return action({kind:"read",groupId:selected,messageId:last.id});}
 return {inbox:active&&inbox?.owner===owner?inbox.data:null,thread:active&&thread?.id===selected?thread:null,selected:active?selected:null,changeSelection,refresh,action,create,send,readLoaded,loading,busy,error,notice,groupNotification,notificationPending,toggleGroupNotification,retryGroupNotification:()=>setPreferenceRetry(value=>value+1),noticeTargetError:!!noticeEvent&&noticeTargetError,retryNotice:()=>setNoticeRetry(value=>value+1),draftChanged,chooseReply,reactTo,reply:enhanced&&verifiedThread&&reply?.groupId===selected?thread?.messages.find(row=>row.id===reply.messageId)??null:null,typing:enhanced&&verifiedThread&&typing?.groupId===selected?typing.rows:[]};
}
