import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { nativeCapabilityAllowed, requireNativeCapability } from "../lib/reviewCapabilityBoundary";
import {useEffect,useState} from "react";
import {readWithDeadline} from "./readDeadline";
import AsyncStorage from "../lib/scopedAsyncStorage";
import { randomUUID } from "expo-crypto";
import {firstPartyJsonFetch} from "./firstPartyJsonFetch";
import type {NativeJsonFetch} from "./firstPartyJsonTypes";
import { publicationStorageKey,publicationIdPattern,resolvePublicationDetails,PublicationRecoveryRequired,sendJournaledPublication,createPublicationJournalObserver,type LocalPublicationState } from "./publicationReceiptCore";
export const publicationReceiptsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED==="true";
const publishingAllowed=nativeCapabilityAllowed(nativeEnvironment(),"publication");
const locks=new Set<string>();
const readJournal=(key:string)=>readWithDeadline(()=>AsyncStorage.getItem(key),8000);
// Only reads are bounded. A timed-out write/remove could later resolve and
// overwrite a newer journal, so retain the owner lock until those settle.
const journalStorage={getItem:readJournal,setItem:(key:string,value:string)=>AsyncStorage.setItem(key,value),removeItem:(key:string)=>AsyncStorage.removeItem(key)};
const recoveryFetch:NativeJsonFetch=async(url,init)=>{
 const response=await firstPartyJsonFetch(url,init);
 if(response.redirected||response.url!==url||init.signal?.aborted)throw new PublicationRecoveryRequired();
 return response;
};
const journalObservers=new Map<string,Set<()=>void>>();
function notifyJournal(key:string){for(const observer of journalObservers.get(key)??[])observer();}
function observeNativePublicationJournal(owner:string,onState:(value:LocalPublicationState)=>void){
 const key=publicationStorageKey(owner);
 const observer=createPublicationJournalObserver(()=>readJournal(key),()=>locks.has(key),onState);
 const refresh=()=>{void observer.refresh();};
 const listeners=journalObservers.get(key)??new Set<()=>void>();
 listeners.add(refresh);journalObservers.set(key,listeners);refresh();
 return ()=>{observer.close();listeners.delete(refresh);if(!listeners.size)journalObservers.delete(key);};
}
export function useNativePublicationJournal(owner:string|undefined,visible:boolean):LocalPublicationState{
 const [snapshot,setSnapshot]=useState<{owner:string;state:LocalPublicationState}|null>(null);
 useEffect(()=>{
  if(!publishingAllowed||!publicationReceiptsEnabled||!owner||!publicationIdPattern.test(owner)||!visible)return;
  return observeNativePublicationJournal(owner,state=>setSnapshot({owner,state}));
 },[owner,visible]);
 if(!publishingAllowed)return "unknown";
 if(!publicationReceiptsEnabled)return "ready";
 if(owner&&!publicationIdPattern.test(owner))return "unknown";
 if(!visible||snapshot?.owner!==owner)return "working";
 return snapshot?.state??"working";
}
export async function sendWithPublicationReceipt<T>(owner:string,send:(id?:string)=>Promise<T>,onReserved?:(id:string)=>void):Promise<T>{
 requireNativeCapability(nativeEnvironment(),"publication");
 if(!publicationReceiptsEnabled)return send();
 const storageKey=publicationStorageKey(owner);
 if(locks.has(storageKey))throw new PublicationRecoveryRequired();
 locks.add(storageKey);notifyJournal(storageKey);
 try{
  return await sendJournaledPublication(journalStorage,storageKey,randomUUID,send,onReserved);
 }finally{locks.delete(storageKey);notifyJournal(storageKey);}
}
export async function recoverNativePublicationDetails(origin:string,owner:string,token:string,cancelMissing=true,expectedId?:string){
 requireNativeCapability(nativeEnvironment(),"publication");
 const storageKey=publicationStorageKey(owner);
 if(locks.has(storageKey))throw Error("A publication is in progress.");
 locks.add(storageKey);notifyJournal(storageKey);
 try{
  const pending=await readJournal(storageKey);
  if(expectedId&&pending&&pending!==expectedId)throw Error("A different publication is pending. Check it in HoopFeed.");
  const id=expectedId??pending;
  if(!id)return null;
  if(!publicationIdPattern.test(id))throw Error("Invalid pending publication. Contact support.");
  // A known ID can be checked even if the journal was cleared after a successful ACK.
  // Never cancel an unjournaled ID or another composer's pending request.
  const details=await resolvePublicationDetails(origin,token,id,cancelMissing&&pending===id,recoveryFetch);
  if(details.state!=="missing"&&await readJournal(storageKey)===id)await AsyncStorage.removeItem(storageKey);
  return {...details,publicationId:id};
 }finally{locks.delete(storageKey);notifyJournal(storageKey);}
}

export async function recoverNativePublication(origin:string,owner:string,token:string,cancelMissing=true){
 return (await recoverNativePublicationDetails(origin,owner,token,cancelMissing))?.state??null;
}
