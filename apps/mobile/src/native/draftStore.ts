const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyPattern = /^(game:chat|contact:chat|private:dm|private:group|group:post|group:comment|hoopgroups:draft|hoopgroups:reply|profile:edit|profile:appearance|feed:post):[0-9a-f-]{36}$/i;
export function isDraftKey(userId: string, key: string) {
  if (!keyPattern.test(key) || !uuid.test(key.slice(key.lastIndexOf(":")+1))) return false;
  if (/^profile:(edit|appearance):/.test(key) && ![`profile:edit:${userId}`, `profile:appearance:${userId}`].includes(key)) return false;
  if (key.startsWith("feed:post:") && key !== `feed:post:${userId}`) return false;
  return true;
}
function draftTextCap(key: string) { return key.startsWith("profile:edit:") ? 8000 : 2000; }
export type DraftStorage = { read(key: string): Promise<string | null>; write(key: string, value: string): Promise<void>; remove(key: string): Promise<void> };
export const DRAFT_PERSIST_INTERVAL_MS = 750;
const STORAGE_PREFIX = "hoopcheck.drafts.v2";
const PAGE = 450;
const MAX_PAGES = 32;
const MAX_DRAFTS=64;
type Bank="a"|"b";

// Each private owner/key has a two-bank commit pointer. A failed page write
// cannot expose mixed old/new text; the old committed bank stays readable.
export function createDraftStore(persistence?: DraftStorage, schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout> = setTimeout) {
  let owner: string | null = null;
  let generation=0;
  let values = new Map<string, string>();
  let touched=new Set<string>(),hydrating=false;
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  const indexKey = (forOwner: string) => `${STORAGE_PREFIX}.${forOwner.toLowerCase()}.index`;
  const draftBase = (forOwner: string, key: string) => `${STORAGE_PREFIX}.${forOwner.toLowerCase()}.${key.replace(/:/g, ".")}`;
  function receipt(raw:string|null):{bank:Bank;count:number}|null {
    if(raw===null)return null;
    const match=/^([ab]):([1-9][0-9]?)$/.exec(raw);
    if(!match||Number(match[2])>MAX_PAGES)throw Error("Invalid draft page receipt");
    return {bank:match[1] as Bank,count:Number(match[2])};
  }
  async function clearBank(base:string,bank:Bank,min=0){
    const key=`${base}.${bank}.count`,raw=await persistence!.read(key);
    const count=raw===null?0:Number(raw);
    if(!Number.isSafeInteger(count)||count<0||count>MAX_PAGES)throw Error("Invalid draft page count");
    const results=await Promise.allSettled(Array.from({length:Math.max(min,count)},(_,i)=>persistence!.remove(`${base}.${bank}.${i}`)));
    if(results.some(result=>result.status==="rejected"))throw Error("Draft cleanup unavailable");
    if(raw!==null)await persistence!.remove(key);
  }
  async function writePaged(base: string, text: string) {
    const chunks:string[]=[];
    for(let i=0;i<text.length;){
      let end=Math.min(i+PAGE,text.length);
      if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]))end--;
      chunks.push(text.slice(i,end));i=end;
    }
    if(!chunks.length||chunks.length>MAX_PAGES)throw Error("Draft storage limit");
    const previous=receipt(await persistence!.read(`${base}.current`));
    const bank=previous?.bank==="a"?"b":"a";
    await clearBank(base,bank);
    await persistence!.write(`${base}.${bank}.count`,String(chunks.length));
    const writes=await Promise.allSettled(chunks.map((chunk,i)=>persistence!.write(`${base}.${bank}.${i}`,chunk)));
    if(writes.some(result=>result.status==="rejected"))throw Error("Draft write incomplete");
    // Commit only after all new pages succeed. Clean retired private pages.
    await persistence!.write(`${base}.current`,bank+":"+chunks.length);
    if(previous)await clearBank(base,previous.bank,previous.count);
  }
  async function readPaged(base:string):Promise<string|null>{
    const saved=receipt(await persistence!.read(`${base}.current`));
    if(!saved)return null;
    const pages=await Promise.all(Array.from({length:saved.count},(_,i)=>persistence!.read(`${base}.${saved.bank}.${i}`)));
    if(pages.some(page=>page===null))throw Error("Incomplete draft pages");
    return pages.join("");
  }
  async function removePaged(base:string){
    const saved=receipt(await persistence!.read(`${base}.current`));
    if(saved)await persistence!.remove(`${base}.current`);
    await clearBank(base,"a",saved?.bank==="a"?saved.count:0);
    await clearBank(base,"b",saved?.bank==="b"?saved.count:0);
  }
  async function readIndex(forOwner:string){
    const raw=await readPaged(indexKey(forOwner));
    if(!raw)return [];
    let listed:unknown;
    try{listed=JSON.parse(raw);}catch{return [];}
    if(!Array.isArray(listed))return [];
    return [...new Set(listed.filter((key):key is string=>typeof key==="string"&&isDraftKey(forOwner,key)))].slice(0,MAX_DRAFTS);
  }
  let dirty = new Set<string>();
  let job: {timer:ReturnType<typeof setTimeout>} | null = null;
  let flushChain: Promise<void> = Promise.resolve();
  type Batch={forOwner:string;epoch:number;snapshot:Map<string,string>;keys:Set<string>};
  async function flush(batch:Batch){
    try{
      // Merge targeted changes into the existing durable index, not a possibly
      // pre-hydration snapshot, so unrelated saved drafts cannot disappear.
      const listed=await readIndex(batch.forOwner);
      const next=new Set(listed);
      for(const key of batch.keys){
        next.delete(key);
        if(batch.snapshot.get(key))next.add(key);
      }
      const evicted:string[]=[];
      while(next.size>MAX_DRAFTS){const key=next.values().next().value!;next.delete(key);evicted.push(key);}
      // Newly listed-but-not-yet-written keys have no commit pointer and are
      // ignored on read; existing committed text remains until replacement.
      await writePaged(indexKey(batch.forOwner),JSON.stringify([...next]));
      for(const key of batch.keys){
        const text=batch.snapshot.get(key),base=draftBase(batch.forOwner,key);
        if(text&&next.has(key))await writePaged(base,text);else await removePaged(base);
      }
      for(const key of evicted)await removePaged(draftBase(batch.forOwner,key));
    }catch{
      // Never expose an outgoing owner's pending text under another owner.
      // A current-owner retry is driven by next edit/background flush.
      if(batch.forOwner===owner&&batch.epoch===generation)for(const key of batch.keys)dirty.add(key);
    }
  }
  function takeDirty():Batch|null{
    if(!persistence||!owner||dirty.size===0)return null;
    const batch={forOwner:owner,epoch:generation,snapshot:new Map(values),keys:dirty};
    dirty=new Set();return batch;
  }
  function queuePersist(){
    if(!persistence||job!==null)return;
    const scheduled={timer:undefined as unknown as ReturnType<typeof setTimeout>};
    job=scheduled;
    scheduled.timer=schedule(()=>{
      if(job!==scheduled)return;job=null;
      const batch=takeDirty();
      if(batch)flushChain=flushChain.then(()=>flush(batch));
    },DRAFT_PERSIST_INTERVAL_MS);
  }
  function flushNow(){
    if(job!==null){clearTimeout(job.timer);job=null;}
    const batch=takeDirty();
    if(batch)flushChain=flushChain.then(()=>flush(batch));
    return flushChain;
  }
  function hydrate(forOwner:string,epoch:number){
    if(!persistence)return;
    hydrating=true;
    void flushChain.then(async()=>{
      try{
        if(forOwner!==owner||epoch!==generation)return;
        const listed=await readIndex(forOwner);
        const restored=new Map<string,string>();
        for(const key of listed){
          const text=await readPaged(draftBase(forOwner,key)).catch(()=>null);
          if(text)restored.set(key,text.slice(0,draftTextCap(key)));
        }
        if(forOwner!==owner||epoch!==generation)return;
        const next=new Map(restored);
        for(const key of touched)next.delete(key);
        for(const [key,text] of values)next.set(key,text);
        while(next.size>MAX_DRAFTS){
          const key=next.keys().next().value!;
          next.delete(key);dirty.add(key);
        }
        values=next;notify();
        if(dirty.size)queuePersist();
      }catch{/* An unreadable partition never becomes another owner's data. */}
      finally{if(forOwner===owner&&epoch===generation){hydrating=false;touched.clear();}}
    });
  }
  return {
    subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
    switchUser(userId:string|null){
      const next=userId&&uuid.test(userId)?userId:null;
      if(next===owner)return;
      void flushNow();
      generation++;owner=next;values=new Map();touched=new Set();hydrating=false;notify();
      if(next)hydrate(next,generation);
    },
    flush:flushNow,
    read(userId:string|undefined,key:string){return userId&&userId===owner?values.get(key)||"":"";},
    write(userId:string|undefined,key:string,text:string){
      if(!userId||userId!==owner||!isDraftKey(userId,key))return false;
      const value=text.slice(0,draftTextCap(key));
      if(hydrating)touched.add(key);
      if((values.get(key)||"")===value){
        // An explicit clear while hydration is pending must not resurrect text.
        if(persistence&&hydrating&&!value){dirty.add(key);queuePersist();}
        return true;
      }
      const next=new Map(values);next.delete(key);if(value)next.set(key,value);
      while(next.size>MAX_DRAFTS){const evicted=next.keys().next().value!;next.delete(evicted);if(persistence)dirty.add(evicted);}
      values=next;notify();
      if(persistence){dirty.add(key);queuePersist();}
      return true;
    },
  };
}
