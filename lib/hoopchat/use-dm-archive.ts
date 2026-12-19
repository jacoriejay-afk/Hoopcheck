import {useEffect,useMemo,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {directMessagesClient} from "./dm1-client";
import type {DirectArchiveThread,DirectMessage} from "./dm1-contract";

// Mounted only for the verified, active account's inbox. No polling or persistence.
export function useDmArchive(client:SupabaseClient,owner:string){
 const api=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 const [opened,setOpened]=useState(false),[selected,setSelected]=useState<DirectArchiveThread|null>(null);
 const [threads,setThreads]=useState<DirectArchiveThread[]>([]),[messages,setMessages]=useState<DirectMessage[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[api]);
 function reset(){pending.current?.abort();pending.current=null;setThreads([]);setMessages([]);setSelected(null);setOpened(false);setError("");setBusy(false);}
 async function inbox(older=false){
  if(pending.current)return;
  setOpened(true);setSelected(null);setMessages([]);setError("");setBusy(true);
  const controller=new AbortController();pending.current=controller;
  try{const rows=await api.archiveInbox(controller.signal,older?threads.at(-1):undefined);if(!controller.signal.aborted)setThreads(rows);}
  catch{if(!controller.signal.aborted){setThreads([]);setError("Your sent-message archive could not be reached. Try again.");}}
  finally{if(pending.current===controller){pending.current=null;setBusy(false);}}
 }
 async function history(thread:DirectArchiveThread,older=false){
  if(pending.current)return;
  setSelected(thread);setError("");setBusy(true);
  const before=older?messages.at(-1)??null:null;
  setMessages([]);
  const controller=new AbortController();pending.current=controller;
  try{const rows=await api.archiveMessages(thread.id,before,controller.signal);if(!controller.signal.aborted)setMessages(rows);}
  catch{if(!controller.signal.aborted)setError("Your sent messages could not be reached. Try again.");}
  finally{if(pending.current===controller){pending.current=null;setBusy(false);}}
 }
 return {opened,selected,threads,messages,busy,error,reset,inbox,history};
}
