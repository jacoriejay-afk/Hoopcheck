import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {peopleUuid,type PeoplePublicConsent} from "./people-contract.ts";
import {readPeoplePublicConsent} from "./people-client.ts";

type Scope={run:number;key:string;controller:AbortController;write:boolean};
/** Local-only consent view, exact signed owner/focus scope. No optimistic
 * mode switch or mutation retry. A lost receipt triggers at most one read. */
export function usePeoplePublicConsent(client:SupabaseClient,owner:string|null|undefined,enabled:boolean){
 const eligible=Boolean(enabled&&owner&&peopleUuid.test(owner));
 const key=JSON.stringify([owner,eligible]);
 const [snapshot,setSnapshot]=useState<{run:number;key:string;result:PeoplePublicConsent}|null>(null);
 const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const seq=useRef(0),scope=useRef<Scope|null>(null),committedKey=useRef<string|null>(null);
 // Fence the last committed owner/eligibility before passive effects or
 // retained confirmation handlers can observe a replaced/unmounted scope.
 // Do not mutate refs in render: React may abandon that render.
 useLayoutEffect(()=>{
  committedKey.current=key;
  return()=>{
   committedKey.current=null;
   const current=scope.current;
   if(current?.key===key){current.controller.abort();scope.current=null;}
  };
 },[client,key]);
 const refresh=useCallback(()=>{scope.current?.controller.abort();scope.current=null;setSnapshot(null);setRevision(x=>x+1);},[]);
 useEffect(()=>{
  setSnapshot(null);setBusy(false);setFailed(false);
  if(!eligible||!owner)return;
  const controller=new AbortController(),run=++seq.current,current={run,key,controller,write:false};
  scope.current=current;
  const valid=()=>scope.current===current&&committedKey.current===key&&!current.controller.signal.aborted;
  const {data}=client.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION"&&scope.current===current)refresh();});
  const timeout=setTimeout(()=>{if(valid()){controller.abort();setSnapshot({run,key,result:{status:"unavailable"}});}},12000);
  const timer=setTimeout(()=>{
   void readPeoplePublicConsent(client,owner,false,controller.signal).then(result=>{
    if(valid())setSnapshot({run,key,result});
   }).finally(()=>clearTimeout(timeout));
  },0);
  return()=>{current.controller.abort();if(scope.current===current)scope.current=null;clearTimeout(timer);clearTimeout(timeout);data.subscription.unsubscribe();};
 },[client,owner,eligible,key,revision,refresh]);
 const result=eligible&&snapshot?.key===key?snapshot.result:null;
 const confirm=async()=>{
  const current=scope.current;
  if(!eligible||!owner||committedKey.current!==key||!current||current.key!==key||current.run!==snapshot?.run||current.controller.signal.aborted||current.write
   ||result?.status!=="ok"||!result.needs_confirmation)return;
  current.write=true;setBusy(true);setFailed(false);
  const bounded=async(confirmChoice:boolean,controller:AbortController):Promise<PeoplePublicConsent>=>{
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{return await Promise.race([readPeoplePublicConsent(client,owner,confirmChoice,controller.signal),
    new Promise<PeoplePublicConsent>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve({status:"unavailable"});},12000);})]);
   }finally{if(timer)clearTimeout(timer);}
  };
  try{
   const receipt=await bounded(true,current.controller);
   if(scope.current!==current||committedKey.current!==key)return;
   if(!current.controller.signal.aborted&&receipt.status==="ok"){
    setSnapshot({run:current.run,key,result:receipt});return;
   }
   // Never resend a possibly committed selection. One fresh read of actual
   // state, on an error-reporting view, lets the owner choose again if needed.
   setFailed(true);
   const readController=new AbortController();
   current.controller=readController;
   const next=await bounded(false,readController);
   if(scope.current===current&&committedKey.current===key)setSnapshot({run:current.run,key,result:next});
  }finally{
   current.write=false;if(scope.current===current&&committedKey.current===key)setBusy(false);
  }
 };
 return {result,busy:eligible&&busy,failed:eligible&&failed,refresh,confirm};
}
