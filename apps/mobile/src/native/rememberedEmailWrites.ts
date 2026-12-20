import {accountPickerKey,parseRememberedEmails,rememberEmail} from "../../../../lib/auth/remembered-accounts.ts";
import {readWithDeadline} from "./readDeadline.ts";
type Store={getItem(key:string):Promise<string|null>;setItem(key:string,value:string):Promise<void>;removeItem(key:string):Promise<void>};

/** Local email-only preference operations are serialized across sign-in screens.
 * Navigation never waits for an optional remember operation; a later Forget
 * still runs after it. Do not timeout writes that may complete later. */
export function createRememberedEmailWrites(){
 let tail:Promise<void>=Promise.resolve();
 function enqueue(action:()=>Promise<void>){
  const result=tail.then(action);
  tail=result.catch(()=>{});
  return result;
 }
 return {
  remember(store:Store,email:string){
   return enqueue(async()=>{
    const previous=parseRememberedEmails(await readWithDeadline(()=>store.getItem(accountPickerKey),2000));
    await store.setItem(accountPickerKey,JSON.stringify(rememberEmail(previous,email)));
   });
  },
  forget(store:Store){
   return enqueue(()=>store.removeItem(accountPickerKey));
  },
 };
}
export const rememberedEmailWrites=createRememberedEmailWrites();
