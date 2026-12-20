import { emptyCommentDrafts, pruneCommentDrafts, type CommentDrafts } from "./commentDraftMemory.ts";

export const COMMENT_DRAFT_SAVE_INTERVAL_MS=750;
const KEY="hoopcheck.feed.comment.v1";
const UUID=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const PAGE=450; // Worst case <1.4 KB UTF-8 per SecureStore value.
const MAX=176; // Includes worst-case JSON escaping for 12 bounded drafts.
type Store={read(key:string):Promise<string|null>;write(key:string,value:string):Promise<void>;remove(key:string):Promise<void>};
type Snapshot={drafts:CommentDrafts; status:"loading"|"ready"|"read-error"|"write-error"};
type Cell={snapshot:Snapshot;listeners:Set<()=>void>;job:ReturnType<typeof setTimeout>|null;dirty:boolean;running:boolean;loaded:boolean;bank:"a"|"b";pages:number;};
export function createNativeCommentDraftStore(storage:Store,now=Date.now,schedule=setTimeout){
 const cells=new Map<string,Cell>();
 const prefix=(owner:string)=>KEY+"."+owner.toLowerCase();
 const key=(owner:string,bank:string,i:number)=>prefix(owner)+"."+bank+"."+i;
 function cell(owner:string){
  let c=cells.get(owner);
  if(!c){c={snapshot:{drafts:emptyCommentDrafts(owner),status:"loading"},listeners:new Set(),job:null,dirty:false,running:false,loaded:false,bank:"b",pages:0};cells.set(owner,c);}
  return c;
 }
 function publish(c:Cell,snapshot:Snapshot){c.snapshot=snapshot;for(const listener of c.listeners)listener();}
 async function read(owner:string,c:Cell){
  if(c.running||c.loaded)return;
  c.running=true;
  try{
   const raw=await storage.read(prefix(owner));
   let drafts=emptyCommentDrafts(owner);
   if(raw!==null){
    const match=/^([ab]):([1-9]\d{0,2})$/.exec(raw);
    if(!match||Number(match[2])>MAX)throw Error("Invalid comment draft index");
    c.bank=match[1] as "a"|"b";c.pages=Number(match[2]);
    const pages=await Promise.all(Array.from({length:c.pages},(_,i)=>storage.read(key(owner,c.bank,i))));
    if(pages.some(v=>v===null))throw Error("Incomplete comment drafts");
    const records:unknown=JSON.parse(pages.join(""));
    if(!Array.isArray(records)||records.length>12)throw Error("Invalid comment drafts");
    const entries=new Map<string,{text:string;expiresAt:number}>();
    for(const row of records){
     if(!Array.isArray(row)||row.length!==3||typeof row[0]!=="string"||!UUID.test(row[0])||typeof row[1]!=="string"||!row[1]||row[1].length>1000||typeof row[2]!=="number"||!Number.isSafeInteger(row[2])||entries.has(row[0]))throw Error("Invalid comment draft record");
     entries.set(row[0],{text:row[1],expiresAt:row[2]});
    }
    const original={owner,entries};
    drafts=pruneCommentDrafts(original,owner,now());
    c.dirty=original!==drafts;
   }
   const orphan=c.bank==="a"?"b":"a";
   await clearBank(owner,orphan,0);
   c.loaded=true;
   publish(c,{drafts,status:"ready"});
  }catch{
   publish(c,{drafts:c.snapshot.drafts,status:"read-error"});
  }finally{
   c.running=false;
   if(c.dirty)queue(owner,c);
   dispose(owner,c);
  }
 }
 async function clearBank(owner:string,bank:string,min:number){
  const countKey=prefix(owner)+"."+bank+".count";
  const raw=await storage.read(countKey);
  const parsed=raw===null?0:Number(raw);
  if(!Number.isSafeInteger(parsed)||parsed<0||parsed>MAX)throw Error("Invalid comment draft page count");
  const count=Math.max(parsed,min);
  const removed=await Promise.allSettled(Array.from({length:count},(_,i)=>storage.remove(key(owner,bank,i))));
  if(removed.some(r=>r.status==="rejected"))throw Error("Could not clean old comment drafts");
  if(raw!==null)await storage.remove(countKey);
 }
 function dispose(owner:string,c:Cell){if(!c.listeners.size&&!c.running&&!c.dirty&&c.job===null)cells.delete(owner);}
 function queue(owner:string,c:Cell){
  if(c.job!==null||c.running||!c.dirty||!c.loaded)return;
  c.job=schedule(()=>{c.job=null;void flush(owner,c);},COMMENT_DRAFT_SAVE_INTERVAL_MS);
 }
 async function flush(owner:string,c:Cell){
  if(!c.dirty||!c.loaded||c.running)return;
  c.running=true;c.dirty=false;
  const snapshot=c.snapshot.drafts;
  try{
   const records=[...snapshot.entries].map(([post,{text,expiresAt}])=>[post,text,expiresAt]);
   const json=JSON.stringify(records);
   const chunks:string[]=[];
   // Never split a UTF-16 surrogate pair across native calls.
   for(let i=0;i<json.length;){
    let end=Math.min(i+PAGE,json.length);
    if(end<json.length&&/[\uD800-\uDBFF]/.test(json[end-1]))end--;
    chunks.push(json.slice(i,end));i=end;
   }
   if(chunks.length>MAX)throw Error("Comment draft storage limit");
   const previous=c.bank,previousPages=c.pages,bank=previous==="a"?"b":"a";
   await clearBank(owner,bank,0);
   await storage.write(prefix(owner)+"."+bank+".count",String(chunks.length));
   const writes=await Promise.allSettled(chunks.map((chunk,i)=>storage.write(key(owner,bank,i),chunk)));
   if(writes.some(r=>r.status==="rejected"))throw Error("Could not write comment drafts");
   await storage.write(prefix(owner),bank+":"+chunks.length);
   c.bank=bank;c.pages=chunks.length;
   await clearBank(owner,previous,previousPages);
   publish(c,{drafts:c.snapshot.drafts,status:"ready"});
  }catch{
   c.dirty=true;
   publish(c,{drafts:c.snapshot.drafts,status:"write-error"});
  }finally{
   c.running=false;
   if(c.snapshot.status==="ready")queue(owner,c);
   dispose(owner,c);
  }
 }
 return {
  snapshot:(owner:string)=>cell(owner).snapshot,
  subscribe(owner:string,listen:()=>void){
   const c=cell(owner);
   if(!UUID.test(owner))return ()=>dispose(owner,c);
   c.listeners.add(listen);
   void read(owner,c);
   return ()=>{c.listeners.delete(listen);dispose(owner,c);};
  },
  change(owner:string,update:(drafts:CommentDrafts)=>CommentDrafts){
   const c=cell(owner);
   if(!UUID.test(owner)||!c.loaded)return;
   const next=update(c.snapshot.drafts);
   if(next===c.snapshot.drafts||next.owner!==owner||[...next.entries.keys()].some(post=>!UUID.test(post)))return;
   c.dirty=true;publish(c,{drafts:next,status:c.snapshot.status});queue(owner,c);
  },
  retry(owner:string){
   const c=cell(owner);if(!UUID.test(owner))return;
   if(!c.loaded){publish(c,{drafts:c.snapshot.drafts,status:"loading"});void read(owner,c);}
   else queue(owner,c);
  },
 };
}
