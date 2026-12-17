import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {type MarketPlayer,marketPageSize,validMarketId} from "./player-market-client";
export type MarketIdentity={avatar:string|null;country:string|null};
const empty:Readonly<Record<string,MarketIdentity>>=Object.freeze({});
export function marketPublicAvatar(value:unknown,playerId:string,projectUrl:string|undefined):string|null{
 if(typeof value!=="string"||value.length>2048||!validMarketId(playerId)||!projectUrl)return null;
 try{
  const url=new URL(value),origin=new URL(projectUrl);
  if(origin.protocol!=="https:"||url.origin!==origin.origin||url.username||url.password||url.search||url.hash)return null;
  const prefix="/storage/v1/object/public/profile-avatars/"+playerId.toLowerCase()+"/";
  if(!url.pathname.toLowerCase().startsWith(prefix)||!/^avatar-[a-z0-9-]+\.(jpg|jpeg|png|webp)$/i.test(url.pathname.slice(prefix.length)))return null;
  return url.href;
 }catch{return null;}
}
/** Enrich only the exact rows returned by the existing authorized market read.
 * The canonical caller-scoped profile RPC applies profile visibility and
 * avatar moderation. Never query profiles directly, or fetch current location.
 * Data is ephemeral and scoped to the displayed page and initiating session. */
export function useMarketPlayerIdentity(client:SupabaseClient,ownerId:string,rows:readonly MarketPlayer[],enabled:boolean,projectUrl:string|undefined){
 const [snapshot,setSnapshot]=useState<{owner:string;rows:readonly MarketPlayer[];values:Readonly<Record<string,MarketIdentity>>}|null>(null);
 useEffect(()=>{
  setSnapshot(null);
  if(!enabled||!validMarketId(ownerId)||!rows.length||rows.length>marketPageSize)return;
  let alive=true;
  const controller=new AbortController(),signal=controller.signal;
  const timer=setTimeout(()=>controller.abort(),6500);
  const active=()=>alive&&!signal.aborted;
  const {data:subscription}=client.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   controller.abort();
   if(alive)setSnapshot(null);
  });
  void (async()=>{
   try{
    const {data,error}=await client.auth.getSession(),session=data.session;
    if(error||!session?.access_token||session.user.id!==ownerId||!active())return;
    const token=session.access_token;
    const verified=await client.auth.getUser(token);
    if(verified.error||verified.data.user?.id!==ownerId||!active())return;
    const values:Record<string,MarketIdentity>={};
    const ids=[...new Set(rows.map(row=>row.player_id).filter(validMarketId))];
    for(let start=0;start<ids.length&&active();start+=4){
     await Promise.all(ids.slice(start,start+4).map(async id=>{
      try{
       const response=await client.rpc("get_public_player_profile",{p_user_id:id}).setHeader("Authorization","Bearer "+token).abortSignal(signal);
       if(!active()||response.error||!Array.isArray(response.data)||response.data.length!==1)return;
       const row=response.data[0];
       if(!row||row.id!==id)return;
       const country=typeof row.country==="string"&&row.country.trim()&&row.country.length<=120?row.country.trim():null;
       values[id]={avatar:marketPublicAvatar(row.avatar_url,id,projectUrl),country};
      }catch{/* optional identity never fails the market page */}
     }));
    }
    if(!active())return;
    const current=await client.auth.getSession();
    if(!active()||current.error||current.data.session?.user.id!==ownerId||current.data.session.access_token!==token)return;
    setSnapshot({owner:ownerId,rows,values});
   }catch{/* keep existing initials */}
   finally{clearTimeout(timer);}
  })();
  return()=>{alive=false;controller.abort();clearTimeout(timer);subscription.subscription.unsubscribe();};
 },[client,ownerId,rows,enabled,projectUrl]);
 return enabled&&snapshot?.owner===ownerId&&snapshot.rows===rows?snapshot.values:empty;
}
