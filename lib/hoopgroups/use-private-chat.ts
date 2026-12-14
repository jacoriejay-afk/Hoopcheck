type ReactHooks=Pick<typeof import("react"),"useCallback"|"useEffect"|"useRef"|"useState">;
import type { SupabaseClient } from "@supabase/supabase-js";
import {mutatePrivateGroup,readPrivateGroupMembers,readPrivateGroupMessages,readPrivateGroups,type GroupMutation,type GroupMessage} from "./private-chat";

type Inbox=Awaited<ReturnType<typeof readPrivateGroups>>;
type Thread=Awaited<ReturnType<typeof readPrivateGroupMessages>> & {id:string;members:Awaited<ReturnType<typeof readPrivateGroupMembers>>};
type State={owner:string;data:Inbox};
// Each app supplies its own React runtime; Metro never resolves a second
// React copy from the shared repository directory.
export function usePrivateGroupChat(react:ReactHooks,client:SupabaseClient,owner:string,active:boolean,newId:()=>string){
 const {useCallback,useEffect,useRef,useState}=react;
 const [inbox,setInbox]=useState<State|null>(null);
 const [thread,setThread]=useState<Thread|null>(null);
 const [selected,setSelected]=useState<string|null>(null);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const pendingCreateRef=useRef<{name:string;id:string}|null>(null);
 const pendingRef=useRef<{groupId:string;id:string;body:string}|null>(null);
 const lifetimeRef=useRef(0);
 const readRequestRef=useRef<AbortController|null>(null);
 const writeRequestRef=useRef<AbortController|null>(null);
 const changeSelection=(id:string|null)=>{readRequestRef.current?.abort();setThread(null);setError("");setNotice("");setSelected(id);};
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
   const [page,members]=await Promise.all([readPrivateGroupMessages(client,owner,groupId,before,c.signal),readPrivateGroupMembers(client,owner,groupId,c.signal)]);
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
 },[active,owner,client,selected]);
 useEffect(()=>{
  if(!active||!owner)return;
  void refresh();
  const poll=setInterval(()=>void refresh(selected,null,true),15_000);
  return ()=>{clearInterval(poll);readRequestRef.current?.abort();readRequestRef.current=null;};
 },[active,owner,refresh,selected]);
 useEffect(()=>{
  if(active&&owner)return;
  lifetimeRef.current++;
  readRequestRef.current?.abort();readRequestRef.current=null;writeRequestRef.current?.abort();writeRequestRef.current=null;
  setInbox(null);setThread(null);setSelected(null);setBusy(false);setLoading(false);setNotice("");setError("");
 },[active,owner]);
 useEffect(()=>()=>{lifetimeRef.current++;readRequestRef.current?.abort();writeRequestRef.current?.abort();},[]);
 async function action(change:GroupMutation){
  if(!owner||!active||writeRequestRef.current)return false;
  if(change.kind==="send"&&pendingRef.current&&(pendingRef.current.groupId!==change.groupId||pendingRef.current.body!==change.body.trim())){
   setError("Confirm the previous message first. Restore its original text and retry in the same group.");return false;
  }
  readRequestRef.current?.abort();readRequestRef.current=null;
  const c=new AbortController(),rev=lifetimeRef.current;writeRequestRef.current=c;
  const timer=setTimeout(()=>c.abort(),12_000);setBusy(true);setError("");setNotice("");
  const current=()=>rev===lifetimeRef.current&&writeRequestRef.current===c;
  try{
   const done=await mutatePrivateGroup(client,owner,change,c.signal);
   if(!current()||c.signal.aborted)return false;
   if(change.kind==="send")pendingRef.current=null;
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
  const saved=pendingRef.current;
  if(saved&&(saved.groupId!==selected||saved.body!==body.trim())){setError("Confirm the previous message first. Restore its original text and retry in the same group.");return Promise.resolve(false);}
  const next=saved??{groupId:selected,id:newId(),body:body.trim()};pendingRef.current=next;
  return action({kind:"send",groupId:selected,messageId:next.id,body:next.body});
 }
 function readLoaded(messages:GroupMessage[]){const last=messages.at(-1);if(last&&selected)return action({kind:"read",groupId:selected,messageId:last.id});}
 return {inbox:active&&inbox?.owner===owner?inbox.data:null,thread:active&&thread?.id===selected?thread:null,selected:active?selected:null,changeSelection,refresh,action,create,send,readLoaded,loading,busy,error,notice};
}
