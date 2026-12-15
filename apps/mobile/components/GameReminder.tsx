import {useCallback,useEffect,useRef,useState} from "react";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {gameReminderCopy} from "../src/native/gameReminderCopy";
import {supabase} from "../src/lib/supabase";
import {gameReminder} from "../src/native/gameReminder";
import {Button} from "../src/primitives";

type State="loading"|"unknown"|"saved"|"unsaved";
export function GameReminder({owner,gameId,scheduledAt}:{owner:string;gameId:string;scheduledAt:string}){
 const {language}=useNativeLanguage();
 const [add,remove,checking,retry]=gameReminderCopy[language];
 const [state,setState]=useState<State>("loading");
 const operation=useRef<AbortController|null>(null);
 const run=useCallback(async(action:"read"|"set"|"remove")=>{
  if(operation.current)return;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  operation.current=controller;setState("loading");
  try{
   const saved=await gameReminder(supabase,owner,gameId,action,controller.signal,()=>Date.parse(scheduledAt)>Date.now());
   if(operation.current===controller)setState(saved?"saved":"unsaved");
  }catch{
   if(operation.current===controller)setState("unknown");
  }finally{
   clearTimeout(timer);
   if(operation.current===controller)operation.current=null;
  }
 },[owner,gameId,scheduledAt]);
 useEffect(()=>{
  void run("read");
  return()=>{const pending=operation.current;operation.current=null;pending?.abort();};
 },[run]);
 return <Button secondary disabled={state==="loading"} onPress={()=>void run(state==="saved"?"remove":state==="unsaved"?"set":"read")}>
  {state==="saved"?remove:state==="unsaved"?add:state==="unknown"?retry:checking}
 </Button>;
}
