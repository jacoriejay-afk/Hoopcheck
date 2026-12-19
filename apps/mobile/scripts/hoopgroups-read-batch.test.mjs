import assert from "node:assert/strict";
import {test} from "node:test";
import {readGroupChannelBatch} from "../src/native/hoopGroupsReadBatch.ts";

test("starts optional unread without waiting for posts to settle", async()=>{
 const started=[];
 let ready;
 const posts=new Promise(resolve=>{ready=resolve;});
 const result=readGroupChannelBatch(()=>{started.push("posts");return posts;},()=>{started.push("unread");return Promise.resolve({a:2});});
 await Promise.resolve();
 assert.deepEqual(started.sort(),["posts","unread"]);
 ready(["post"]);
 assert.deepEqual(await result,[["post"],{a:2}]);
});
test("unread is optional and failure returns no fabricated counts",async()=>{
 assert.deepEqual(await readGroupChannelBatch(()=>Promise.resolve(["post"])),[["post"],null]);
 assert.deepEqual(await readGroupChannelBatch(()=>Promise.resolve(["post"]),()=>Promise.reject(new Error("unavailable"))),[["post"],null]);
});
test("a failed required posts read is still a failure even with an unread result",async()=>{
 await assert.rejects(readGroupChannelBatch(()=>Promise.reject(new Error("unavailable")),()=>Promise.resolve({a:2})),/unavailable/);
});

