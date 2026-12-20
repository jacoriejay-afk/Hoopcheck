import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {directMessagesClient} from "./dm1-client";
import {dmId,dmIsSelf,dmMessageBody,mergeDirectMessages,type DirectCursor,type DirectEntry,type DirectMessage,type DirectPeer,type DirectRequest,type DirectThread} from "./dm1-contract";
type Pending=Pick<DirectMessage,"id"|"body"> & {status:"sending"|"failed";thread:string};
type ControllerArgs={client:SupabaseClient;owner:string;online:boolean;active:boolean;requestsEnabled?:boolean;makeId:()=>string;legacy:(id:string)=>void};
const note=(error:unknown)=>error instanceof Error?error.message:"Direct messages could not be reached. Try again.";

/** Caller must key this view to its authenticated account; nothing persists to disk. */
export function useDirectMessages({client,owner,online,active,requestsEnabled=false,makeId,legacy}:ControllerArgs){
 const api=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 const [threads,setThreads]=useState<DirectThread[]>([]),[selected,setSelected]=useState("");
 const [rows,setRows]=useState<DirectMessage[]>([]),[older,setOlder]=useState(false),[hasEarlier,setHasEarlier]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [unread,setUnread]=useState(0),[moreInbox,setMoreInbox]=useState(false),[pageDepth,setPageDepth]=useState(0);
 const [freshThread,setFreshThread]=useState<DirectThread|null>(null);
 const freshThreadRef=useRef<DirectThread|null>(null),pageCursor=useRef<{last_message_at:string|null;id:string}[]>([]),threadPages=useRef<DirectThread[]>([]);
 const [drafts,setDrafts]=useState<Record<string,string>>({}),[pending,setPending]=useState<Record<string,Pending>>({});
 const [requests,setRequests]=useState<DirectRequest[]>([]),[requestError,setRequestError]=useState("");
 const [offer,setOffer]=useState<DirectPeer|null>(null),[requestNotice,setRequestNotice]=useState("");
 const [query,setQuery]=useState(""),[peers,setPeers]=useState<DirectPeer[]>([]),[searching,setSearching]=useState(false),[searchError,setSearchError]=useState("");
 const alive=useRef<AbortController|null>(null),rowsLive=useRef<DirectMessage[]>([]),selectedLive=useRef(""),reading=useRef(false),rerun=useRef(false),mutating=useRef(false),seen=useRef("");
 const pendingRef=useRef(new Map<string,Pending>());
 const serverCursor=useRef<DirectCursor|null>(null),viewGeneration=useRef(0);
 const thread=threads.find(r=>r.id===selected)??(freshThread?.id===selected?freshThread:undefined);
 const openThread=useCallback((id:string)=>{
  viewGeneration.current++;serverCursor.current=null;selectedLive.current=id;setSelected(id);rowsLive.current=[];setRows([]);setHasEarlier(false);seen.current="";setError("");
 },[]);
 const refresh=useCallback(async function refresh(){
  const signal=alive.current?.signal;if(!signal||signal.aborted)return;
  if(reading.current){rerun.current=true;return;}
  reading.current=true;
  try{
   const [inbox,count]=await Promise.all([api.inbox(signal,pageCursor.current.at(-1)),api.unread(signal).catch(()=>null)]);
   if(signal.aborted)return;
   threadPages.current=inbox;
   setThreads(inbox);setMoreInbox(inbox.length===30);if(count!==null)setUnread(count);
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
   rowsLive.current=mergeDirectMessages(rowsLive.current,next);
   setRows(rowsLive.current);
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
 },[api,openThread,owner]);
 useEffect(()=>{
  if(!active||!online||!dmId(owner))return;
  const controller=new AbortController();alive.current=controller;
  void refresh();
  const topic=client.channel("hoop-dm1:"+owner)
   .on("postgres_changes",{event:"*",schema:"public",table:"hoop_dm_signals",filter:"member_id=eq."+owner},()=>{void refresh();})
   .subscribe(status=>{if(status==="SUBSCRIBED")void refresh();});
  const timer=setInterval(()=>void refresh(),20000);
  return ()=>{controller.abort();clearInterval(timer);void client.removeChannel(topic);if(alive.current===controller)alive.current=null;};
 },[active,online,owner,refresh,client]);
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

 const reloadRequests=useCallback(async()=> {
  const signal=alive.current?.signal;if(!requestsEnabled||!signal||signal.aborted)return;
  try{const list=await api.requests(signal);if(!signal.aborted){setRequests(list);setRequestError("");}}
  catch(failure){if(!signal.aborted){setRequests([]);setRequestError(note(failure));}}
 },[api,requestsEnabled]);
 useEffect(()=>{
  if(!active||!online||!requestsEnabled){setRequests([]);setOffer(null);setRequestNotice("");setRequestError("");return;}
  void reloadRequests();
  const t=setInterval(()=>void reloadRequests(),20000);
  return()=>clearInterval(t);
 },[active,online,requestsEnabled,reloadRequests]);
 const enter=useCallback((result:DirectEntry,label:DirectPeer)=>{
   if(dmIsSelf(owner,result.member)||dmIsSelf(owner,label.id))return;
   if(result.kind==="legacy"){legacy(result.id);return;}
   const empty:DirectThread={id:result.id,peer:label,last_message_preview:null,last_message_at:null,unread_count:0,can_send:true};
   freshThreadRef.current=empty;setFreshThread(empty);
   pageCursor.current=[];setPageDepth(0);openThread(result.id);setQuery("");setPeers([]);setOffer(null);void refresh();
 },[legacy,openThread,owner,refresh]);
 const begin=useCallback(async(peer:string,label?:DirectPeer,send=false)=>{
  const signal=alive.current?.signal;
  if(!dmId(peer)||dmIsSelf(owner,peer)||!signal||signal.aborted||mutating.current)return;
  const member=label?.id===peer?label:{id:peer,display_name:"HoopCheck member",avatar_url:null};
  mutating.current=true;setBusy(true);setError("");setOffer(null);setRequestNotice("");
  try{
   const result=requestsEnabled?await api.request(peer,send,signal):await api.begin(peer,signal);
   if(signal.aborted||result.member!==peer)return;
   switch(result.kind){
    case "direct":case "legacy":enter(result,member);break;
    case "available":setOffer(member);break;
    case "incoming":setRequestNotice("They sent you a request. Open Requests to respond.");void reloadRequests();break;
    case "sent":setRequestNotice("Waiting for them to accept your request.");void reloadRequests();break;
    default:setRequestNotice("A new request isn’t available for this member.");
   }
  }catch(failure){if(!signal.aborted)setError(note(failure));}
  finally{mutating.current=false;setBusy(false);}
 },[api,enter,owner,reloadRequests,requestsEnabled]);
 async function respond(request:DirectRequest,action:"accept"|"decline"|"block"){
  const signal=alive.current?.signal;
  if(!requestsEnabled||!signal||signal.aborted||mutating.current||request.direction!=="incoming"||dmIsSelf(owner,request.member))return;
  mutating.current=true;setBusy(true);setRequestError("");setRequestNotice("");
  try {
   const result=await api.respond(request.id,action,signal);
   if(signal.aborted||result.member!==request.member)return;
   if(action==="accept"&&(result.kind==="direct"||result.kind==="legacy"))enter(result,{id:request.member,display_name:request.displayName,avatar_url:null});
   else if(action==="decline"&&result.kind==="declined")setRequestNotice("Request declined.");
   else if(action==="block"&&result.kind==="blocked")setRequestNotice("Member blocked.");
   else throw Error("Your response couldn’t be confirmed. Refresh before retrying.");
   void reloadRequests();
  }catch(failure){if(!signal.aborted)setRequestError(note(failure));}
  finally{mutating.current=false;setBusy(false);}
 }
 async function loadEarlier(){
  const signal=alive.current?.signal,id=selectedLive.current,first=rowsLive.current[0];
  if(!signal||!id||!first||older)return;
  setOlder(true);
  try{
   const page=await api.messages(id,null,first,signal);
   if(!signal.aborted&&selectedLive.current===id){rowsLive.current=mergeDirectMessages(rowsLive.current,page);setRows(rowsLive.current);setHasEarlier(page.length===40);}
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
 function edit(body:string){if(selectedLive.current)setDrafts(d=>({...d,[selectedLive.current]:body.slice(0,2000)}));}
 async function send(retry=false){
  const signal=alive.current?.signal,id=selectedLive.current;
  if(!signal||signal.aborted||mutating.current||!thread?.can_send||id!==thread.id)return;
  const previous=pendingRef.current.get(id);
  if(previous?.status==="failed"&&(!retry||previous.thread!==id))return;
  let body:string;
  try{body=dmMessageBody(retry&&previous?previous.body:drafts[id]??"");}catch(failure){setError(note(failure));return;}
  const current:Pending={thread:id,id:retry&&previous?previous.id:makeId(),body,status:"sending"};
  pendingRef.current.set(id,current);setPending(value=>({...value,[id]:current}));mutating.current=true;setBusy(true);setError("");
  try{
   const message=await api.send(id,current.id,body,signal);
   if(signal.aborted||message.id!==current.id||message.sender_id!==owner||message.body!==body)throw Error("Delivery couldn’t be confirmed. Retry the same message.");
   pendingRef.current.delete(id);setPending(value=>{const next={...value};delete next[id];return next;});
   setDrafts(value=>({...value,[id]:value[id]?.trim()===body?"":value[id]}));
   if(selectedLive.current===id){rowsLive.current=mergeDirectMessages(rowsLive.current,[message]);setRows(rowsLive.current);}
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
 function search(value:string){setPeers([]);setSearching(false);setSearchError("");setQuery(value.slice(0,64));}
 return {requests:active&&online?requests:[],offer:active&&online?offer:null,requestError,requestNotice,reloadRequests,respond,cancelRequest:()=>setOffer(null),sendRequest:()=>offer&&void begin(offer.id,offer,true),threads:online&&active?threads:[],thread,selected,rows:online&&active?rows:[],unread:online&&active?unread:0,moreInbox,olderInbox:pageDepth>0,loadOlderInbox,loadNewerInbox,pending:pending[selected]??null,busy,error,loading,draft:drafts[selected]??"",older,hasEarlier,query,peers:online&&active?peers:[],searching,searchError,search,edit,choose,begin,loadEarlier,send,safety,refresh};
}
