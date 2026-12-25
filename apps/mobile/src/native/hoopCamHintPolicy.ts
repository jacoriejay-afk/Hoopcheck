// No media or credentials: one capped counter, isolated by verified owner.
export const HOOPCAM_HINT_CAPTURES=3;
type Store={getItem:(key:string)=>Promise<string|null>;setItem:(key:string,value:string)=>Promise<void>};
const pending=new Map<string,Promise<number>>();
function key(owner:string|undefined){return owner&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(owner)?`hoopcam-hint-v1:${owner.toLowerCase()}`:null;}
function count(value:string|null){if(value===null)return 0;return /^[0-3]$/.test(value)?Number(value):HOOPCAM_HINT_CAPTURES;}
async function transact(store:Store,owner:string|undefined,increment:boolean){
 const name=key(owner);if(!name)return HOOPCAM_HINT_CAPTURES;
 const previous=pending.get(name);
 const task=(async()=>{if(previous)await previous.catch(()=>{});try{const total=count(await store.getItem(name));const next=increment?Math.min(HOOPCAM_HINT_CAPTURES,total+1):total;if(increment&&next!==total)await store.setItem(name,String(next));return next;}catch{return HOOPCAM_HINT_CAPTURES;}})();
 pending.set(name,task);
 try{return await task;}finally{if(pending.get(name)===task)pending.delete(name);}
}
export const readHoopCamHintCount=(store:Store,owner:string|undefined)=>transact(store,owner,false);
export const recordHoopCamHintCapture=(store:Store,owner:string|undefined)=>transact(store,owner,true);
