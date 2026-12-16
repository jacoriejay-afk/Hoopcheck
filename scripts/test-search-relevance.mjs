import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeSearch,searchScore,rankSearch,searchAliases} from "../lib/directory/search-relevance.ts";
test("accent, case, exact and prefix search ranking",()=>{
 assert.equal(normalizeSearch("  FÉNÉRBAHÇE  "), "fenerbahce");
 assert.ok(searchScore("club",["Club"])>searchScore("club",["Clubhouse"]));
 assert.ok(searchScore("real mad",["Real Madrid"])>0);
 assert.equal(searchScore("zzzz",["Real Madrid"]),0);
});
test("aliases rank common shortcuts without inventing matches or mutating input",()=>{
 const input=["Membership","Game Schedule","HoopChat","HoopFeed"];
 const fields=title=>({primary:[title,...searchAliases(title)]});
 assert.equal(rankSearch(input,"DMs",fields,true)[0],"HoopChat");
 assert.equal(rankSearch(input,"fixtures",fields,true)[0],"Game Schedule");
 assert.equal(rankSearch(input,"subscriptions",fields,true)[0],"Membership");
 assert.deepEqual(rankSearch(input,"unmatched",fields,true),[]);
 assert.deepEqual(input,["Membership","Game Schedule","HoopChat","HoopFeed"]);
});
