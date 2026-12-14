import test from "node:test";import assert from "node:assert/strict";
import {appendFeedDirectoryTag,readFeedDirectoryTag} from "../src/native/feedDirectoryTag.ts";
const id="11111111-1111-4111-8111-111111111111";
test("men's and women's club and league tags use the existing foreign keys",()=>{
 for(const [kind,field] of [["teams","club_id"],["women","womens_club_id"],["leagues","league_id"],["womens-leagues","womens_league_id"]]){
  const form=new FormData();appendFeedDirectoryTag(form,{kind,id,name:"Example"});assert.deepEqual([...form.entries()],[[field,id]]);
  assert.deepEqual(readFeedDirectoryTag({[field]:id}),{kind,id});assert.throws(()=>appendFeedDirectoryTag(form,{kind,id}));
 }
 assert.throws(()=>appendFeedDirectoryTag(new FormData(),{kind:"players",id}));
 assert.throws(()=>appendFeedDirectoryTag(new FormData(),{kind:"teams",id:"invalid"}));
 assert.equal(readFeedDirectoryTag({club_id:id,league_id:id}),undefined);
});
