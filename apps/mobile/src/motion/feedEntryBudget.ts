export const MAX_INITIAL_FEED_ENTRANCES=3;
const ENTRY_WINDOW_MS=300;

/** One visible cohort per Feed screen lifetime, not per mount of a cell.
 * This holds only ephemeral row IDs and never authorizes data or media. */
export function createFeedEntryBudget(){
 let scope:string|null=null;
 let closed=false;
 let cohort:Set<string>|null=null;
 let deadline=0;
 return {
  arm(next:string){
   if(closed)return;
   if(scope!==null&&scope!==next){closed=true;cohort=null;return;}
   scope=next;
  },
  offer(current:string,visibleIds:readonly string[],now:number):string[]{
   if(closed||current!==scope||cohort!==null||!Number.isFinite(now)||!visibleIds.length)return [];
   const ids=[...new Set(visibleIds)].slice(0,MAX_INITIAL_FEED_ENTRANCES);
   cohort=new Set(ids);
   deadline=now+ENTRY_WINDOW_MS;
   return ids;
  },
  claim(current:string,id:string,now:number):boolean{
   return !closed&&current===scope&&Number.isFinite(now)&&now<deadline&&cohort?.delete(id)===true;
  },
  close(){closed=true;cohort=null;},
 };
}
