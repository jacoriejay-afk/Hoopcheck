import assert from "node:assert/strict";
import {test} from "node:test";
import {createForegroundAuthStorage} from "../src/lib/foregroundAuthStorage.ts";
import {serializeAuthStorage} from "../../../lib/auth/serialized-storage.ts";

function fixture(){
  let now=100,foreground=true,reads=0;
  const key="sb-fixture-auth-token",values=new Map([[key,"session-a"],[key+"-code-verifier","proof"]]);
  const store=createForegroundAuthStorage({
    async getItem(key){reads++;return values.get(key)??null;},
    async setItem(key,value){values.set(key,value);},
    async removeItem(key){values.delete(key);},
  },key,()=>foreground,()=>now);
  const auth=serializeAuthStorage(store);
  return {key,store,auth,values,reads:()=>reads,tick:ms=>{now+=ms;},foreground:value=>{foreground=value;store.invalidate();}};
}

test("serialized session reads share one native storage access within a foreground burst",async()=>{
  const f=fixture();
  try {
    for(let i=0;i<12;i++)assert.equal(await f.auth.getItem(f.key),"session-a");
    assert.equal(f.reads(),1);
    f.tick(1001);
    assert.equal(await f.auth.getItem(f.key),"session-a");
    assert.equal(f.reads(),2);
  } finally {f.store.invalidate();}
});

test("PKCE, missing sessions, sign-out, token rotation, app background and resume always read through",async()=>{
  const f=fixture();
  try {
    await f.auth.getItem(f.key);
    for(let i=0;i<2;i++)assert.equal(await f.auth.getItem(f.key+"-code-verifier"),"proof");
    assert.equal(f.reads(),3);
    await f.auth.setItem(f.key,"session-b");
    assert.equal(await f.auth.getItem(f.key),"session-b");
    assert.equal(f.reads(),4);
    f.foreground(false);
    await f.auth.getItem(f.key);await f.auth.getItem(f.key);
    assert.equal(f.reads(),6);
    f.foreground(true);await f.auth.getItem(f.key);
    assert.equal(f.reads(),7);
    await f.auth.removeItem(f.key);
    assert.equal(await f.auth.getItem(f.key),null);
    assert.equal(await f.auth.getItem(f.key),null);
    assert.equal(f.reads(),9);
  } finally {f.store.invalidate();}
});

test("an unfinished old read cannot repopulate the cache after rotation",async()=>{
  let release,reads=0,value="before";
  const key="session";
  const store=createForegroundAuthStorage({
    async getItem(){reads++;const captured=value;if(reads===1)await new Promise(resolve=>{release=resolve;});return captured;},
    async setItem(_,next){value=next;},async removeItem(){value=null;},
  },key,()=>true);
  try {
    const previous=store.getItem(key);
    await store.setItem(key,"after");release();
    assert.equal(await previous,"before");
    assert.equal(await store.getItem(key),"after");
    assert.equal(reads,2);
  } finally {store.invalidate();}
});

test("a failed credential write never gets served as a successful cached write",async()=>{
  let reads=0;
  const store=createForegroundAuthStorage({
    async getItem(){reads++;return "existing";},
    async setItem(){throw Error("bridge error");},async removeItem(){throw Error("bridge error");}
  },"session",()=>true);
  const auth=serializeAuthStorage(store);
  try {
    assert.equal(await auth.getItem("session"),"existing");
    await assert.rejects(auth.setItem("session","not-written"));
    assert.equal(await auth.getItem("session"),"existing");
    assert.equal(reads,2);
    await assert.rejects(auth.removeItem("session"));
    assert.equal(await auth.getItem("session"),"existing");
    assert.equal(reads,3);
  } finally {store.invalidate();}
});
