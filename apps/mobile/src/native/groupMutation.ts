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

// Channel display names are preserved in their original language. Slugs are
// stable ASCII routing identifiers, not user-facing names or access grants.
export function groupChannelSlug(name:string):string {
 const clean=name.trim().replace(/\s+/g," ").normalize("NFC").toLowerCase();
 const ascii=clean.normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
   .replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,40).replace(/-+$/g,"");
 // Preserve existing Latin slugs; use a deterministic suffix for names
 // that cannot be represented by a useful ASCII identifier.
 if(ascii.length>=2&&!/[^\u0000-\u024f]/u.test(clean))return ascii;
 let hash=2166136261;
 for(const point of clean){hash=Math.imul(hash^point.codePointAt(0)!,16777619)>>>0;}
 return "topic-"+hash.toString(16).padStart(8,"0");
}
