import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { publicationStorageKey,publicationIdPattern,resolvePublication,PublicationRecoveryRequired,sendJournaledPublication } from "./publicationReceiptCore";
export const publicationReceiptsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED==="true";
const locks=new Set<string>();
export async function sendWithPublicationReceipt<T>(owner:string,send:(id?:string)=>Promise<T>):Promise<T>{
 if(!publicationReceiptsEnabled)return send();
 const storageKey=publicationStorageKey(owner);
 if(locks.has(storageKey))throw new PublicationRecoveryRequired();
 locks.add(storageKey);
 try{
  return await sendJournaledPublication(AsyncStorage,storageKey,randomUUID,send);
 }finally{locks.delete(storageKey);}
}
export async function recoverNativePublication(origin:string,owner:string,token:string){
 const storageKey=publicationStorageKey(owner);
 if(locks.has(storageKey))throw Error("A publication is in progress.");
 locks.add(storageKey);
 try{
  const id=await AsyncStorage.getItem(storageKey);
  if(!id)return null;
  if(!publicationIdPattern.test(id))throw Error("Invalid pending publication. Contact support.");
  const state=await resolvePublication(origin,token,id,true);
  if(await AsyncStorage.getItem(storageKey)===id)await AsyncStorage.removeItem(storageKey);
  return state;
 }finally{locks.delete(storageKey);}
}
