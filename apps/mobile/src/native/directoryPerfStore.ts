// PERF-3 is scoped to public directory projections, never grants or private rows.
export const DIRECTORY_PUBLIC_MAX_AGE = 24 * 60 * 60 * 1000;
export const DETAIL_PUBLIC_MAX_AGE = 60 * 60 * 1000;
const DEFAULT_CAP = 50 * 1024 * 1024;
const ENTRY_CAP = 512 * 1024;
const PREFIX = "hoopcheck:perf-directory:v1:";
const INDEX = PREFIX + "index";
export type SavedDirectoryData<T> = { fetchedAt: number; data: T };
type Metadata = { key: string; bytes: number; viewed: number; subject: string };
type Storage = {
  getItem(key: string): Promise<string | null>; setItem(key: string,data: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>; multiRemove(keys: string[]): Promise<void>;
};
function utf8Bytes(text: string) {
  let bytes=0;
  for(const char of text){const cp=char.codePointAt(0)!;bytes+=cp<=0x7f?1:cp<=0x7ff?2:cp<=0xffff?3:4;}
  return bytes;
}
export function directoryCacheAge(key: string) {
  return key.startsWith("detail:") ? DETAIL_PUBLIC_MAX_AGE : DIRECTORY_PUBLIC_MAX_AGE;
}
// A combined list stays fresh only as long as its oldest saved page.
export function oldestDirectoryPage(savedAt:number|null,appendedAt:number|null){
  if(savedAt===null)return appendedAt;
  if(appendedAt===null)return savedAt;
  return Math.min(savedAt,appendedAt);
}
export function directorySnapshotUsable<T>(entry: SavedDirectoryData<T>,key:string,now:number) {
  return Number.isFinite(entry.fetchedAt)&&entry.fetchedAt<=now&&now-entry.fetchedAt<directoryCacheAge(key);
}
export function createDirectoryStore(storage:Storage,clock=Date.now,cap=DEFAULT_CAP,entryCap=ENTRY_CAP) {
  let generation=0;
  let pending:Promise<unknown>=Promise.resolve();
  const within=<T>(operation:(active:()=>boolean)=>Promise<T>):Promise<T>=>{
    const epoch=generation;
    const task=pending.then(()=>operation(()=>epoch===generation));
    pending=task.catch(()=>{});
    return task;
  };
  const index=async():Promise<Metadata[]>=>{
    try{
      const raw=JSON.parse(await storage.getItem(INDEX)||"[]");
      if(Array.isArray(raw)&&raw.length<12000)return raw.filter((m:Metadata)=>m?.key?.startsWith(PREFIX+"data:")&&typeof m.subject==="string"&&Number.isSafeInteger(m.bytes)&&m.bytes>0&&Number.isFinite(m.viewed));
    }catch{/* Persistence is optional. */}
    return [];
  };
  const storageKey=(owner:string,key:string)=>PREFIX+"data:"+encodeURIComponent(owner)+":"+encodeURIComponent(key);
  return {
    read<T>(owner:string,key:string):Promise<SavedDirectoryData<T>|null>{
      return within(async active=>{
        if(!active())return null;
        try{
          const full=storageKey(owner,key),value=await storage.getItem(full);
          if(!active()||!value||value.length>entryCap)return null;
          const entry=JSON.parse(value) as SavedDirectoryData<T>;
          if(!entry||!directorySnapshotUsable(entry,key,clock()))return null;
          // LRU bookkeeping is not needed to render the cached result.
          // Keep it serialized with disk writes, but return the validated
          // payload before loading and rewriting the (potentially large) index.
          if(active())void within(async stillActive=>{
            if(!stillActive())return;
            const rows=await index();
            if(stillActive()&&rows.some(row=>row.key===full))await storage.setItem(INDEX,JSON.stringify(rows.map(row=>row.key===full?{...row,viewed:clock()}:row))).catch(()=>{});
          }).catch(()=>{});
          return active()?entry:null;
        }catch{return null;}
      });
    },
    write<T>(owner:string,key:string,subject:string,entry:SavedDirectoryData<T>):Promise<void>{
      return within(async active=>{
        if(!active()||!directorySnapshotUsable(entry,key,clock()))return;
        try{
          const full=storageKey(owner,key),raw=JSON.stringify(entry),bytes=utf8Bytes(raw);
          if(bytes>entryCap||bytes>cap)return;
          const scope=JSON.stringify([owner,subject]);
          const rows=(await index()).filter(row=>row.key!==full);
          if(!active())return;
          rows.sort((a,b)=>a.viewed-b.viewed);
          let total=bytes+rows.reduce((n,row)=>n+row.bytes,0);
          const evicted:string[]=[];
          while((total>cap||rows.length>=1024)&&rows.length){
            const removeScope=rows.find(row=>row.subject!==scope)?.subject??rows[0].subject;
            for(let i=rows.length-1;i>=0;i--)if(rows[i].subject===removeScope){total-=rows[i].bytes;evicted.push(rows[i].key);rows.splice(i,1);}
          }
          if(evicted.length)await storage.multiRemove(evicted);
          if(!active())return;
          // Write the bounded index first so even an interrupted write cannot
          // leave an unindexed payload outside the eviction accounting.
          await storage.setItem(INDEX,JSON.stringify([...rows,{key:full,bytes,viewed:clock(),subject:scope}]));
          if(active())await storage.setItem(full,raw);
        }catch{/* A device quota or interrupted write cannot break the live screen. */}
      });
    },
    remove(owner:string,key:string):Promise<void>{
      return within(async active=>{
        if(!active())return;
        try{
          const full=storageKey(owner,key);
          await storage.multiRemove([full]);const rows=await index();
          if(active())await storage.setItem(INDEX,JSON.stringify(rows.filter(row=>row.key!==full)));
        }catch{/* Purge is also retried on account switch. */}
      });
    },
    clear():Promise<void>{
      generation++;
      return within(async()=>{
        try{const keys=(await storage.getAllKeys()).filter(k=>k.startsWith(PREFIX));if(keys.length)await storage.multiRemove(keys);}catch{/* Namespace fence stays active. */}
      });
    },
  };
}

type Stage={promise:Promise<unknown>;expires:number;speculative:boolean};
// Fast handoff for one finger-down ID. No unpressed row or fling can start a fetch.
export function createDirectoryHandoff(clock=Date.now,windowMs=5000){
  const stages=new Map<string,Stage>();
  let speculative=0;
  const prune=()=>{for(const [key,item] of stages)if(item.expires<=clock())stages.delete(key);};
  const get=<T>(key:string,request:()=>PromiseLike<T>,warm:boolean):Promise<T>|undefined=>{
    prune();
    const existing=stages.get(key);
    if(existing){if(!warm){existing.speculative=false;if(existing.expires!==Infinity)stages.delete(key);}return existing.promise as Promise<T>;}
    if(warm&&(speculative>0||stages.size>=12))return;
    if(warm)speculative++;
    const item:Stage={promise:Promise.resolve().then(request),expires:Infinity,speculative:warm};
    stages.set(key,item);
    void item.promise.then(()=>{if(item.speculative)item.expires=clock()+windowMs;else if(stages.get(key)===item)stages.delete(key);},()=>{if(stages.get(key)===item)stages.delete(key);}).finally(()=>{if(warm)speculative--;});
    return item.promise as Promise<T>;
  };
  return {prefetch:<T>(key:string,request:()=>PromiseLike<T>)=>get(key,request,true),read:<T>(key:string,request:()=>PromiseLike<T>)=>get(key,request,false)!,clear:()=>stages.clear()};
}
