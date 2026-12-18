import {useEffect,useState} from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {tagId,type PostCollaborator} from "../../../../lib/hoopfeed/identity-tag-contract.ts";
import {readPostCollaborators} from "./identityTags.ts";
import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";

const empty:Readonly<Record<string,readonly string[]>>={};
export function feedCoauthorPostIds(posts:readonly string[]){
 return [...new Set(posts.filter(id=>tagId(id)))].slice(0,100);
}
export function useFeedCoauthors(client:SupabaseClient,origin:string,owner:string|undefined,scope:string,
 enabled:boolean,posts:readonly string[],revision:number,request?:NativeJsonFetch){
 const ids=enabled&&owner?feedCoauthorPostIds(posts).join(","):"";
 const [authVersion,bumpAuth]=useState(0);
 const key=ids?JSON.stringify([owner,scope,ids,revision,authVersion]):"";
 const [priorKey,setPriorKey]=useState(key);
 const [result,setResult]=useState<{key:string;byPost:Readonly<Record<string,readonly string[]>>}|null>(null);
 if(priorKey!==key){setPriorKey(key);setResult(null);}
 useEffect(()=>{
  if(!enabled||!owner)return;
  const sub=client.auth.onAuthStateChange((event: string)=>{
   if(event!=="INITIAL_SESSION")bumpAuth(old=>old+1);
  });
  return()=>sub.data.subscription.unsubscribe();
 },[client,enabled,owner]);
 useEffect(()=>{
  if(!key||!owner)return;
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),10_000);
  const requested=ids.split(",");
  void (async()=>{
   const credits:PostCollaborator[]=[];
   for(let index=0;index<requested.length;index+=25){
    if(controller.signal.aborted)return;
    credits.push(...await readPostCollaborators(client,origin,owner,controller.signal,requested.slice(index,index+25),request));
   }
   if(!controller.signal.aborted){
    const byPost:Record<string,string[]>={};
    for(const credit of credits)(byPost[credit.post_id]??=[]).push(credit.username);
    setResult({key,byPost});
   }
  })().catch(()=>{}).finally(()=>clearTimeout(timer));
  return()=>{controller.abort();clearTimeout(timer);};
 },[client,origin,owner,key,ids,request]);
 return key&&result?.key===key?result.byPost:empty;
}
