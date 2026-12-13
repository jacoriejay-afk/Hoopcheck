import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { publicationStorageKey,publicationIdPattern,resolvePublicationDetails } from "./publicationReceiptCore";
export const publicationReceiptsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED==="true";
const locks=new Set<string>();
export async function sendWithPublicationReceipt<T>(owner:string,send:(id?:string)=>Promise<T>,onReserved?:(id:string)=>void):Promise<T>{
 if(!publicationReceiptsEnabled)return send();
 const storageKey=publicationStorageKey(owner);
 if(locks.has(storageKey))throw Error("A publication is already in progress.");
 locks.add(storageKey);
 try{
  if(await AsyncStorage.getItem(storageKey))throw Error("Check the previous publication before starting another post.");
  const id=randomUUID();
  await AsyncStorage.setItem(storageKey,id);
  onReserved?.(id);
  const result=await send(id);
  if(await AsyncStorage.getItem(storageKey)===id)await AsyncStorage.removeItem(storageKey);
  return result;
 }finally{locks.delete(storageKey);}
}
export async function recoverNativePublicationDetails(origin:string,owner:string,token:string,cancelMissing=true,expectedId?:string){
 const storageKey=publicationStorageKey(owner);
 if(locks.has(storageKey))throw Error("A publication is in progress.");
 locks.add(storageKey);
 try{
  const pending=await AsyncStorage.getItem(storageKey);
  if(expectedId&&pending&&pending!==expectedId)throw Error("A different publication is pending. Check it in HoopFeed.");
  const id=expectedId??pending;
  if(!id)return null;
  if(!publicationIdPattern.test(id))throw Error("Invalid pending publication. Contact support.");
  // A known ID can be checked even if the journal was cleared after a successful ACK.
  // Never cancel an unjournaled ID or another composer's pending request.
  const details=await resolvePublicationDetails(origin,token,id,cancelMissing&&pending===id);
  if(details.state!=="missing"&&await AsyncStorage.getItem(storageKey)===id)await AsyncStorage.removeItem(storageKey);
  return details;
 }finally{locks.delete(storageKey);}
}

export async function recoverNativePublication(origin:string,owner:string,token:string,cancelMissing=true){
 return (await recoverNativePublicationDetails(origin,owner,token,cancelMissing))?.state??null;
}
