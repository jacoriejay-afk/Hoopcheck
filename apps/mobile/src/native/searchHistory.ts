// Device-local search history. Never import unscoped legacy searches into an account.
type Storage = {getItem(key:string):Promise<string|null>;setItem(key:string,value:string):Promise<void>;removeItem(key:string):Promise<void>;multiRemove(keys:string[]):Promise<void>};
type Listener=(items:string[])=>void;
const legacyKeys=["all-directories","teams","womens-teams","leagues","womens-leagues","players","coaches"].map(name=>"hoopcheck:recents:"+name);
export function normalizeRecentSearches(raw:unknown):string[]{
 if(!Array.isArray(raw))return [];
 const items:string[]=[];
 for(const value of raw){
  if(typeof value!=="string")continue;
  const clean=value.trim().slice(0,80);
  if(clean.length>=2&&!items.some(item=>item.toLowerCase()===clean.toLowerCase()))items.push(clean);
  if(items.length===5)break;
 }
 return items;
}
export function createSearchHistory(storage:Storage){
 let queue:Promise<unknown>=Promise.resolve();
 const listeners=new Map<string,Set<Listener>>();
 function key(owner:string){if(!owner)throw Error("Account required");return "hoopcheck:recents:v2:"+encodeURIComponent(owner);}
 function serialize<T>(task:()=>Promise<T>):Promise<T>{
  const next=queue.then(task,task);queue=next.catch(()=>{});return next;
 }
 async function read(owner:string){
  const raw=await storage.getItem(key(owner));
  try{return normalizeRecentSearches(JSON.parse(raw??"[]"));}catch{return [];}
 }
 function publish(owner:string,items:string[]){for(const listener of listeners.get(owner)??[])listener([...items]);}
 function change(owner:string,apply:(items:string[])=>string[]){
  return serialize(async()=>{
   const items=apply(await read(owner));
   if(items.length)await storage.setItem(key(owner),JSON.stringify(items));else await storage.removeItem(key(owner));
   publish(owner,items);return items;
  });
 }
 return {
  load(owner:string){return serialize(async()=>{await storage.multiRemove(legacyKeys);const items=await read(owner);publish(owner,items);return items;});},
  remember(owner:string,value:string){const clean=value.trim().slice(0,80);if(clean.length<2)return Promise.resolve();return change(owner,items=>normalizeRecentSearches([clean,...items]));},
  remove(owner:string,value:string){return change(owner,items=>items.filter(item=>item!==value));},
  clear(owner:string){return change(owner,()=>[]);},
  subscribe(owner:string,listener:Listener){const group=listeners.get(owner)??new Set<Listener>();group.add(listener);listeners.set(owner,group);return ()=>{group.delete(listener);if(!group.size)listeners.delete(owner);};}
 };
}
