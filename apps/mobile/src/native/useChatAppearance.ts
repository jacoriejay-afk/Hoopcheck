import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";
import { chatAppearanceKey, defaultChatAppearance, readChatAppearance, type ChatAppearance } from "./chatAppearance";

export function useChatAppearance(owner: string | undefined | null, thread: string | undefined | null) {
  const key=chatAppearanceKey(owner,thread);
  const [state,setState]=useState<{key:string;value:ChatAppearance;error?:boolean}|null>(null);
  const queue=useRef<Promise<unknown>>(Promise.resolve());
  const revision=useRef(0);
  useEffect(()=>{
    if(!key)return;
    let active=true;
    const pending=queue.current.catch(()=>{});
    void pending.then(()=>AsyncStorage.getItem(key)).then(raw=>{
      if(active)setState({key,value:readChatAppearance(raw)});
    }).catch(()=>{if(active)setState({key,value:defaultChatAppearance,error:true});});
    return()=>{active=false;};
  },[key]);
  const current=state?.key===key?state:null;
  function save(value:ChatAppearance) {
    if(!key||!current)return;
    const rev=++revision.current;
    setState({key,value});
    queue.current=queue.current.catch(()=>{}).then(()=>AsyncStorage.setItem(key,JSON.stringify(value))).catch(()=>{
      if(rev===revision.current)setState(previous=>previous?.key===key?{...previous,error:true}:previous);
    });
  }
  return {appearance:current?.value??defaultChatAppearance,ready:Boolean(current),error:current?.error===true,save};
}
