/** Retaps only share intent within the exact focused Feed scope. */
export function createFeedTabRetap(){
 let armed:string|null=null;
 return {
  clear(){armed=null;},
  press(scope:string,offset:number):"top"|"root"{
   if(armed===scope&&Number.isFinite(offset)&&Math.abs(offset)<=2){armed=null;return "root";}
   armed=scope;return "top";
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
