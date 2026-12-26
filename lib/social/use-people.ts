import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {peopleQuery,peoplePageSize,peopleMaxOffset,peopleUuid,type PeopleSearch,type PersonCard} from "./people-contract.ts";
import {readPeopleDiscovery,emptyPeopleResult as empty,type PeopleRequestKind as Kind,type PeopleResult as Result} from "./people-client.ts";
function usePeopleRpc(client:SupabaseClient,kind:Kind,owner:string|null|undefined,input:string,offset:number,enabled:boolean,project:string|undefined){
 const eligible=Boolean(enabled&&owner&&peopleUuid.test(owner)&&input);
 const key=JSON.stringify([kind,owner,input,offset,eligible,project]);
 const [snapshot,setSnapshot]=useState<{key:string;result:Result}|null>(null);
 const [revision,setRevision]=useState(0);
 const refresh=useCallback(()=>{setSnapshot(null);setRevision(x=>x+1);},[]);
 useEffect(()=>{
  setSnapshot(null);
  if(!eligible||!owner)return;
  let alive=true;
  const controller=new AbortController(),signal=controller.signal;
  const {data}=client.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   controller.abort();
   if(alive){setSnapshot(null);setRevision(x=>x+1);}
  });
  const timeout=setTimeout(()=>{
   controller.abort();if(alive)setSnapshot({key,result:empty(kind)});
  },12000);
  const timer=setTimeout(()=>{
   void readPeopleDiscovery(client,kind,owner,input,offset,project,signal).then(result=>{
    if(alive&&!signal.aborted)setSnapshot({key,result});
   }).finally(()=>clearTimeout(timeout));
  },kind==="search"?220:0);
  return()=>{alive=false;controller.abort();clearTimeout(timer);clearTimeout(timeout);data.subscription.unsubscribe();};
 },[client,eligible,kind,owner,input,offset,project,key,revision]);
 return {result:eligible&&snapshot?.key===key?snapshot.result:null,loading:eligible&&snapshot?.key!==key,refresh};
}
export function usePeopleSearch(client:SupabaseClient,owner:string|null|undefined,input:string,enabled:boolean,project:string|undefined){
 const term=peopleQuery(input)??"";
 const [page,setPage]=useState({key:"",offset:0});
 const key=JSON.stringify([owner,term,enabled,project]);
 const offset=page.key===key?page.offset:0;
 const request=usePeopleRpc(client,"search",owner,term,offset,enabled,project);
 const result=request.result as PeopleSearch|null;
 const changePage=(next:number)=>{
  if(Number.isInteger(next)&&next>=0&&next<=peopleMaxOffset){setPage({key,offset:next});}
 };
 return {...request,result,offset,active:Boolean(enabled&&owner&&term),previous:()=>changePage(Math.max(0,offset-peoplePageSize)),next:()=>{if(result?.status==="ok"&&result.has_more)changePage(offset+peoplePageSize);}};
}
export function usePersonCard(client:SupabaseClient,owner:string|null|undefined,target:string,enabled:boolean,project:string|undefined){
 const request=usePeopleRpc(client,"profile",owner,peopleUuid.test(target)?target:"",0,enabled,project);
 return {...request,result:request.result as PersonCard|null};
}
