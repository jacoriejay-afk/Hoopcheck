import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type Mailbox={pins:string[];archived:string[]};
const empty:Mailbox={pins:[],archived:[]};
function read(raw:string|null):Mailbox{
  try {
    const data=JSON.parse(raw??"null");
    const list=(items:unknown)=>Array.isArray(items)?[...new Set(items.filter((id):id is string=>typeof id==="string"&&uuid.test(id)))].slice(0,250):[];
    const archived=list(data?.archived);
    return {archived,pins:list(data?.pins).filter(id=>!archived.includes(id))};
  } catch {return empty;}
}
export function useHoopChatMailbox(owner:string){
  const key=uuid.test(owner)?`hoopcheck:chat-mailbox:v1:${owner}`:null;
  const [state,setState]=useState<{key:string;mailbox:Mailbox;error:boolean}|null>(null);
  const queue=useRef<Promise<unknown>>(Promise.resolve());
  const live=useRef<string|null>(null);
  useEffect(()=>{
    live.current=key;
    if(!key)return;
    let active=true;
    queue.current.catch(()=>{}).then(()=>AsyncStorage.getItem(key)).then(raw=>{
      if(active)setState({key,mailbox:read(raw),error:false});
    }).catch(()=>{if(active)setState({key,mailbox:empty,error:true});});
    return ()=>{active=false;live.current=null;};
  },[key]);
  const current=key&&state?.key===key?state:null;
  function change(id:string,action:"pin"|"archive"){
    if(!key||!current||live.current!==key||!uuid.test(id))return;
    queue.current=queue.current.catch(()=>{}).then(async()=>{
      if(live.current!==key)return;
      const before=read(await AsyncStorage.getItem(key));
      if(live.current!==key)return;
      const toggle=(items:string[])=>items.includes(id)?items.filter(item=>item!==id):[id,...items].slice(0,250);
      const next=action==="archive"?{archived:toggle(before.archived),pins:before.pins.filter(item=>item!==id)}
        :before.archived.includes(id)?before:{...before,pins:toggle(before.pins)};
      await AsyncStorage.setItem(key,JSON.stringify(next));
      if(live.current===key)setState({key,mailbox:next,error:false});
    }).catch(()=>{if(live.current===key)setState(previous=>previous?.key===key?{...previous,error:true}:previous);});
  }
  return {ready:Boolean(current),mailbox:current?.mailbox??empty,error:current?.error===true,change};
}
