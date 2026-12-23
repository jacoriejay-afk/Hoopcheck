import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createDirectoryStore,createDirectoryHandoff,DETAIL_PUBLIC_MAX_AGE,DIRECTORY_PUBLIC_MAX_AGE,oldestDirectoryPage,directorySnapshotUsable} from "../src/native/directoryPerfStore.ts";

function disk(){
 const map=new Map();
 return {map,getItem:async k=>map.get(k)??null,setItem:async(k,v)=>{map.set(k,v);},getAllKeys:async()=>Array.from(map.keys()),multiRemove:async keys=>{for(const k of keys)map.delete(k);}};
}

test("public directory and detail snapshots survive restart but expire independently",async()=>{
 const storage=disk();let now=100000;
 const a=createDirectoryStore(storage,()=>now);
 await a.write("owner-a","detail:men:one","team:one",{data:{name:"Club Insider"},fetchedAt:now});
 await a.write("owner-a","list:teams:root","teams",{data:[{name:"Club Insider"}],fetchedAt:now});
 const restarted=createDirectoryStore(storage,()=>now);
 assert.equal((await restarted.read("owner-a","detail:men:one")).data.name,"Club Insider");
 assert.equal(await restarted.read("owner-b","detail:men:one"),null);
 now+=DETAIL_PUBLIC_MAX_AGE+1;
 assert.equal(await restarted.read("owner-a","detail:men:one"),null);
 assert.equal((await restarted.read("owner-a","list:teams:root")).data.length,1);
 now+=DIRECTORY_PUBLIC_MAX_AGE;
 assert.equal(await restarted.read("owner-a","list:teams:root"),null);
});

test("concurrent sign-out purges and prevents queued writes from restoring the old namespace",async()=>{
 const storage=disk(),now=2000;
 const p=createDirectoryStore(storage,()=>now);
 const stale=p.write("owner-a","detail:men:one","team:one",{data:{name:"Club Insider"},fetchedAt:now});
 const clear=p.clear();
 await Promise.all([stale,clear]);
 assert.equal(await p.read("owner-a","detail:men:one"),null);
 assert.equal(storage.map.size,0);
});

test("byte limits reject multibyte oversize and LRU evicts a subject as a group",async()=>{
 const diskStorage=disk();let now=2000;
 const cache=createDirectoryStore(diskStorage,()=>now,190,105);
 const put=async(key,subject,data)=>cache.write("owner-a",key,subject,{data,fetchedAt:now++});
 await put("detail:oversize","oversize","🏀".repeat(20)); // >105 encoded bytes with metadata, below 105 UTF-16 units
 assert.equal(await cache.read("owner-a","detail:oversize"),null);
 await put("detail:a","first","A".repeat(28));
 await put("detail:a:child","first","B".repeat(28));
 await put("detail:b","second","C".repeat(30));
 await cache.read("owner-a","detail:b");
 await put("detail:c","third","D".repeat(45));
 assert.equal(await cache.read("owner-a","detail:a"),null);
 assert.equal(await cache.read("owner-a","detail:a:child"),null);
 assert.ok(await cache.read("owner-a","detail:b"));
 assert.ok(await cache.read("owner-a","detail:c"));
});

test("press starts exact key once, cancelled presses do not create a queue, errors retry",async()=>{
 const handoff=createDirectoryHandoff();
 let release,calls=0;
 const first=handoff.prefetch("team-a",()=>{calls++;return new Promise(resolve=>{release=resolve;});});
 const duplicate=handoff.read("team-a",()=>{calls++;return "unexpected";});
 assert.equal(handoff.prefetch("team-b",()=>{calls++;return "unexpected";}),undefined);
 await Promise.resolve();
 release("Club Insider");
 assert.equal(await first,await duplicate);
 assert.equal(calls,1);
 await assert.rejects(handoff.read("team-b",()=>Promise.reject(Error("offline"))));
 assert.equal(await handoff.read("team-b",()=> "Club Insider"),"Club Insider");
});

test("resolved public handoff is consumed once, protected profile handoff is never reused once settled",async()=>{
 const h=createDirectoryHandoff(()=>2000), live=createDirectoryHandoff(()=>2000,0);
 let publicReads=0,privateReads=0;
 const pub=()=>++publicReads,privateRead=()=>++privateReads;
 await h.prefetch("team",pub);
 assert.equal(await h.read("team",pub),1);
 assert.equal(await h.read("team",pub),2);
 await live.prefetch("player",privateRead);
 assert.equal(await live.read("player",privateRead),2);
});

test("mobile entry points prefetch on touch-down and persist only public team projections",()=>{
 const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
 const search=read("../app/search.tsx"),profile=read("../app/players/[id].tsx"),teams=read("../components/TeamDirectoryScreen.tsx");
 assert.match(search,/onPressIn=\{\(\)=>\{if\(group.kind==="teams"\|\|group.kind==="women"\)prefetchTeamDetail/);
 assert.match(search,/publicTeams=groups.filter\(group=>group.kind==="teams"\|\|group.kind==="women"\)/);
 assert.match(teams,/onPressIn=\{\(\)=>prefetchTeamDetail/);
 assert.match(profile,/else if \(activeScreen\) void load\(\)/);
 assert.match(profile,/if\(offline\)throw Error/);
 assert.doesNotMatch(read("../app/players.tsx"),/useCachedRead|readViewedDirectory/);
 assert.match(read("../src/native/network.tsx"),/event === "SIGNED_OUT"[\s\S]*?resetDirectoryPerformance\(true\)/);
});

test("a rendered directory snapshot expires at its deadline regardless of a newer appended page",()=>{
 const newest=5000,oldest=1000;
 assert.equal(oldestDirectoryPage(oldest,newest),oldest);
 assert.equal(oldestDirectoryPage(oldest,null),oldest);
 assert.equal(oldestDirectoryPage(null,newest),newest);
 const entry={fetchedAt:oldest,data:[]},key="list:teams:root";
 assert.ok(directorySnapshotUsable(entry,key,oldest+DIRECTORY_PUBLIC_MAX_AGE-1));
 assert.equal(directorySnapshotUsable(entry,key,oldest+DIRECTORY_PUBLIC_MAX_AGE),false);
});

test("a cached directory preview does not wait for the optional LRU index read", async () => {
 const storage=disk(), now=5000;
 const cache=createDirectoryStore(storage,()=>now);
 await cache.write("owner-a","detail:men:one","team:one",{data:{name:"Club"},fetchedAt:now});
 const original=storage.getItem;
 let release;
 const blocked=new Promise(resolve=>{release=resolve;});
 storage.getItem=async key=>{if(key.endsWith(":index"))await blocked;return original(key);};
 try {
  const result=await Promise.race([cache.read("owner-a","detail:men:one"),new Promise(resolve=>setImmediate(()=>resolve("blocked")))]);
  assert.deepEqual(result,{data:{name:"Club"},fetchedAt:now});
 } finally {release();await cache.clear();}
});

test("startup account bootstrap does not warm a completed non-reusable private profile",()=>{
 const account=readFileSync(new URL("../src/native/useNativeAccount.ts",import.meta.url),"utf8");
 assert.doesNotMatch(account,/prefetchPlayerProfile\(/);
});
