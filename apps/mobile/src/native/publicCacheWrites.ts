type Storage={setItem(key:string,value:string):Promise<void>;getAllKeys():Promise<readonly string[]>;multiRemove(keys:string[]):Promise<void>};

const maxEntries=80;
const batchWindowMs=20;
/** Public cache only. Collect burst writes into one bounded batch/key scan.
 * Clear is ordered after already-enqueued writes; it reports real removal
 * failure. Optional cache writes never block the caller's online response. */
export function createPublicCacheWrites(storage:Storage,prefix:string){
 let tail:Promise<void>=Promise.resolve();
 type Batch={entries:Map<string,string>;done:Promise<void>;resolve:()=>void;timer:ReturnType<typeof setTimeout>|null};
 let pending:Batch|null=null;
 function enqueue(action:()=>Promise<void>){
  const result=tail.then(action);
  tail=result.catch(()=>{});
  return result;
 }
 function flush(batch:Batch){
  if(pending!==batch)return;
  pending=null;
  if(batch.timer!==null)clearTimeout(batch.timer);
  void enqueue(async()=>{
   await Promise.allSettled([...batch.entries].map(async ([key,value])=>storage.setItem(key,value)));
   const keys=(await storage.getAllKeys()).filter(key=>key.startsWith(prefix));
   if(keys.length>maxEntries){
    // Keep the just-written working set; never prune non-cache keys.
    const old=keys.filter(key=>!batch.entries.has(key));
    await storage.multiRemove(old.slice(0,keys.length-maxEntries));
   }
  }).then(batch.resolve,batch.resolve);
 }
 function write(key:string,value:string){
  if(!pending){
   let resolve!:()=>void;
   const done=new Promise<void>(end=>{resolve=end;});
   const batch:Batch={entries:new Map(),done,resolve,timer:null};
   pending=batch;
   batch.timer=setTimeout(()=>flush(batch),batchWindowMs);
  }
  const batch=pending,scoped=prefix+key;
  // Prefer latest value on repeated keys and never retain an unbounded batch.
  batch.entries.delete(scoped);
  batch.entries.set(scoped,value);
  if(batch.entries.size>maxEntries)batch.entries.delete(batch.entries.keys().next().value!);
  return batch.done;
 }
 function clear(predicate:(key:string)=>boolean=()=>true){
  if(pending)flush(pending);
  return enqueue(async()=>{
   const keys=(await storage.getAllKeys()).filter(key=>key.startsWith(prefix)&&predicate(key));
   if(keys.length)await storage.multiRemove(keys);
  });
 }
 return {write,clear};
}
