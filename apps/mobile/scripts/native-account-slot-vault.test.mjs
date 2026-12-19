import assert from "node:assert/strict";
import {test} from "node:test";
import {createNativeAccountSlotVault as vault} from "../src/native/accountSlotVault.ts";

const a="11111111-1111-4111-8111-111111111111";
const b="22222222-2222-4222-8222-222222222222";
const projectRef="abcdefghijklmnopqrst";
function setup(extra){
 const db=new Map();
 const backend={getItem:async k=>db.get(k)??null,setItem:async(k,v)=>{db.set(k,v)},removeItem:async k=>{db.delete(k)},...extra};
 return {db,backend,v:vault({backend,projectRef})};
}
test("accounts do not share auth or verifier slots",async()=>{
 const {v}=setup(), x=v.open(a), y=v.open(b);
 await x.set("auth","A");await x.set("verifier","A-PKCE");await y.set("auth","B");
 assert.equal(await x.get("auth"),"A");assert.equal(await y.get("auth"),"B");assert.equal(await y.get("verifier"),null);
});
test("unknown keys cannot escape an account namespace",()=>{
 const {v}=setup();assert.throws(()=>v.open(a).get("../auth"));assert.throws(()=>v.open("invalid"));
});
test("forget retires old handles but preserves other accounts",async()=>{
 const {v}=setup(),x=v.open(a),y=v.open(b);
 await x.set("auth","A");await x.set("verifier","A-PKCE");await y.set("auth","B");
 await v.forget(a);await assert.rejects(x.set("auth","stale"));
 const reopened=v.open(a);assert.equal(await reopened.get("auth"),null);assert.equal(await reopened.get("verifier"),null);assert.equal(await y.get("auth"),"B");
});
test("failed secure deletion leaves an account slot closed",async()=>{
 const {v}=setup({removeItem:async()=>{throw Error("storage unavailable");}});
 await assert.rejects(v.forget(a));assert.throws(()=>v.open(a));
});
test("an in-flight native write drains before deletion and cannot resurrect the slot",async()=>{
 let signal,complete;
 const started=new Promise(r=>signal=r),continued=new Promise(r=>complete=r);
 const {v,db}=setup({setItem:async(k,s)=>{signal();await continued;db.set(k,s);}});
 const handle=v.open(a),saving=handle.set("auth","in-flight");await started;
 const forgetting=v.forget(a),stale=assert.rejects(handle.set("auth","stale"));complete();
 await Promise.all([saving,forgetting,stale]);assert.equal(await v.open(a).get("auth"),null);
});
test("different project refs cannot read an account slot",async()=>{
 const {v,backend}=setup();await v.open(a).set("auth","A");
 const other=vault({backend,projectRef:"bcdefghijklmnopqrstu"});assert.equal(await other.open(a).get("auth"),null);
});
