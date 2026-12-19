export const FEED_RETAP_MS=440;

/** A pair is consumed on its second tap; navigating resets the gesture scope. */
export function createFeedTabRetap(){
 let previous:{scope:string;at:number}|null=null;
 return {
  clear(){previous=null;},
  press(scope:string,at:number):"top"|"refresh"{
   if(previous?.scope===scope&&at>=previous.at&&at-previous.at<=FEED_RETAP_MS){previous=null;return "refresh";}
   previous={scope,at};return "top";
  }
 };
}

type Listener=()=>boolean;
export function createFeedDockRetapBus(){
 const byOwner=new Map<string,Set<Listener>>();
 return {
  register(owner:string,listener:Listener){
   const listeners=byOwner.get(owner)??new Set<Listener>();
   listeners.add(listener);byOwner.set(owner,listeners);
   return ()=>{listeners.delete(listener);if(!listeners.size&&byOwner.get(owner)===listeners)byOwner.delete(owner);};
  },
  emit(owner:string){
   for(const listener of byOwner.get(owner)??[])if(listener())return true;
   return false;
  }
 };
}
export const feedDockRetap=createFeedDockRetapBus();
