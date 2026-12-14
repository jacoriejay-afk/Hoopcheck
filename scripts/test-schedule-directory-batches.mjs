import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const file=new URL("../lib/game-schedule/directory-batches.ts",import.meta.url);
const code=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};new Function("exports",code)(exports);
const {readScheduleDirectory}=exports;
const ids=Array.from({length:1200},(_,i)=>"11111111-1111-4111-8111-"+String(i+1).padStart(12,"0"));

test("a full international date range is resolved without wide or unbounded requests",async()=>{
  let active=0,peak=0,reads=0;
  const rows=await readScheduleDirectory([...ids,ids[5]],async page=>{
    reads++;
    active++;peak=Math.max(active,peak);
    const url=new URL("https://fixture.invalid/rest/v1/teams");
    url.searchParams.set("id","in.("+page.join(",")+")");
    assert.ok(url.href.length<2100);
    await Promise.resolve();active--;
    return {data:page.map(id=>({id})),error:null};
  },()=>true);
  assert.equal(reads,24);
  assert.equal(peak,4);
  assert.deepEqual(rows.map(row=>row.id),ids);
});
test("interrupting ownership or side cancels later batches without returning partial results",async()=>{
  let live=true,reads=0;
  await assert.rejects(readScheduleDirectory(ids,async page=>{
    reads++;live=false;return {data:page.map(id=>({id})),error:null};
  },()=>live),/scope changed/);
  assert.equal(reads,4);
});
test("missing, foreign and duplicate directory rows are not silently accepted",async()=>{
  assert.deepEqual(await readScheduleDirectory([],()=>assert.fail("Unexpected query"),()=>true),[]);
  for(const response of [{data:[],error:"failure"},{data:null,error:null},{data:[{id:ids[2]}],error:null},{data:[{id:ids[0]},{id:ids[0]}],error:null}]){
    await assert.rejects(readScheduleDirectory(ids.slice(0,2),()=>Promise.resolve(response),()=>true));
  }
  assert.deepEqual(await readScheduleDirectory(ids.slice(0,2),()=>Promise.resolve({data:[{id:ids[1]}],error:null}),()=>true),[{id:ids[1]}]);
});
test("schedule fences bearer and every commit after directory classification or metadata",()=>{
  const page=readFileSync(new URL("../app/live-games/page.tsx",import.meta.url),"utf8");
  assert.equal([...page.matchAll(/readScheduleDirectory(?:<Team>)?\(/g)].length,4);
  assert.match(page,/latest.data.session\?\.user.id===user.id && latest.data.session.access_token===session.access_token/);
  assert.match(page,/if\(!await stillAuthorized\(\)\)return;\s*verifiedScope.current=scope/);
  assert.match(page,/if\(!await stillAuthorized\(\)\)return;\s*setTeams\(/);
  assert.doesNotMatch(page,/\.in\("id",\s*candidateIds\)/);
});
