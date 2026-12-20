import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createPublicCacheWrites} from "../src/native/publicCacheWrites.ts";
const prefix="public:";
function fixture(initial=[]){
 const records=new Map(initial),calls={scans:0,writes:[],removals:[]};
 const storage={setItem:async(key,value)=>{calls.writes.push(key);records.set(key,value);},getAllKeys:async()=>{calls.scans++;return [...records.keys()];},multiRemove:async(keys)=>{calls.removals.push(keys);for(const key of keys)records.delete(key);}};
 return {storage,records,calls};
}
test("a burst of directory writes coalesces repeated keys and uses one storage key scan",async()=>{
 const f=fixture(),cache=createPublicCacheWrites(f.storage,prefix);
 const writes=Array.from({length:30},(_,i)=>cache.write("page:"+i,String(i)));
 writes.push(cache.write("page:0","new"));
 await Promise.all(writes);
 assert.equal(f.calls.scans,1);assert.equal(f.calls.writes.length,30);
 assert.equal(f.records.get(prefix+"page:0"),"new");
});
test("a large burst preserves the 80-entry cap and leaves auth and draft keys untouched",async()=>{
 const initial=[["auth","secret"],["draft","private"],...Array.from({length:80},(_,i)=>[prefix+"old:"+i,"old"])];
 const f=fixture(initial),cache=createPublicCacheWrites(f.storage,prefix);
 await Promise.all(Array.from({length:100},(_,i)=>cache.write("new:"+i,"data")));
 const keys=[...f.records.keys()].filter(k=>k.startsWith(prefix));
 assert.equal(keys.length,80);assert.equal(f.calls.scans,1);
 assert.ok(keys.every(k=>k.startsWith(prefix+"new:")));
 assert.equal(f.records.get("auth"),"secret");assert.equal(f.records.get("draft"),"private");
});
test("clear flushes queued writes and removes them before reporting completion; new writes may follow",async()=>{
 const f=fixture([["auth","secret"]]),cache=createPublicCacheWrites(f.storage,prefix);
 const old=cache.write("old","old");
 const cleared=cache.clear();
 const next=cache.write("new","new");
 await old;await cleared;await next;
 assert.equal(f.records.has(prefix+"old"),false);
 assert.equal(f.records.get(prefix+"new"),"new");
 assert.equal(f.records.get("auth"),"secret");
});
test("clear waits for an in-flight native write, scoped legacy purge leaves other cache entries",async()=>{
 const f=fixture();let finish;
 const storage={...f.storage,setItem:async(key,value)=>{await new Promise(resolve=>finish=resolve);f.records.set(key,value);}};
 const cache=createPublicCacheWrites(storage,prefix);
 const written=cache.write("owner:players:privacy-v3:page","old");
 const cleared=cache.clear(key=>key.includes(":players:privacy-v3:"));
 while(!finish)await Promise.resolve();
 f.records.set(prefix+"team","good");finish();await written;await cleared;
 assert.equal(f.records.has(prefix+"owner:players:privacy-v3:page"),false);
 assert.equal(f.records.get(prefix+"team"),"good");
});
test("failed optional maintenance cannot poison a later successful clear, but failed clear is reported",async()=>{
 const f=fixture([[prefix+"x","x"]]);let fail=true;
 const cache=createPublicCacheWrites({...f.storage,getAllKeys:async()=>{if(fail)throw Error("disk");return [...f.records.keys()];}},prefix);
 await cache.write("y","y");
 await assert.rejects(cache.clear(),/disk/);
 fail=false;await cache.clear();assert.equal(f.records.size,0);
});
test("public cache still limits entry size, keeps owner-scoped publishing gates and does not delay live page data",()=>{
 const cache=readFileSync(new URL("../src/native/cache.ts",import.meta.url),"utf8"),network=readFileSync(new URL("../src/native/network.tsx",import.meta.url),"utf8");
 assert.match(cache,/const maxBytes = 64 \* 1024/);
 assert.match(cache,/if \(value.length > maxBytes\) return;\s*await cacheWrites.write\(key,value\)/);
 assert.match(network,/if \(!await sameAccount\(\)\) return changedAccount\(\);[\s\S]*?if \(!result.error\) void writeCache\(scopedKey, result.data\)/);
 assert.match(cache,/await cacheWrites.clear\(key=>key.includes\(":players:privacy-v3:"\)\)/);
});
