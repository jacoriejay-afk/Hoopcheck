import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {readGroupDirectoryPage} from "./groupDirectoryPage";
import {sameAuthSessionToken} from "../../../../lib/auth/mfa-core";
import {rankSearch} from "../../../../lib/directory/search-relevance";
type Match={slug:string;name:string;category:string};
const empty:Match[]=[];
/** Existing authenticated directory only. No private content, channel previews, or persistent cache. */
export function useGlobalGroupSearch(client:SupabaseClient,owner:string|undefined|null,query:string,enabled:boolean){
 const term=query.trim().slice(0,80);
 const allowed=Boolean(enabled&&owner&&term.length>=2&&!term.startsWith("@")&&!term.startsWith("#"));
 const [snapshot,setSnapshot]=useState<{owner:string;term:string;rows:Match[]}|null>(null);
 useEffect(()=>{
  setSnapshot(null);
  if(!allowed||!owner)return;
  const controller=new AbortController(),signal=controller.signal;
  const deadline=setTimeout(()=>controller.abort(),8000);
  const timer=setTimeout(()=>{void (async()=>{
    const {data,error}=await client.auth.getSession();
    if(error||signal.aborted||data.session?.user.id!==owner)return;
    const token=data.session.access_token;
    const bearer="Bearer "+token;
    const result=await readGroupDirectoryPage(client,owner,bearer,{query:term,mode:"all",after:null},signal);
    if(signal.aborted)return;
    const latest=await client.auth.getSession();
    if(signal.aborted||latest.error||latest.data.session?.user.id!==owner||!sameAuthSessionToken(token,latest.data.session.access_token))return;
    const rows=rankSearch(result.spaces.filter(s=>/^[a-z0-9][a-z0-9-]{0,59}$/.test(s.slug)),term,s=>({primary:[s.name],secondary:[s.description,s.category]})).slice(0,6).map(({slug,name,category})=>({slug,name,category}));
    setSnapshot({owner,term,rows});
  })().catch(()=>{}).finally(()=>clearTimeout(deadline));},180);
  return ()=>{clearTimeout(timer);clearTimeout(deadline);controller.abort();};
 },[client,owner,term,allowed]);
 return allowed&&snapshot&&snapshot.owner===owner&&snapshot.term===term?snapshot.rows:empty;
}
