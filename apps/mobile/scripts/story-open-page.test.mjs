import test from "node:test";
import assert from "node:assert/strict";
import {readOpenedStoryPage} from "../src/native/storyOpenPage.ts";
const item=id=>({id});
const page=(ids,next=null)=>({stories:ids.map(item),next});
test("direct story and rail lookup start together, not as a waterfall",async()=>{
 let release;const waiting=new Promise(resolve=>{release=resolve;});let didExact=false;
 const pending=readOpenedStoryPage(()=>waiting,async()=>{didExact=true;return page(["selected"]);},"selected");
 await Promise.resolve();assert.equal(didExact,true);
 release(page(["one","two"],"cursor"));
 assert.deepEqual(await pending,page(["one","two","selected"],"cursor"));
});
test("an authorized direct Story is surfaced before a slow rail listing finishes",async()=>{
 let release;const waiting=new Promise(resolve=>{release=resolve;});let opened;
 const pending=readOpenedStoryPage(()=>waiting,async()=>page(["selected"]),"selected",story=>{opened=story;});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(opened,item("selected"));
 release(page(["one","selected"],"cursor"));
 assert.deepEqual(await pending,page(["one","selected"],"cursor"));
});
test("an exact refusal or failure removes that item from the general list",async()=>{
 for(const exact of [async()=>page([]),async()=>{throw Error("exact failed");}]){
  assert.deepEqual(await readOpenedStoryPage(async()=>page(["selected","safe"]),exact,"selected"),page(["safe"]));
 }
});
test("an independently authorized item still opens if the general list fails",async()=>{
 assert.deepEqual(await readOpenedStoryPage(async()=>{throw Error("unavailable");},async()=>page(["selected","wrong"]),"selected"),page(["selected"]));
});
test("ordinary entry keeps a single read and original paging cursor",async()=>{
 assert.deepEqual(await readOpenedStoryPage(async()=>page(["safe"],"cursor"),undefined,undefined),page(["safe"],"cursor"));
});
