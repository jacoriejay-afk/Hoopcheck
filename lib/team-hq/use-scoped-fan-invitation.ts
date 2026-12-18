import {useLayoutEffect,useMemo,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createGroupCreditCommandClient,createGroupCreditInboxClient,type FanPostScope,type PendingCredit} from "../hoopgroups/group-credit-command.mjs";

type ViewState={kind:"idle"|"busy"|"empty"|"error"|"accepted"|"declined"}|{kind:"pending";invite:PendingCredit};
type CreditFetch=(url:string,init:{method:"GET"|"POST";headers:Record<string,string>;signal:AbortSignal;body?:string;cache:"no-store";redirect:"error";credentials:"omit"})=>Promise<Pick<Response,"ok"|"redirected"|"url"|"json">>;

export function useScopedFanInvitation(client:SupabaseClient,{owner,view,active,accepted,request}:{
 owner:string;view:FanPostScope;active:boolean;accepted:boolean;request?:CreditFetch;
}){
 const [result,setResult]=useState<{scope:string|null;status:ViewState}>({scope:null,status:{kind:"idle"}});
 const running=useRef<AbortController|null>(null);
 const bound=useRef<string|null>(null);
 const scope=active&&accepted?[owner,view.directory,view.clubId,view.groupId,view.postId].join(":"):null;
 const status:ViewState=scope&&result.scope===scope?result.status:{kind:"idle"};
 const setStatus=(next:ViewState)=>setResult({scope,status:next});
 // Abort and clear at the committed scope boundary. The render never reads refs.
 useLayoutEffect(()=>{
  bound.current=scope; setResult({scope,status:{kind:"idle"}});
  if(!scope)return;
  const {data:{subscription}}=client.auth.onAuthStateChange((event)=>{
   if(event==="INITIAL_SESSION")return;
   running.current?.abort();running.current=null;
   setResult({scope,status:{kind:"idle"}});
  });
  return ()=>{bound.current=null;running.current?.abort();running.current=null;subscription.unsubscribe();};
 },[client,scope]);
 const transport=useMemo(()=>{
  const readSession=async()=>{
   const {data,error}=await client.auth.getSession();
   return !error&&data.session?{userId:data.session.user.id,accessToken:data.session.access_token}:null;
  };
  return {
   read:createGroupCreditInboxClient({accepted,request,readSession}),
   change:createGroupCreditCommandClient({accepted,request,readSession}),
  };
 },[accepted,client,request]);
 async function run(action?:"accept"|"decline"){
  if(!scope||scope!==bound.current||running.current)return;
  const invite=action&&status.kind==="pending"?status.invite:null;
  if(action&&(!invite||Date.parse(invite.expiresAt)<=Date.now())){setStatus({kind:"error"});return;}
  const controller=new AbortController();
  running.current=controller;setStatus({kind:"busy"});
  const live=()=>scope===bound.current&&running.current===controller&&!controller.signal.aborted;
  const options={surface:"fan" as const,view,owner,active:live,signal:controller.signal};
  try{
   if(action&&invite){
    await transport.change({...options,command:{...view,action,inviteToken:invite.inviteToken}});
    if(live())setStatus({kind:action==="accept"?"accepted":"declined"});
   }else{
    const pending=await transport.read(options);
    if(live())setStatus(pending[0]?{kind:"pending",invite:pending[0]}:{kind:"empty"});
   }
  }catch{
   // Never show stale nonces or silently retry a mutation. Recover via a new read.
   if(live())setStatus({kind:"error"});
  }finally{if(running.current===controller)running.current=null;}
 }
 return {status,run};
}
