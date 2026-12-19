const MAX_VIEWS=160;
const STORY_DAY_MS=86_400_000;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMPTY:ReadonlyMap<string,number>=new Map();

/** Device-local viewing hints only, not owner view receipts or media authorization. */
export function createStoryRailViewStore(now=Date.now){
 let account:string|null=null;
 let signedAccount:string|null|undefined;
 let entries:ReadonlyMap<string,number>=EMPTY;
 const listeners=new Set<()=>void>();
 const notify=()=>{for(const listener of listeners)listener();};
 return {
  subscribe(listener:()=>void){
   listeners.add(listener);
   return ()=>{listeners.delete(listener);};
  },
  snapshot(uid:string):ReadonlyMap<string,number>{return uid===account?entries:EMPTY;},
  syncAccount(uid:string|null){
   signedAccount=uid;
   if(account===null||account===uid)return;
   account=null;entries=EMPTY;notify();
  },
  record(uid:string,storyId:string,expiresAt:string){
   const time=now(),expires=Date.parse(expiresAt);
   if((signedAccount!==undefined&&signedAccount!==uid)||!UUID.test(uid)||!UUID.test(storyId)||!Number.isFinite(expires)||expires<=time||expires>time+STORY_DAY_MS)return;
   if(account===uid&&entries.get(storyId)===expires)return;
   const next=new Map(account===uid?[...entries].filter(([,expiry])=>expiry>time):[]);
   next.delete(storyId);
   next.set(storyId,expires);
   while(next.size>MAX_VIEWS){
    const first=next.keys().next();
    if(first.done)break;
    next.delete(first.value);
   }
   account=uid;entries=next;notify();
  },
 };
}
const views=createStoryRailViewStore();
export const subscribeStoryRailViews=views.subscribe;
export const getStoryRailViews=views.snapshot;
export const syncStoryRailViewAccount=views.syncAccount;
export const recordStoryRailView=views.record;
