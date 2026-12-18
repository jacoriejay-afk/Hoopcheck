// Opaque restart receipts only. No media, captions, URI, auth tokens, or raw
// identity values enter persistence. Access still requires the current server session.
export const COMMENT_ATTACHMENT_RECEIPT_KEY="hoopcheck.comment-attachment-receipts.v1";
export const COMMENT_ATTACHMENT_RECEIPT_MS=20*60_000;
const MAX_ENTRIES=4;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validId=(value:unknown):value is string=>typeof value==="string"&&uuid.test(value);
type Identity={owner:string;session:string};
export type AttachmentReceipt={id:string;postId:string;parentId:string|null;expiresAt:number};
type Store={read:()=>Promise<string|null>;write:(value:string)=>Promise<unknown>;remove:()=>Promise<unknown>;
  digest:(value:string)=>Promise<string>;exclusive?:<T>(work:()=>Promise<T>)=>Promise<T>};
type Envelope={scope:string;entries:AttachmentReceipt[]};
function parse(value:string|null,scope:string,now:number):Envelope {
  const empty={scope,entries:[]};
  if(!value||value.length>1400)return empty;
  try {
    const data=JSON.parse(value) as Envelope;
    if(data.scope!==scope||!Array.isArray(data.entries)||data.entries.length>MAX_ENTRIES)return empty;
    const entries:AttachmentReceipt[]=[];
    for(const item of data.entries){
      if(!item||!validId(item.id)||!validId(item.postId)||(item.parentId!==null&&!validId(item.parentId))||
        !Number.isSafeInteger(item.expiresAt)||item.expiresAt<=now||item.expiresAt>now+COMMENT_ATTACHMENT_RECEIPT_MS||
        entries.some(row=>row.postId===item.postId))continue;
      entries.push({id:item.id, postId:item.postId, parentId:item.parentId, expiresAt:item.expiresAt});
    }
    return {scope,entries};
  } catch { return empty; }
}
function ownsPersisted(raw:string|null,scope:string) {
  if(raw===null)return true;
  try{return raw.length<=1400&&JSON.parse(raw)?.scope===scope;}catch{return false;}
}
function stamp(identity:Identity|null) {
  return identity&&validId(identity.owner)&&validId(identity.session)?identity.owner+":"+identity.session:"";
}
export function createCommentAttachmentReceiptStore(storage:Store) {
  let queue:Promise<unknown>=Promise.resolve();
  let identity:string|null=null;
  let digest="";
  let revision=0;
  let entries:AttachmentReceipt[]=[];
  let expiry:ReturnType<typeof setTimeout>|undefined;
  const listeners=new Set<()=>void>();
  function serialize<T>(work:()=>Promise<T>):Promise<T> {
    const next=queue.then(()=>storage.exclusive?storage.exclusive(work):work());
    queue=next.catch(()=>{});
    return next;
  }
  function announce(next:AttachmentReceipt[]){
    entries=next;
    clearTimeout(expiry);
    const closest=Math.min(...next.map(row=>row.expiresAt));
    if(Number.isFinite(closest))expiry=setTimeout(()=>void refresh(),Math.max(1,closest-Date.now()));
    revision++;
    for(const listener of listeners)listener();
  }
  async function store(envelope:Envelope) {
    if(envelope.entries.length)await storage.write(JSON.stringify(envelope));
    else await storage.remove();
  }
  function refresh() {
    const active=identity,hash=digest;
    if(!active||!hash)return Promise.resolve();
    return serialize(async()=>{
      if(identity!==active||digest!==hash)return;
      const raw=await storage.read(), current=parse(raw,hash,Date.now());
      if(identity!==active||digest!==hash)return;
      if(!ownsPersisted(raw,hash)){announce([]);return;}
      const normalized=current.entries.length?JSON.stringify(current):null;
      if(raw!==normalized)await store(current);
      if(identity===active&&digest===hash)announce(current.entries);
    }).catch(()=>{
      if(identity===active&&digest===hash)announce(entries.filter(row=>row.expiresAt>Date.now()));
    });
  }
  function observe(next:Identity|null) {
    const active=stamp(next);
    if(identity===active)return;
    identity=active;digest="";announce([]);
    void serialize(async()=>{
      if(!active){await storage.remove();return;}
      const hash=await storage.digest("hoopcheck-comment-attachment-v1:"+active);
      if(!/^[a-f0-9]{64}$/i.test(hash)||identity!==active)return;
      const raw=await storage.read(), current=parse(raw,hash,Date.now());
      if(identity!==active)return;
      const normalized=current.entries.length?JSON.stringify(current):null;
      if(raw!==normalized)await store(current);
      if(identity===active){digest=hash;announce(current.entries);}
    }).catch(()=>{});
  }
  return {
    observe,refresh,
    subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
    revision:()=>revision,
    hasOwnerPost(owner:string,postId:string){
      return !!digest&&identity?.split(":")[0]===owner&&entries.some(row=>row.postId===postId&&row.expiresAt>Date.now());
    },
    peek(ownerSession:Identity|null,postId:string){
      if(!digest||stamp(ownerSession)!==identity)return null;
      return entries.find(row=>row.postId===postId&&row.expiresAt>Date.now())??null;
    },
    remember(ownerSession:Identity, ids:Omit<AttachmentReceipt,"expiresAt">){
      const active=stamp(ownerSession);
      if(!active||!validId(ids.id)||!validId(ids.postId)||(ids.parentId!==null&&!validId(ids.parentId)))return Promise.resolve(false);
      return serialize(async()=>{
        const hash=digest;
        if(!hash||identity!==active)return false;
        const now=Date.now(), raw=await storage.read(),current=parse(raw,hash,now);
        if(identity!==active||digest!==hash||!ownsPersisted(raw,hash))return false;
        const existing=current.entries.find(row=>row.postId===ids.postId);
        if(existing){
          announce(current.entries);
          return existing.id===ids.id&&existing.parentId===ids.parentId;
        }
        if(current.entries.length>=MAX_ENTRIES)return false;
        current.entries.push({id:ids.id,postId:ids.postId,parentId:ids.parentId,expiresAt:now+COMMENT_ATTACHMENT_RECEIPT_MS});
        await store(current);
        if(identity!==active||digest!==hash)return false;
        announce(current.entries);
        return true;
      }).catch(()=>false);
    },
    forget(ownerSession:Identity, ids:Omit<AttachmentReceipt,"expiresAt">){
      const active=stamp(ownerSession);
      if(!active)return Promise.resolve(false);
      return serialize(async()=>{
        const hash=digest;
        if(!hash||identity!==active)return false;
        const raw=await storage.read(),current=parse(raw,hash,Date.now());
        if(identity!==active||digest!==hash||!ownsPersisted(raw,hash))return false;
        current.entries=current.entries.filter(row=>row.id!==ids.id||row.postId!==ids.postId||row.parentId!==ids.parentId);
        await store(current);
        if(identity!==active||digest!==hash)return false;
        announce(current.entries);
        return true;
      }).catch(()=>false);
    },
  };
}

export async function attachmentReceiptOutcome(response:Pick<Response,"ok"|"status"|"json">) {
  const result:unknown=await response.json().catch(()=>null);
  if(!result||typeof result!=="object"||!("status" in result))return "unavailable" as const;
  if(response.ok&&result.status==="committed"&&"commentId" in result&&validId(result.commentId))return "committed" as const;
  if(response.ok&&result.status==="pending")return "pending" as const;
  // An exact denial is not proof that no comment was published.
  return "unavailable" as const;
}
