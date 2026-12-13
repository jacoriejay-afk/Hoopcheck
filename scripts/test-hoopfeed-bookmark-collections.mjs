import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import ts from "typescript";
const transpile = name => ts.transpileModule(readFileSync(new URL("../lib/hoopfeed/" + name, import.meta.url), "utf8"), {
  compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},
}).outputText;
const moduleUrl = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const sessionUrl = moduleUrl(transpile("feed-session.ts"));
const { changeBookmarkCollection, collectionName, readBookmarkCollectionItems } = await import(moduleUrl(transpile("bookmark-collections.ts").replace("./feed-session.ts", sessionUrl)));

const owner="00000000-0000-4000-8000-000000000001";
const group="00000000-0000-4000-8000-000000000002";
const post="00000000-0000-4000-8000-000000000003";
function client(request, sessions=[]) {
  const db=createClient("https://fixture.supabase.co","public-fixture",{auth:{persistSession:false},global:{fetch:request}});
  db.auth.getSession=async()=>({data:{session:{user:{id:owner},access_token:sessions.length?sessions.shift():"caller"}},error:null});
  return db;
}
const signal=()=>new AbortController().signal;

test("collections pin every request and redact archived and inaccessible post captions",async()=>{
  for (const mode of ["visible","archived","hidden"]) {
    const paths=[];
    const db=client(async(input,init)=>{
      const url=new URL(input);
      assert.equal(new Headers(init.headers).get("Authorization"),"Bearer caller");
      const path=url.pathname.split("/").at(-1);paths.push(path);
      if(path==="feed_bookmark_collection_items"){
        assert.equal(url.searchParams.get("user_id"),"eq."+owner);
        assert.equal(url.searchParams.get("collection_id"),"eq."+group);
        return Response.json([{post_id:post}]);
      }
      if(path==="feed_posts")return Response.json(mode==="hidden"?[]:[{id:post,body:"Private caption"}]);
      if(path==="feed_post_archives")return Response.json(mode==="archived"?[{post_id:post}]:[]);
      throw Error("Unexpected query");
    });
    const result=await readBookmarkCollectionItems(db,owner,group,null,signal());
    assert.equal(paths.length,3);
    assert.deepEqual(result.rows,[{id:post,visible:mode==="visible",title:mode==="visible"?"Private caption":"Post unavailable"}]);
  }
});

test("a changed session or missing row never confirms collection deletion",async()=>{
 const run=(receipt,tokens)=>changeBookmarkCollection(client(async(input,init)=>{
  const url=new URL(input);
  assert.equal(init.method,"DELETE");
  assert.equal(url.searchParams.get("id"),"eq."+group);
  assert.equal(url.searchParams.get("user_id"),"eq."+owner);
  return Response.json(receipt[0] ?? null);
 },tokens),owner,{action:"delete",id:group},signal());
 assert.deepEqual(await run([{id:group,name:"Finals"}],["caller","caller"]),{id:group,name:"Finals"});
 await assert.rejects(run([],["caller","caller"]),/could not be confirmed/);
 await assert.rejects(run([{id:group,name:"Finals"}],["caller","caller","rotated"]),/session changed/);
 assert.equal(collectionName(" Finals "), "Finals");
 assert.equal(collectionName("bad\nname"), null);
});
