import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";

// The local journal contains only the opaque, owner-scoped publication UUID.
// No caption, attachment, token, or response body is persisted.
export const publicationIdPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function publicationStorageKey(owner:string){
 if(!publicationIdPattern.test(owner))throw Error("Invalid publication owner.");
 return "hoopcheck:feed-publication:v1:"+owner;
}
export type ReceiptState="published"|"removed"|"cancelled"|"missing";
export type PublicationDetails={state:ReceiptState;postId:string|null};
export async function resolvePublicationDetails(origin:string,token:string,key:string,cancelMissing:boolean,request:NativeJsonFetch=fetch):Promise<PublicationDetails>{
 if(!publicationIdPattern.test(key)||!token)throw Error("Publication verification unavailable.");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const response=await request(origin+"/api/hoopfeed/publication",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({publication_id:key,cancel_missing:cancelMissing}),cache:"no-store",redirect:"error",signal:controller.signal});
  const result=await response.json().catch(()=>null);
  if(!response.ok||result?.publication_id!==key||!["published","removed","cancelled","missing"].includes(result.state)||cancelMissing&&result.state==="missing")throw Error("Publication could not be verified. Your pending request was kept.");
  const postId=result.post_id;
  if(result.state==="published"&&(typeof postId!=="string"||!publicationIdPattern.test(postId)))throw Error("Published post could not be identified. Your pending request was kept.");
  return {state:result.state,postId:result.state==="published"?postId:null};
 }finally{clearTimeout(timer);}
}
export async function resolvePublication(origin:string,token:string,key:string,cancelMissing:boolean,request:NativeJsonFetch=fetch):Promise<ReceiptState>{
 return (await resolvePublicationDetails(origin,token,key,cancelMissing,request)).state;
}
export function requirePublicationAck(key:string|undefined,result:unknown){
 if(!key)return;
 const row=result as {publication_id?:unknown;post_id?:unknown}|null;
 if(row?.publication_id!==key||typeof row.post_id!=="string"||!publicationIdPattern.test(row.post_id))throw Error("Publication receipt missing. Check the previous request before retrying.");
}
export const recoveryMessage=(state:ReceiptState)=>state==="published"?"Your previous post was published. Review the feed before posting again.":state==="removed"?"The previous publication was removed. It cannot be replayed.":state==="cancelled"?"Unfinished publication cancelled. A delayed request cannot publish it. You may now post again.":"No completed post found yet. Check again or cancel the pending request safely.";

/** Local journal errors mean a previous send may still need reconciliation. */
export class PublicationRecoveryRequired extends Error {
 constructor(){super("Check the previous publication before retrying. Your draft is kept.");this.name="PublicationRecoveryRequired";}
}
type PublicationJournalStorage={getItem:(key:string)=>Promise<string|null>;setItem:(key:string,value:string)=>Promise<void>;removeItem:(key:string)=>Promise<void>};
/** Caller holds the owner lock. Persist the ID before sending and never clear
 * an unconfirmed journal on rejection or transport failure. */
export async function sendJournaledPublication<T>(storage:PublicationJournalStorage,storageKey:string,makeId:()=>string,send:(id:string)=>Promise<T>,onReserved?:(id:string)=>void):Promise<T>{
 try{
  if(await storage.getItem(storageKey))throw new PublicationRecoveryRequired();
  const id=makeId();if(!publicationIdPattern.test(id))throw new PublicationRecoveryRequired();
  await storage.setItem(storageKey,id);
  onReserved?.(id);
  const result=await send(id);
  if(await storage.getItem(storageKey)!==id)throw new PublicationRecoveryRequired();
  await storage.removeItem(storageKey);
  return result;
 }catch{throw new PublicationRecoveryRequired();}
}

export type LocalPublicationState = "working"|"ready"|"pending"|"unknown";

/** A late storage read must not replace a newer journal state, or a closed viewer. */
export function createPublicationJournalObserver(
 read:()=>Promise<string|null>, isWorking:()=>boolean, onState:(value:LocalPublicationState)=>void,
){
 let version=0, open=true;
 async function refresh(){
  if(!open)return;
  const revision=++version;
  onState("working");
  if(isWorking())return;
  try{
   const value=await read();
   if(open&&revision===version)onState(isWorking()?"working":value===null?"ready":"pending");
  }catch{
   if(open&&revision===version)onState("unknown");
  }
 }
 return {refresh,close:()=>{open=false;version++;}};
}

/** Claim at most one automatic, read-only reconciliation per visible owner.
 * An unresolved receipt stays pending; a later explicit cancellation is the
 * only way to retire a missing receipt. Busy/working transitions do not rearm. */
export function createPublicationRecoveryGate(){
 let attemptedOwner:string|null=null;
 return (owner:string|undefined,visible:boolean,state:LocalPublicationState,busy:boolean)=>{
  if(!visible||!owner||state==="ready"){attemptedOwner=null;return false;}
  if(busy||state!=="pending"||attemptedOwner===owner)return false;
  attemptedOwner=owner;return true;
 };
}

export type TextPublicationDraft={
 owner:string|undefined;text:string;location:string;pollEnabled:boolean;pollOptions:readonly string[];mediaMode:boolean;
};
export type ReservedTextDraft=TextPublicationDraft&{id:string};
// Only clear a locally known text/poll draft when the server verifies that
// exact submission. Never infer a match from text or a generic recovered post.
export function matchesRecoveredTextDraft(reserved:ReservedTextDraft,current:TextPublicationDraft,receipt:PublicationDetails&{publicationId:string}):boolean{
 return (receipt.state==="published"||receipt.state==="removed")&&receipt.publicationId===reserved.id&&
  Boolean(reserved.owner)&&reserved.owner===current.owner&&!current.mediaMode&&!reserved.mediaMode&&
  reserved.text===current.text&&reserved.location===current.location&&reserved.pollEnabled===current.pollEnabled&&
  (!reserved.pollEnabled||(reserved.pollOptions.length===current.pollOptions.length&&reserved.pollOptions.every((value,i)=>value===current.pollOptions[i])));
}
