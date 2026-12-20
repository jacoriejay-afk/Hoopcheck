// Persistent ordered outbox for DM-1 sends. Pure logic + storage adapters.
// Every send (online or offline) goes through here so there is exactly one
// code path and one client-generated message ID per composed message.
export type OutboxEntryState="queued"|"sending"|"failed";
export type OutboxEntry={threadId:string;id:string;body:string;replyToId:string|null;state:OutboxEntryState;enqueuedAt:number};
export type OutboxStorage={load:(owner:string)=>Promise<OutboxEntry[]>;save:(owner:string,entries:OutboxEntry[])=>Promise<void>};
export type DmKvStore={getItem:(key:string)=>Promise<string|null>;setItem:(key:string,value:string)=>Promise<void>;removeItem:(key:string)=>Promise<void>};

export function createMemoryOutboxStorage():OutboxStorage{
 const map=new Map<string,OutboxEntry[]>();
 return {
  async load(owner){return (map.get(owner)??[]).map(entry=>({...entry}));},
  async save(owner,entries){map.set(owner,entries.map(entry=>({...entry})));},
 };
}
export function createKvOutboxStorage(kv:DmKvStore,prefix="hoop-dm-outbox:"):OutboxStorage{
 return {
  async load(owner){
   try{
    const raw=await kv.getItem(prefix+owner);
    if(!raw)return [];
    const parsed:unknown=JSON.parse(raw);
    if(!Array.isArray(parsed))return [];
    return parsed.filter((entry):entry is OutboxEntry=>typeof entry==="object"&&entry!==null&&typeof (entry as OutboxEntry).id==="string"&&typeof (entry as OutboxEntry).threadId==="string"&&typeof (entry as OutboxEntry).body==="string");
   }catch{return [];}
  },
  async save(owner,entries){
   if(!entries.length){await kv.removeItem(prefix+owner);return;}
   await kv.setItem(prefix+owner,JSON.stringify(entries));
  },
 };
}

export type OutboxSender=(entry:OutboxEntry)=>Promise<void>;

export class DmOutbox{
 private entries:OutboxEntry[]=[];
 private flushing:Promise<void>|null=null;
 private readonly storage:OutboxStorage;
 private readonly owner:string;
 constructor(storage:OutboxStorage,owner:string){this.storage=storage;this.owner=owner;}
 async load():Promise<OutboxEntry[]>{
  this.entries=(await this.storage.load(this.owner)).map(entry=>({...entry,state:entry.state==="sending"?"queued":entry.state}));
  return this.list();
 }
 list(threadId?:string):OutboxEntry[]{
  return this.entries.filter(entry=>!threadId||entry.threadId===threadId).map(entry=>({...entry}));
 }
 private async persist(){await this.storage.save(this.owner,this.entries.map(entry=>({...entry})));}
 /** Dedupes by message id: enqueueing the same id twice is a no-op. */
 async enqueue(entry:Omit<OutboxEntry,"state"|"enqueuedAt">&{enqueuedAt?:number}):Promise<OutboxEntry>{
  const existing=this.entries.find(row=>row.id===entry.id);
  if(existing)return {...existing};
  const created:OutboxEntry={threadId:entry.threadId,id:entry.id,body:entry.body,replyToId:entry.replyToId??null,state:"queued",enqueuedAt:entry.enqueuedAt??Date.now()};
  this.entries.push(created);
  await this.persist();
  return {...created};
 }
 /**
  * FIFO per thread, sequential across the queue. A failure marks the entry
  * 'failed' and stops that thread's queue (order preservation) but other
  * threads keep flushing.
  */
 flush(sender:OutboxSender):Promise<void>{
  if(this.flushing)return this.flushing;
  this.flushing=Promise.resolve().then(async()=>{
   try{
    const blocked=new Set(this.entries.filter(entry=>entry.state==="failed").map(entry=>entry.threadId));
    for(;;){
     const next=this.entries.find(entry=>entry.state==="queued"&&!blocked.has(entry.threadId));
     if(!next)return;
     next.state="sending";await this.persist();
     try{
      await sender({...next});
      this.entries=this.entries.filter(entry=>entry.id!==next.id);
      await this.persist();
     }catch{
      next.state="failed";blocked.add(next.threadId);
      await this.persist();
     }
    }
   }finally{this.flushing=null;}
  });
  return this.flushing;
 }
 /** Resets failed entries for one thread back to queued, then flushes. IDs are reused unchanged. */
 async retry(threadId:string,sender?:OutboxSender):Promise<void>{
  let changed=false;
  for(const entry of this.entries)if(entry.threadId===threadId&&entry.state==="failed"){entry.state="queued";changed=true;}
  if(changed)await this.persist();
  if(sender)await this.flush(sender);
 }
 async remove(id:string):Promise<void>{
  const before=this.entries.length;
  this.entries=this.entries.filter(entry=>entry.id!==id);
  if(this.entries.length!==before)await this.persist();
 }
}
export function createDmOutbox(storage:OutboxStorage,owner:string){return new DmOutbox(storage,owner);}
