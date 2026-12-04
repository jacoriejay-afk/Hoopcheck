import {awaitAbortable} from "./awaitAbortable.ts";
const uncertain="Group change could not be confirmed. Refresh the community before retrying.";
/** A deadline settles the UI, not the remote transaction. Never retry here. */
export async function confirmGroupMutation<T>(getToken:()=>Promise<string>,write:(token:string,signal:AbortSignal)=>PromiseLike<T>,controller:AbortController,timeoutMs=15000):Promise<T>{
 const signal=controller.signal;
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const token=await awaitAbortable(getToken,signal,uncertain);
  const result=await awaitAbortable(()=>write(token,signal),signal,uncertain);
  const current=await awaitAbortable(getToken,signal,uncertain);
  if(signal.aborted||current!==token)throw Error(uncertain);
  return result;
 }finally{clearTimeout(timer);}
}
/** Retain the create slug for unchanged drafts after an uncertain result. */
export function groupCreationSlug(previous:{draft:string;slug:string}|null,draft:string,makeSlug:()=>string){
 return previous?.draft===draft?previous:{draft,slug:makeSlug()};
}
