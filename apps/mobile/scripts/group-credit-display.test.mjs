import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {groupCreditLines} from "../../../lib/hoopgroups/group-credit-display.ts";

test("display distinguishes accepted co-authors from ordinary tags and preserves international names",()=>{
  assert.deepEqual(groupCreditLines([{kind:"tag",displayName:"Maya"},{kind:"collaboration",displayName:"   یاسمین  "},{kind:"collaboration",displayName:"Élodie"}]),[
    {kind:"collaboration",label:"With",text:"یاسمین, Élodie"},
    {kind:"tag",label:"Tagged",text:"Maya"}
  ]);
});
test("renderer refuses unprojected or sensitive shape instead of rendering a partial list",()=>{
  for(const item of [
    null,
    {kind:"collaboration",displayName:"Pending Member",state:"pending"},
    {kind:"tag",displayName:"Tag",groupId:"another-group"},
    {kind:"tag",displayName:"11111111-1111-4111-8111-111111111111"},
    {kind:"tag",displayName:"someone@example.test"},
    {kind:"collaboration",displayName:"\u202Ehidden"}
  ]) assert.deepEqual(groupCreditLines([{kind:"collaboration",displayName:"Member"},item]),[]);
  assert.deepEqual(groupCreditLines(Array.from({length:4},()=>({kind:"tag",displayName:"Member"}))),[]);
});
test("both display components use only the bounded projection, with no ID link or action",()=>{
  const files=["../../../components/GroupPostCredits.tsx","../components/GroupPostCredits.tsx"];
  for(const file of files){
    const source=readFileSync(new URL(file,import.meta.url),"utf8");
    assert.match(source,/groupCreditLines\(viewerProjection\)/);
    assert.match(source,/if \(!lines.length\) return null/);
    assert.doesNotMatch(source,/href=|onPress=|onClick=|\bsupabase\b|\bfetch\s*\(/);
  }
});
