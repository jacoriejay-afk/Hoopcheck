import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const code=ts.transpileModule(readFileSync(new URL("../lib/hoopfeed/following.ts", import.meta.url),"utf8"),
  {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {readHoopFeedFollowing,hoopFeedAge}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const id=n=>`12345678-1234-1234-1234-${String(n).padStart(12,"0")}`;
const row=(n,target_type="fan")=>({target_type,target_id:id(n)});

test("Following completes ordered bounded pages without duplicating people", async () => {
  const first=Array.from({length:200},(_,i)=>row(i));
  const cursors=[];
  const result=await readHoopFeedFollowing(async (after,limit)=>{
    assert.equal(limit,200);
    cursors.push(after);
    return after?[row(0,"player"),row(201,"player")]:first;
  },new AbortController().signal);
  assert.deepEqual(cursors,[null,row(199)]);
  assert.equal(result.length,201);
  assert.ok(result.includes(id(201)));
});

test("Following refuses partial results, incorrect ordering, foreign relationship types and canceled reads", async () => {
  await assert.rejects(()=>readHoopFeedFollowing(async()=>[row(2),row(1)],new AbortController().signal));
  await assert.rejects(()=>readHoopFeedFollowing(async()=>[row(2,"team")],new AbortController().signal));
  await assert.rejects(()=>readHoopFeedFollowing(async ()=>null,new AbortController().signal));
  const ctrl=new AbortController();
  await assert.rejects(()=>readHoopFeedFollowing(async()=>{ctrl.abort();return [row(1)];},ctrl.signal));
  let pages=0;
  await assert.rejects(()=>readHoopFeedFollowing(async (_,limit)=>{
    const start=pages++*200;
    return Array.from({length:limit},(_,i)=>row(start+i));
  },new AbortController().signal));
  assert.equal(pages,11);
});

test("post timestamps progress without a content fetch, in the requested language", () => {
  const created="2026-12-17T00:00:00Z", start=Date.parse(created);
  assert.equal(hoopFeedAge(created,start+3*3600000,"en"),"3 hours ago");
  assert.equal(hoopFeedAge(created,start+4*3600000,"en"),"4 hours ago");
  assert.equal(hoopFeedAge(created,start+3*3600000,"es"),"hace 3 horas");
  assert.equal(hoopFeedAge(created,start,"en"),"this minute");
  assert.equal(hoopFeedAge("not a timestamp",start,"en"),"");
});

test("web shares the same approved feed, but does not substitute the All feed on Following errors", () => {
  const page=readFileSync(new URL("../app/feed/page.tsx",import.meta.url),"utf8");
  assert.match(page,/Following: followingStatus === "ready" \? posts\.filter\(/);
  assert.match(page,/setFollowingStatus\("error"\)/);
  assert.match(page,/scope\.owner !== owner/);
  assert.match(page,/await assertCurrentScope\(scope\)/);
  assert.match(page,/visibilitychange/);
  assert.doesNotMatch(page,/ageLabel/);
});
