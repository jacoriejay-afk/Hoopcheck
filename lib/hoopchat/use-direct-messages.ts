import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {directMessagesClient} from "./dm1-client";
import {dmId,dmIsSelf,dmMessageBody,mergeDirectMessages,type DirectCursor,type DirectDmRequest,type DirectEntry,type DirectMessage,type DirectPeer,type DirectRequest,type DirectThread,type DmPeerState,type DmPrivacy} from "./dm1-contract";
import {createDmOutbox,createKvOutboxStorage,createMemoryOutboxStorage,type DmKvStore,type DmOutbox,type OutboxEntry} from "./dm-outbox";
import {applyOnNextVisit,mergeInboxStable} from "./dm-presentation";
import {createDmRequestRefresh} from "./dm-request-refresh";
type Pending=Pick<DirectMessage,"id"|"body"> & {status:"sending"|"failed";thread:string};
type NativeTextDraftAccess={subscribe:(listener:()=>void)=>()=>void;read:(threadId:string)=>string;write:(threadId:string,body:string)=>boolean};
const noDraftSubscription=()=>()=>{};
const emptyDraft=()=>"";
type ControllerArgs={client:SupabaseClient;owner:string;online:boolean;active:boolean;requestsEnabled?:boolean;makeId:()=>string;legacy:(id:string)=>void;v2?:boolean;kv?:DmKvStore;onConfirmedSend?:()=>void;nativeTextDrafts?:NativeTextDraftAccess};
const note=(error:unknown)=>error instanceof Error?error.message:"Direct messages could not be reached. Try again.";

/** Caller must key this view to its authenticated account. Native uses the memory-only outbox; optional owner-scoped text drafts never include outbox entries. */
export function useDirectMessages({client,owner,online,active,requestsEnabled=false,makeId,legacy,v2=false,kv,onConfirmedSend,nativeTextDrafts}:ControllerArgs){
 const api=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 const [threads,setThreads]=useState<DirectThread[]>([]),[selected,setSelected]=useState("");
 const [rows,setRows]=useState<DirectMessage[]>([]),[older,setOlder]=useState(false),[hasEarlier,setHasEarlier]=useState(false);
 const [hidingMessageId,setHidingMessageId]=useState<string|null>(null);
 // Owner-keyed hook: confirmed per-person hides cannot be resurrected by a concurrent history page.
 const confirmedHidden=useRef(new Set<string>()),hiding=useRef<string|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [unread,setUnread]=useState(0),[moreInbox,setMoreInbox]=useState(false),[pageDepth,setPageDepth]=useState(0);
 const [freshThread,setFreshThread]=useState<DirectThread|null>(null);
 const freshThreadRef=useRef<DirectThread|null>(null),pageCursor=useRef<{last_message_at:string|null;id:string}[]>([]),threadPages=useRef<DirectThread[]>([]);
 const [drafts,setDrafts]=useState<Record<string,string>>({}),[pending,setPending]=useState<Record<string,Pending>>({});
 const currentDraft=useCallback(()=>nativeTextDrafts?.read(selected)??"",[nativeTextDrafts,selected]);
 const externalDraft=useSyncExternalStore(nativeTextDrafts?.subscribe??noDraftSubscription,currentDraft,emptyDraft);
 function readDraft(id:string){return nativeTextDrafts?nativeTextDrafts.read(id):drafts[id]??"";}
 const clearNativeAfterReceipt=useCallback((id:string,body:string)=>{
  if(nativeTextDrafts&&nativeTextDrafts.read(id).trim()===body)nativeTextDrafts.write(id,"");
 },[nativeTextDrafts]);
 function clearDraftFor(id:string,body:string){
  if(nativeTextDrafts)clearNativeAfterReceipt(id,body);
  else setDrafts(value=>({...value,[id]:value[id]?.trim()===body?"":value[id]}));
 }

 const [requests,setRequests]=useState<DirectRequest[]>([]),[requestError,setRequestError]=useState("");
 const [requestsV2,setRequestsV2]=useState<DirectDmRequest[]>([]),[requestCountV2,setRequestCountV2]=useState(0);
 const [privacy,setPrivacy]=useState<DmPrivacy|null>(null),[peerState,setPeerState]=useState<DmPeerState|null>(null);
 const [replyTo,setReplyToState]=useState<DirectMessage|null>(null),[entryStatus,setEntryStatus]=useState<{thread:string;status:string;route?:string}|null>(null);
 const [outboxEntries,setOutboxEntries]=useState<OutboxEntry[]>([]),[leaveOffIndex,setLeaveOffIndex]=useState(-1);
 const inboxLoadedOnce=useRef(false),leaveOffThread=useRef("");
 const outboxRef=useRef<DmOutbox|null>(null);
 const [offer,setOffer]=useState<DirectPeer|null>(null),[requestNotice,setRequestNotice]=useState("");
 const [query,setQuery]=useState(""),[peers,setPeers]=useState<DirectPeer[]>([]),[searching,setSearching]=useState(false),[searchError,setSearchError]=useState("");
 const alive=useRef<AbortController|null>(null),rowsLive=useRef<DirectMessage[]>([]),selectedLive=useRef(""),reading=useRef(false),rerun=useRef(false),mutating=useRef(false),seen=useRef("");
 const requestQueue=useRef(createDmRequestRefresh()).current;
 const pendingRef=useRef(new Map<string,Pending>());
 const serverCursor=useRef<DirectCursor|null>(null),viewGeneration=useRef(0);
 const thread=threads.find(r=>r.id===selected)??(freshThread?.id===selected?freshThread:undefined);
 const openThread=useCallback((id:string)=>{
  viewGeneration.current++;serverCursor.current=null;selectedLive.current=id;setSelected(id);rowsLive.current=[];setRows([]);setHasEarlier(false);seen.current="";setError("");setReplyToState(null);setPeerState(null);leaveOffThread.current="";setLeaveOffIndex(-1);
 },[]);
 const reloadRequests=useCallback(async()=>{
  const signal=alive.current?.signal;
  if(!signal||signal.aborted||(!v2&&!requestsEnabled))return;
  await requestQueue.request(signal,async isCurrent=>{
   try{
    if(v2){
     const [list,count]=await Promise.all([api.requestsV2(null,signal),api.requestCount(signal).catch(()=>null)]);
     if(!isCurrent())return;setRequestsV2(list);if(count!==null)setRequestCountV2(count);
    }else{
     const list=await api.requests(signal);
     if(!isCurrent())return;setRequests(list);
    }
    setRequestError("");
   }catch(failure){
    if(!isCurrent())return;
    if(!v2)setRequests([]);
    setRequestError(note(failure));
   }
  });
 },[api,requestsEnabled,v2,requestQueue]);
 const reloadRequestsV2=reloadRequests;
 const refresh=useCallback(async function refresh(){
  const signal=alive.current?.signal;if(!signal||signal.aborted)return;
  if(reading.current){rerun.current=true;return;}
  reading.current=true;
  try{
   const [inbox,count]=await Promise.all([v2?api.inboxV2(null,signal):api.inbox(signal,pageCursor.current.at(-1)),api.unread(signal).catch(()=>null)]);
   if(signal.aborted)return;
   threadPages.current=inbox;
   if(v2){setThreads(previous=>inboxLoadedOnce.current?mergeInboxStable(previous,inbox):applyOnNextVisit(inbox));inboxLoadedOnce.current=true;setMoreInbox(false);}
   else{setThreads(inbox);setMoreInbox(inbox.length===30);}
   if(count!==null)setUnread(count);
   const id=selectedLive.current;
   if(!id)return;
   if(!inbox.some(item=>item.id===id)&&freshThreadRef.current?.id!==id){openThread("");setError("This conversation is no longer available.");return;}
   if(freshThreadRef.current?.id===id&&inbox.some(item=>item.id===id)){freshThreadRef.current=null;setFreshThread(null);}
   const view=viewGeneration.current,previous=serverCursor.current;
   const next=await api.messages(id,previous,null,signal);
   if(signal.aborted||selectedLive.current!==id||viewGeneration.current!==view)return;
   if(!previous)setHasEarlier(next.length===40);
   if(previous&&next.length===40)rerun.current=true; // Drain later rows in order.
   const last=mergeDirectMessages([],next).at(-1);
   if(last)serverCursor.current=last; // An optimistic send cannot advance the read cursor.
   rowsLive.current=mergeDirectMessages(rowsLive.current,next).filter(row=>!confirmedHidden.current.has(row.id));
   setRows(rowsLive.current);
   if(v2&&leaveOffThread.current!==id){leaveOffThread.current=id;const unreadHere=inbox.find(item=>item.id===id)?.unread_count??0;setLeaveOffIndex(unreadHere>0?Math.max(0,rowsLive.current.length-unreadHere):-1);}
   if(v2)void api.peerState(id,signal).then(state=>{if(!signal.aborted&&selectedLive.current===id&&viewGeneration.current===view)setPeerState(state);}).catch(()=>{if(!signal.aborted&&selectedLive.current===id&&viewGeneration.current===view)setPeerState(null);});
   if(last&&seen.current!==last.id&&rowsLive.current.some(row=>row.sender_id!==owner)){
    await api.mark(id,last,signal);
    if(!signal.aborted&&selectedLive.current===id&&viewGeneration.current===view){
      seen.current=last.id;
      setThreads(current=>current.map(item=>item.id===id?{...item,unread_count:0}:item));
    }
   }
  }catch(failure){if(!signal.aborted){freshThreadRef.current=null;setFreshThread(null);threadPages.current=[];rowsLive.current=[];serverCursor.current=null;seen.current="";setThreads([]);setRows([]);setUnread(0);setError(note(failure));}}
  finally{
   reading.current=false;
   if(!signal.aborted)setLoading(false);
   if(rerun.current){rerun.current=false;void refresh();}
  }
 },[api,openThread,owner,v2]);
 // An inbox activity signal also invalidates the separate request tab/badge.
 // Neither path consumes any message body or client-supplied notification data.
 const refreshActivity=useCallback(()=>{
  void reloadRequests();
  return refresh();
 },[reloadRequests,refresh]);
 useEffect(()=>{
  if(!active||!online||!dmId(owner))return;
  const controller=new AbortController();alive.current=controller;
  void refreshActivity();
  const topic=client.channel("hoop-dm1:"+owner)
   .on("postgres_changes",{event:"*",schema:"public",table:"hoop_dm_signals",filter:"member_id=eq."+owner},()=>{void refreshActivity();})
   .subscribe(status=>{if(status==="SUBSCRIBED")void refreshActivity();});
  const timer=setInterval(()=>void refreshActivity(),20000);
  return ()=>{controller.abort();clearInterval(timer);void client.removeChannel(topic);if(alive.current===controller)alive.current=null;};
 },[active,online,owner,refreshActivity,client]);
 useEffect(()=>{
  if(!query.trim()||query.trim().replace(/^@/,"").length<2||!active||!online)return;
  let cancelled=false;const controller=new AbortController();
  const timer=setTimeout(()=>{
   setSearching(true);setSearchError("");
   void api.search(query,controller.signal).then(results=>{if(!cancelled)setPeers(results);})
    .catch(failure=>{if(!cancelled)setSearchError(note(failure));}).finally(()=>{if(!cancelled)setSearching(false);});
  },250);
  return ()=>{cancelled=true;controller.abort();clearTimeout(timer);};
 },[query,api,active,online]);

 useEffect(()=>{
  if(!active||!online||!requestsEnabled){setRequests([]);setOffer(null);setRequestNotice("");setRequestError("");}
 },[active,online,requestsEnabled]);
 const enter=useCallback((result:DirectEntry,label:DirectPeer)=>{
   if(dmIsSelf(owner,result.member)||dmIsSelf(owner,label.id))return;
   if(result.kind==="legacy"){legacy(result.id);return;}
   const empty:DirectThread={id:result.id,peer:label,last_message_preview:null,last_message_at:null,last_message_sender_id:null,unread_count:0,can_send:true,status:result.status??"accepted",pinned:false,pin_rank:null,muted:false,archived:false};
   freshThreadRef.current=empty;setFreshThread(empty);
   pageCursor.current=[];setPageDepth(0);openThread(result.id);setQuery("");setPeers([]);setOffer(null);void refresh();
 },[legacy,openThread,owner,refresh]);
 const begin=useCallback(async(peer:string,label?:DirectPeer,send=false)=>{
  const signal=alive.current?.signal;
  if(!dmId(peer)||dmIsSelf(owner,peer)||!signal||signal.aborted||mutating.current)return;
  const member:DirectPeer=label?.id===peer?label:{id:peer,display_name:"HoopCheck member",avatar_url:null,account_type:null,role_class:"other",verified:false,team_label:null,is_club:false};
  mutating.current=true;setBusy(true);setError("");setOffer(null);setRequestNotice("");
  const resumeRequests=requestQueue.pause(signal);let refreshRequests=false;
  try{
   const result=v2?await api.begin(peer,signal):requestsEnabled?await api.request(peer,send,signal):await api.begin(peer,signal);
   if(signal.aborted||result.member!==peer)return;
   refreshRequests=true;
   if(v2&&(result.kind==="direct"||result.kind==="legacy"))setEntryStatus({thread:result.id,status:result.status??"accepted",route:result.route});
   switch(result.kind){
    case "direct":case "legacy":enter(result,member);break;
    case "available":setOffer(member);break;
    case "incoming":setRequestNotice("They sent you a request. Open Requests to respond.");break;
    case "sent":setRequestNotice("Waiting for them to accept your request.");break;
    default:setRequestNotice("A new request isn’t available for this member.");
   }
  }catch(failure){if(!signal.aborted)setError(note(failure));}
  finally{mutating.current=false;setBusy(false);resumeRequests();if(refreshRequests)void reloadRequests();}
 },[api,enter,owner,reloadRequests,requestsEnabled,v2,requestQueue]);
 async function respond(request:DirectRequest,action:"accept"|"decline"|"block"){
  const signal=alive.current?.signal;
  if(!requestsEnabled||!signal||signal.aborted||mutating.current||request.direction!=="incoming"||dmIsSelf(owner,request.member))return;
  mutating.current=true;setBusy(true);setRequestError("");setRequestNotice("");
  const resumeRequests=requestQueue.pause(signal);let refreshRequests=false;
  try {
   const result=await api.respond(request.id,action,signal);
   if(signal.aborted||result.member!==request.member)return;
   if(action==="accept"&&(result.kind==="direct"||result.kind==="legacy"))enter(result,{id:request.member,display_name:request.displayName,avatar_url:null,account_type:null,role_class:"other",verified:false,team_label:null,is_club:false});
   else if(action==="decline"&&result.kind==="declined")setRequestNotice("Request declined.");
   else if(action==="block"&&result.kind==="blocked")setRequestNotice("Member blocked.");
   else throw Error("Your response couldn’t be confirmed. Refresh before retrying.");
   refreshRequests=true;
  }catch(failure){if(!signal.aborted)setRequestError(note(failure));}
  finally{mutating.current=false;setBusy(false);resumeRequests();if(refreshRequests)void reloadRequests();}
 }
 async function loadEarlier(){
  const signal=alive.current?.signal,id=selectedLive.current,first=rowsLive.current[0],view=viewGeneration.current;
  if(!signal||!id||!first||older)return;
  setOlder(true);
  try{
   const page=await api.messages(id,null,first,signal);
   if(!signal.aborted&&selectedLive.current===id&&viewGeneration.current===view){rowsLive.current=mergeDirectMessages(rowsLive.current,page).filter(row=>!confirmedHidden.current.has(row.id));setRows(rowsLive.current);setHasEarlier(page.length===40);}
  }catch(failure){if(!signal.aborted)setError(note(failure));}finally{setOlder(false);}
 }
 function loadOlderInbox(){
  const last=threadPages.current.at(-1);
  if(!last?.last_message_at||reading.current||!moreInbox||pageCursor.current.length>=100)return;
  pageCursor.current=[...pageCursor.current,last];setPageDepth(pageCursor.current.length);setLoading(true);void refresh();
 }
 function loadNewerInbox(){
  if(!pageCursor.current.length||reading.current)return;
  pageCursor.current=pageCursor.current.slice(0,-1);setPageDepth(pageCursor.current.length);setLoading(true);void refresh();
 }
 function choose(id:string){
  if(id&&!threadPages.current.some(row=>row.id===id&&!dmIsSelf(owner,row.peer.id)))return;
  openThread(id);void refresh();
 }
 function edit(body:string){const id=selectedLive.current;if(!id)return;if(nativeTextDrafts)nativeTextDrafts.write(id,body.slice(0,2000));else setDrafts(d=>({...d,[id]:body.slice(0,2000)}));}
 async function send(retry=false){
  if(v2){
   const id=selectedLive.current;if(!id||!thread||thread.id!==id)return;
   if(retry){await retryOutbox(id);return;}
   if(!thread.can_send)return;
   let body:string;try{body=dmMessageBody(readDraft(id));}catch(failure){setError(note(failure));return;}
   const box=outboxRef.current;if(!box||mutating.current)return;
   // While a matching local entry is awaiting delivery, never enqueue the
   // same restored text again. The native draft clears only on receipt.
   if(nativeTextDrafts&&box.list(id).some(entry=>entry.body===body))return;
   mutating.current=true;setBusy(true);
   try{
    await box.enqueue({threadId:id,id:makeId(),body,replyToId:replyTo?.id??null});
    if(outboxRef.current!==box)return;
    setOutboxEntries(box.list());if(selectedLive.current===id)setReplyToState(null);
    if(!nativeTextDrafts)clearDraftFor(id,body);setError("");
    if(online)void flushOutbox();
   }catch(failure){if(outboxRef.current===box)setError(note(failure));}
   finally{mutating.current=false;setBusy(false);}
   return;
  }
  const signal=alive.current?.signal,id=selectedLive.current;
  if(!signal||signal.aborted||mutating.current||!thread?.can_send||id!==thread.id)return;
  const previous=pendingRef.current.get(id);
  if(previous?.status==="failed"&&(!retry||previous.thread!==id))return;
  let body:string;
  try{body=dmMessageBody(retry&&previous?previous.body:readDraft(id));}catch(failure){setError(note(failure));return;}
  const current:Pending={thread:id,id:retry&&previous?previous.id:makeId(),body,status:"sending"};
  pendingRef.current.set(id,current);setPending(value=>({...value,[id]:current}));mutating.current=true;setBusy(true);setError("");
  try{
   const message=await api.send(id,current.id,body,signal);
   if(signal.aborted||message.id!==current.id||message.sender_id!==owner||message.body!==body)throw Error("Delivery couldn’t be confirmed. Retry the same message.");
   pendingRef.current.delete(id);setPending(value=>{const next={...value};delete next[id];return next;});
   clearDraftFor(id,body);
   if(selectedLive.current===id){rowsLive.current=mergeDirectMessages(rowsLive.current,[message]).filter(row=>!confirmedHidden.current.has(row.id));setRows(rowsLive.current);}
   void refresh();
   return true;
  }catch{
   const failed={...current,status:"failed" as const};pendingRef.current.set(id,failed);setPending(value=>({...value,[id]:failed}));
   setError("Message not confirmed. Retry will send the same message, not a duplicate.");
  }finally{mutating.current=false;setBusy(false);}
 }
 async function safety(action:"block"|"report",reason=""){
  const signal=alive.current?.signal,id=selectedLive.current;
  if(!id||!signal||signal.aborted||mutating.current)return false;
  mutating.current=true;setBusy(true);setError("");
  try{
   if(action==="block"){await api.block(id,signal);openThread("");}
   else await api.report(id,reason,signal);
   void refresh();return true;
  }catch(failure){if(!signal.aborted)setError(note(failure));return false;}
  finally{mutating.current=false;setBusy(false);}
 }
 const flushOutbox=useCallback(async()=>{
  const box=outboxRef.current;const signal=alive.current?.signal;if(!v2||!box||!signal||signal.aborted)return;
  await box.flush(async entry=>{
   if(signal.aborted)throw Error("Session ended.");
   const message=await api.send(entry.threadId,entry.id,entry.body,entry.replyToId,signal);
   if(signal.aborted||message.id!==entry.id||message.sender_id!==owner||message.body!==entry.body)throw Error("Delivery couldn’t be confirmed.");clearNativeAfterReceipt(entry.threadId,entry.body);if(!signal.aborted){try{onConfirmedSend?.();}catch{/* Notification offer cannot invalidate delivery. */}}
   if(selectedLive.current===entry.threadId){rowsLive.current=mergeDirectMessages(rowsLive.current,[message]).filter(row=>!confirmedHidden.current.has(row.id));setRows(rowsLive.current);}
  });
  if(outboxRef.current===box)setOutboxEntries(box.list());
 },[api,v2,owner,onConfirmedSend,clearNativeAfterReceipt]);
 useEffect(()=>{
  if(!v2)return;
  let live=true;
  const box=createDmOutbox(kv?createKvOutboxStorage(kv):createMemoryOutboxStorage(),owner);
  void box.load().then(()=>{
   if(!live)return;
   outboxRef.current=box;setOutboxEntries(box.list());void flushOutbox();
  }).catch(failure=>{if(live)setError(note(failure));});
  return ()=>{live=false;if(outboxRef.current===box)outboxRef.current=null;};
 },[v2,kv,owner,flushOutbox]);
 useEffect(()=>{if(v2&&online&&active)void flushOutbox();},[v2,online,active,flushOutbox]);
 useEffect(()=>{if(!v2||!active||!online)return;const signal=alive.current?.signal;if(!signal)return;void api.privacyGet(signal).then(value=>{if(!signal.aborted)setPrivacy(value);}).catch(()=>{});},[v2,active,online,api]);
 async function acceptRequest(item:DirectDmRequest){
  const signal=alive.current?.signal;if(!v2||!signal||signal.aborted||mutating.current)return;
  mutating.current=true;setBusy(true);setRequestError("");
  const resumeRequests=requestQueue.pause(signal);let refreshRequests=false;
  try{
   await api.accept(item.id,signal);if(signal.aborted)return;
   setRequestsV2(list=>list.filter(row=>row.id!==item.id));setRequestCountV2(count=>Math.max(0,count-1));
   const empty:DirectThread={id:item.id,peer:item.peer,last_message_preview:item.preview,last_message_at:item.last_message_at,last_message_sender_id:null,unread_count:0,can_send:true,status:"accepted",pinned:false,pin_rank:null,muted:false,archived:false};
   freshThreadRef.current=empty;setFreshThread(empty);openThread(item.id);refreshRequests=true;void refresh();
  }catch(failure){if(!signal.aborted)setRequestError(note(failure));}
  finally{mutating.current=false;setBusy(false);resumeRequests();if(refreshRequests)void reloadRequestsV2();}
 }
 async function declineRequest(item:DirectDmRequest){
  const signal=alive.current?.signal;if(!v2||!signal||signal.aborted||mutating.current)return;
  mutating.current=true;setBusy(true);setRequestError("");
  const resumeRequests=requestQueue.pause(signal);let refreshRequests=false;
  const snapshot=requestsV2,countSnapshot=requestCountV2;
  setRequestsV2(list=>list.filter(row=>row.id!==item.id));setRequestCountV2(count=>Math.max(0,count-1));
  try{await api.decline(item.id,signal);if(!signal.aborted)refreshRequests=true;}
  catch(failure){if(!signal.aborted){setRequestsV2(snapshot);setRequestCountV2(countSnapshot);setRequestError(note(failure));}}
  finally{mutating.current=false;setBusy(false);resumeRequests();if(refreshRequests)void reloadRequestsV2();}
 }
 async function blockRequest(item:DirectDmRequest){
  const signal=alive.current?.signal;if(!v2||!signal||signal.aborted||mutating.current)return;
  mutating.current=true;setBusy(true);setRequestError("");
  const resumeRequests=requestQueue.pause(signal);let refreshRequests=false;
  try{await api.block(item.id,signal);if(signal.aborted)return;setRequestsV2(list=>list.filter(row=>row.id!==item.id));setRequestCountV2(count=>Math.max(0,count-1));refreshRequests=true;}
  catch(failure){if(!signal.aborted)setRequestError(note(failure));}
  finally{mutating.current=false;setBusy(false);resumeRequests();if(refreshRequests)void reloadRequestsV2();}
 }
 async function setThreadState(id:string,patch:{pinned?:boolean;muted?:boolean;archived?:boolean;hidden?:boolean}){
  const signal=alive.current?.signal;if(!v2||!signal||signal.aborted)return;
  const snapshot=threads;
  setThreads(list=>{
   if(patch.archived||patch.hidden)return list.filter(row=>row.id!==id);
   return list.map(row=>row.id===id?{...row,...patch}:row);
  });
  try{await api.conversationState(id,patch,signal);}
  catch(failure){setThreads(snapshot);if(!signal.aborted)setError(note(failure));}
 }
 async function savePrivacy(patch:Partial<DmPrivacy>){
  const signal=alive.current?.signal;if(!v2||!signal||signal.aborted||!privacy)return;
  const snapshot=privacy;setPrivacy({...privacy,...patch});
  try{setPrivacy(await api.privacySet(patch,signal));}
  catch(failure){setPrivacy(snapshot);if(!signal.aborted)setError(note(failure));}
 }
 async function toggleCheck(message:DirectMessage){
  const signal=alive.current?.signal;if(!v2||!signal||signal.aborted)return;
  const on=!message.checked_by_me,optimistic={...message,checked_by_me:on,check_count:Math.max(0,(message.check_count??0)+(on?1:-1))};
  rowsLive.current=rowsLive.current.map(row=>row.id===message.id?optimistic:row);setRows(rowsLive.current);
  try{const count=await api.check(message.id,on,signal);rowsLive.current=rowsLive.current.map(row=>row.id===message.id?{...row,check_count:count}:row);setRows(rowsLive.current);}
  catch(failure){rowsLive.current=rowsLive.current.map(row=>row.id===message.id?message:row);setRows(rowsLive.current);if(!signal.aborted)setError(note(failure));}
 }
 async function hideMessage(message:DirectMessage){
  const signal=alive.current?.signal,id=selectedLive.current;
  if(!signal||signal.aborted||!active||!online||!id||message.conversation_id!==id||hiding.current||!rowsLive.current.some(row=>row.id===message.id))return false;
  hiding.current=message.id;setHidingMessageId(message.id);setError("");
  try{
   // The installed RPC is per-member only. Never call the hard-delete or Storage API.
   await api.hideMessage(message.id,signal);
   if(signal.aborted)return false;
   confirmedHidden.current.add(message.id);
   if(selectedLive.current===id){
    rowsLive.current=rowsLive.current.filter(row=>row.id!==message.id);setRows(rowsLive.current);
    setReplyToState(current=>current?.id===message.id?null:current);
   }
   return true;
  }catch(failure){if(!signal.aborted&&selectedLive.current===id)setError(note(failure));return false;}
  finally{if(hiding.current===message.id){hiding.current=null;setHidingMessageId(null);}}
 }
 async function reportMessage(message:DirectMessage,reason:string){
  const signal=alive.current?.signal;if(!v2||!signal||signal.aborted)return false;
  try{await api.reportMessage(message.id,reason,signal);return true;}
  catch(failure){if(!signal.aborted)setError(note(failure));return false;}
 }
 function setReplyTo(message:DirectMessage|null){setReplyToState(message);}
 async function retryOutbox(threadId:string){const box=outboxRef.current;const signal=alive.current?.signal;if(!box||!signal||signal.aborted)return;await box.retry(threadId,async entry=>{if(signal.aborted)throw Error("Session ended.");const message=await api.send(entry.threadId,entry.id,entry.body,entry.replyToId,signal);if(signal.aborted||message.id!==entry.id||message.sender_id!==owner||message.body!==entry.body)throw Error("Delivery couldn’t be confirmed.");clearNativeAfterReceipt(entry.threadId,entry.body);if(!signal.aborted){try{onConfirmedSend?.();}catch{/* Notification offer cannot invalidate delivery. */}}if(selectedLive.current===entry.threadId){rowsLive.current=mergeDirectMessages(rowsLive.current,[message]).filter(row=>!confirmedHidden.current.has(row.id));setRows(rowsLive.current);}});if(outboxRef.current===box)setOutboxEntries(box.list());}
 function search(value:string){setPeers([]);setSearching(false);setSearchError("");setQuery(value.slice(0,64));}
 return {requestsV2:active?requestsV2:[],requestCountV2:active?requestCountV2:0,privacy,peerState,replyTo,setReplyTo,entryStatus,outboxEntries,leaveOffIndex,acceptRequest,declineRequest,blockRequest,setThreadState,savePrivacy,toggleCheck,hideMessage,hidingMessageId,reportMessage,retryOutbox,reloadRequestsV2,flushOutbox,requests:active&&online?requests:[],offer:active&&online?offer:null,requestError,requestNotice,reloadRequests,respond,cancelRequest:()=>setOffer(null),sendRequest:()=>offer&&void begin(offer.id,offer,true),threads:online&&active?threads:[],thread,selected,rows:online&&active?rows:[],unread:online&&active?unread:0,moreInbox,olderInbox:pageDepth>0,loadOlderInbox,loadNewerInbox,pending:v2?(outboxEntries.find(entry=>entry.threadId===selected)?{id:outboxEntries.find(entry=>entry.threadId===selected)!.id,body:outboxEntries.find(entry=>entry.threadId===selected)!.body,status:(outboxEntries.find(entry=>entry.threadId===selected)!.state==="failed"?"failed":"sending") as "sending"|"failed",thread:selected}:null):pending[selected]??null,busy,error,loading,draft:nativeTextDrafts?(v2&&outboxEntries.some(entry=>entry.threadId===selected&&entry.body===externalDraft.trim())?"":externalDraft):drafts[selected]??"",clearDraftFor,older,hasEarlier,query,peers:online&&active?peers:[],searching,searchError,search,edit,choose,begin,loadEarlier,send,safety,refresh,refreshActivity};
}
