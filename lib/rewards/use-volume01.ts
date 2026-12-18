import {useCallback,useEffect,useRef,useState} from "react";
import {ownerRewards,publicRewards,type ReadSession} from "./client";
import type {Display,RewardAction,RewardsState} from "./volume01";
type Args={enabled:boolean;endpoint:string;owner:string|null;active:boolean;getSession:ReadSession};
type Snapshot={owner:string;state:RewardsState|null;busy:boolean;error:boolean};
export function useVolume01({enabled,endpoint,owner,active,getSession}:Args){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const flight=useRef<AbortController|null>(null);
 const run=useCallback(async(action?:RewardAction)=>{
  if(!enabled||!owner||!active||flight.current)return false;
  const controller=new AbortController();flight.current=controller;
  const timeout=setTimeout(()=>controller.abort(),10000);
  setSnapshot(s=>({owner,state:s?.owner===owner?s.state:null,busy:true,error:false}));
  try{
   const state=await ownerRewards({endpoint,owner,action,signal:controller.signal,getSession});
   if(flight.current!==controller||controller.signal.aborted)return false;
   setSnapshot({owner,state,busy:false,error:false});return true;
  }catch{
   if(flight.current===controller)setSnapshot(s=>({owner,state:s?.owner===owner?s.state:null,busy:false,error:true}));
   return false;
  }finally{clearTimeout(timeout);if(flight.current===controller)flight.current=null;}
 },[enabled,endpoint,owner,active,getSession]);
 useEffect(()=>{
  setSnapshot(null);
  if(enabled&&owner&&active)void run();
  return ()=>{flight.current?.abort();flight.current=null;};
 },[enabled,owner,active,run]);
 const visible=enabled&&active&&snapshot?.owner===owner?snapshot:null;
 return {state:visible?.state??null,busy:visible?.busy??false,error:visible?.error??false,run};
}
export function useVolume01Display({enabled,endpoint,owner,active,getSession,profile}:Args&{profile:string}){
 const [state,setState]=useState<{key:string;display:Display|null}|null>(null);
 const key=owner+":"+profile;
 useEffect(()=>{
  setState(null);
  if(!enabled||!owner||!active)return;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  void publicRewards({endpoint,owner,profile,signal:controller.signal,getSession}).then(display=>{
   if(!controller.signal.aborted)setState({key,display});
  }).catch(()=>{}).finally(()=>clearTimeout(timeout));
  return ()=>{controller.abort();clearTimeout(timeout);};
 },[enabled,endpoint,owner,profile,active,getSession,key]);
 return enabled&&active&&state?.key===key?state.display:null;
}
