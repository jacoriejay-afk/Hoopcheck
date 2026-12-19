import assert from "node:assert/strict";
import {test} from "node:test";
import {mergeCachedSearchGroups,publicCachedSearchGroups} from "../src/native/searchPartialResults.ts";
const group=(kind,rows=[],failed=false)=>({kind,rows:rows.map(id=>({id})),failed,hasMore:false});
test("a failed women's query keeps its saved rows while the fresh men's result wins",()=>{
 const men=group("teams",["fresh"]), women=group("women",["saved"]), failed=group("women",[],true);
 assert.deepEqual(mergeCachedSearchGroups([men,failed],[group("teams",["old"]),women]),[men,women]);
});
test("successful empty results are authoritative and cannot be revived from cache",()=>{
 const live=[group("women")];
 assert.equal(mergeCachedSearchGroups(live,[group("women",["old"])]),live);
});
test("disk results exclude private/malformed categories; unrelated failures are not silently masked",()=>{
 const publicTeam=group("teams",["public"]);
 assert.deepEqual(publicCachedSearchGroups([group("players",["private"]),publicTeam,group("leagues",["other"]),group("women",["bad"],true)]),[publicTeam]);
 const live=[group("players",[],true),group("women",[],true)];
 assert.equal(mergeCachedSearchGroups(live,[group("players",["private"]),publicTeam]),live);
});

